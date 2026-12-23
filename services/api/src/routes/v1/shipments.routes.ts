import { Router, Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { pool, withTransaction } from '../../db/pool';
import { authenticate, requireRoles } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { ShipmentStatus, validateShipmentTransition } from '../../services/stateMachine';
import { generateSyntheticLabel, generateTrackingNumber } from '../../integrations/shipping.adapter';
import { sseHub } from '../../realtime/sse';

const router = Router();

const createShipmentSchema = z.object({
  customerId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  priority: z.enum(['LOW', 'STANDARD', 'HIGH', 'URGENT']).default('STANDARD'),
  pickupAddress: z.string().min(5),
  pickupLat: z.number().min(-90).max(90),
  pickupLng: z.number().min(-180).max(180),
  deliveryAddress: z.string().min(5),
  deliveryLat: z.number().min(-90).max(90),
  deliveryLng: z.number().min(-180).max(180),
  totalWeightKg: z.number().positive(),
  totalVolumeM3: z.number().positive(),
  windowStart: z.string().datetime(),
  windowEnd: z.string().datetime(),
  notes: z.string().max(1000).optional(),
  packages: z
    .array(
      z.object({
        sku: z.string().min(1),
        description: z.string().min(1),
        quantity: z.number().int().positive().default(1),
        weightKg: z.number().positive(),
        volumeM3: z.number().positive(),
        fragile: z.boolean().default(false),
      })
    )
    .optional(),
});

const statusUpdateSchema = z.object({
  status: z.enum([
    'CREATED',
    'READY_FOR_DISPATCH',
    'ASSIGNED',
    'PICKED_UP',
    'IN_TRANSIT',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'CANCELLED',
    'FAILED_DELIVERY',
    'RETURNED',
  ]),
  reason: z.string().max(500).optional(),
});

const podSchema = z.object({
  recipientName: z.string().min(2).max(150),
  signatureData: z.string().max(5000).optional(),
  photoUrl: z.string().url().optional(),
  notes: z.string().max(1000).optional(),
});

// List shipments with strict RBAC & resource-level ownership
router.get('/', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user!;
    const status = req.query.status as string | undefined;
    const search = req.query.search as string | undefined;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const offset = (page - 1) * limit;

    const conditions: string[] = ['s.tenant_id = $1'];
    const params: unknown[] = [user.tenantId];

    if (user.role === 'CUSTOMER') {
      if (!user.customerId) {
        return res.json({ success: true, data: { items: [], total: 0, page, limit }, requestId: req.requestId });
      }
      params.push(user.customerId);
      conditions.push(`s.customer_id = $${params.length}`);
    } else if (user.role === 'DRIVER') {
      if (!user.driverId) {
        return res.json({ success: true, data: { items: [], total: 0, page, limit }, requestId: req.requestId });
      }
      params.push(user.driverId);
      conditions.push(
        `EXISTS (SELECT 1 FROM dispatch_assignments da WHERE da.shipment_id = s.id AND da.driver_id = $${params.length} AND da.status IN ('ACTIVE', 'ACKNOWLEDGED', 'COMPLETED'))`
      );
    } else if (user.role === 'WAREHOUSE_OPERATOR' && user.warehouseId) {
      params.push(user.warehouseId);
      conditions.push(`s.warehouse_id = $${params.length}`);
    }

    if (status) {
      params.push(status);
      conditions.push(`s.status = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(s.tracking_number ILIKE $${params.length} OR s.delivery_address ILIKE $${params.length})`);
    }

    const whereClause = conditions.join(' AND ');
    const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM shipments s WHERE ${whereClause}`, params);
    const total = countRes.rows[0].total;

    params.push(limit, offset);
    const rowsRes = await pool.query(
      `SELECT s.*, c.company_name AS customer_name, w.name AS warehouse_name,
              da.id AS active_assignment_id, da.vehicle_id, da.driver_id,
              v.plate_number, d.full_name AS driver_name
       FROM shipments s
       JOIN customers c ON c.id = s.customer_id
       JOIN warehouses w ON w.id = s.warehouse_id
       LEFT JOIN dispatch_assignments da ON da.shipment_id = s.id AND da.status IN ('ACTIVE', 'ACKNOWLEDGED')
       LEFT JOIN vehicles v ON v.id = da.vehicle_id
       LEFT JOIN drivers d ON d.id = da.driver_id
       WHERE ${whereClause}
       ORDER BY s.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json({
      success: true,
      data: { items: rowsRes.rows, total, page, limit },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
});

// Create shipment (Dispatcher / Fleet Admin)
router.post('/', authenticate, requireRoles('DISPATCHER', 'FLEET_ADMIN'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = createShipmentSchema.parse(req.body);
    if (new Date(body.windowEnd) <= new Date(body.windowStart)) {
      throw new AppError(400, 'INVALID_WINDOW', 'windowEnd must be after windowStart');
    }

    const user = req.user!;
    const trackingNumber = generateTrackingNumber();
    const label = generateSyntheticLabel(trackingNumber, body.pickupAddress, body.deliveryAddress);

    const created = await withTransaction(async (client) => {
      const custRes = await client.query('SELECT id FROM customers WHERE id = $1 AND tenant_id = $2', [
        body.customerId,
        user.tenantId,
      ]);
      if (custRes.rowCount === 0) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found in tenant');

      const whRes = await client.query('SELECT id FROM warehouses WHERE id = $1 AND tenant_id = $2', [
        body.warehouseId,
        user.tenantId,
      ]);
      if (whRes.rowCount === 0) throw new AppError(404, 'WAREHOUSE_NOT_FOUND', 'Warehouse not found in tenant');

      const shipmentId = uuidv4();
      const insertRes = await client.query(
        `INSERT INTO shipments (
          id, tenant_id, tracking_number, customer_id, warehouse_id, status, priority,
          pickup_address, pickup_lat, pickup_lng, delivery_address, delivery_lat, delivery_lng,
          total_weight_kg, total_volume_m3, window_start, window_end, shipping_label_code, notes, created_by
        ) VALUES ($1,$2,$3,$4,$5,'READY_FOR_DISPATCH',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
        RETURNING *`,
        [
          shipmentId,
          user.tenantId,
          trackingNumber,
          body.customerId,
          body.warehouseId,
          body.priority,
          body.pickupAddress,
          body.pickupLat,
          body.pickupLng,
          body.deliveryAddress,
          body.deliveryLat,
          body.deliveryLng,
          body.totalWeightKg,
          body.totalVolumeM3,
          body.windowStart,
          body.windowEnd,
          label.labelCode,
          body.notes || null,
          user.userId,
        ]
      );

      if (body.packages && body.packages.length > 0) {
        for (const pkg of body.packages) {
          await client.query(
            `INSERT INTO shipment_packages (tenant_id, shipment_id, sku, description, quantity, weight_kg, volume_m3, fragile)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [user.tenantId, shipmentId, pkg.sku, pkg.description, pkg.quantity, pkg.weightKg, pkg.volumeM3, pkg.fragile]
          );
        }
      }

      await client.query(
        `INSERT INTO shipment_status_history (tenant_id, shipment_id, from_status, to_status, changed_by, reason, correlation_id)
         VALUES ($1, $2, NULL, 'READY_FOR_DISPATCH', $3, 'Shipment created and staged for dispatch', $4)`,
        [user.tenantId, shipmentId, user.userId, req.correlationId]
      );

      return insertRes.rows[0];
    });

    sseHub.publish(user.tenantId, 'shipment.created', created);
    res.status(201).json({ success: true, data: { shipment: created, label }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// Customer-safe tracking lookup by tracking number (enforces ownership for CUSTOMER role)
router.get('/track/:trackingNumber', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user!;
    const resShip = await pool.query(
      `SELECT s.id, s.tracking_number, s.status, s.priority, s.pickup_address, s.delivery_address,
              s.window_start, s.window_end, s.estimated_arrival_at, s.delivered_at, s.is_delayed,
              s.customer_id, s.warehouse_id
       FROM shipments s
       WHERE s.tracking_number = $1 AND s.tenant_id = $2`,
      [req.params.trackingNumber, user.tenantId]
    );
    if (resShip.rowCount === 0) {
      throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Tracking number not found');
    }
    const ship = resShip.rows[0];

    if (user.role === 'CUSTOMER' && ship.customer_id !== user.customerId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only track your own shipments');
    }

    const timeline = await pool.query(
      `SELECT to_status AS status, reason, created_at FROM shipment_status_history
       WHERE shipment_id = $1 AND tenant_id = $2 ORDER BY created_at ASC`,
      [ship.id, user.tenantId]
    );

    const pod = await pool.query(
      `SELECT recipient_name, delivered_at, notes FROM proof_of_delivery
       WHERE shipment_id = $1 AND tenant_id = $2`,
      [ship.id, user.tenantId]
    );

    // Note: Customers do NOT receive raw driver personal details or raw GPS breadcrumbs
    res.json({
      success: true,
      data: {
        shipment: ship,
        timeline: timeline.rows,
        proofOfDelivery: pod.rows[0] || null,
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
});

// Get single shipment details
router.get('/:id', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user!;
    const shipRes = await pool.query(
      `SELECT s.*, c.company_name AS customer_name, w.name AS warehouse_name
       FROM shipments s
       JOIN customers c ON c.id = s.customer_id
       JOIN warehouses w ON w.id = s.warehouse_id
       WHERE s.id = $1 AND s.tenant_id = $2`,
      [req.params.id, user.tenantId]
    );
    if (shipRes.rowCount === 0) {
      throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Shipment not found');
    }
    const ship = shipRes.rows[0];

    if (user.role === 'CUSTOMER' && ship.customer_id !== user.customerId) {
      throw new AppError(403, 'FORBIDDEN', 'Access denied to another customer shipment');
    }
    if (user.role === 'DRIVER') {
      const assigned = await pool.query(
        `SELECT 1 FROM dispatch_assignments WHERE shipment_id = $1 AND driver_id = $2 AND status IN ('ACTIVE','ACKNOWLEDGED','COMPLETED')`,
        [ship.id, user.driverId]
      );
      if (assigned.rowCount === 0) {
        throw new AppError(403, 'FORBIDDEN', 'Driver can only access assigned shipments');
      }
    }
    if (user.role === 'WAREHOUSE_OPERATOR' && user.warehouseId && ship.warehouse_id !== user.warehouseId) {
      throw new AppError(403, 'FORBIDDEN', 'Warehouse operator is not authorized for this warehouse');
    }

    const [history, packages, pod] = await Promise.all([
      pool.query(`SELECT * FROM shipment_status_history WHERE shipment_id = $1 ORDER BY created_at ASC`, [ship.id]),
      pool.query(`SELECT * FROM shipment_packages WHERE shipment_id = $1`, [ship.id]),
      pool.query(`SELECT * FROM proof_of_delivery WHERE shipment_id = $1`, [ship.id]),
    ]);

    res.json({
      success: true,
      data: {
        shipment: ship,
        history: history.rows,
        packages: packages.rows,
        proofOfDelivery: pod.rows[0] || null,
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
});

// Transition shipment status
router.post('/:id/status', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = statusUpdateSchema.parse(req.body);
    const user = req.user!;

    const updated = await withTransaction(async (client) => {
      const shipRes = await client.query(
        `SELECT * FROM shipments WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
        [req.params.id, user.tenantId]
      );
      if (shipRes.rowCount === 0) {
        throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Shipment not found');
      }
      const ship = shipRes.rows[0];

      if (user.role === 'DRIVER') {
        const assigned = await client.query(
          `SELECT id FROM dispatch_assignments WHERE shipment_id = $1 AND driver_id = $2 AND status IN ('ACTIVE','ACKNOWLEDGED')`,
          [ship.id, user.driverId]
        );
        if (assigned.rowCount === 0) {
          throw new AppError(403, 'FORBIDDEN', 'Driver can only update assigned shipments');
        }
      }

      if (body.status === 'DELIVERED') {
        const podRes = await client.query(`SELECT id FROM proof_of_delivery WHERE shipment_id = $1`, [ship.id]);
        if (podRes.rowCount === 0) {
          throw new AppError(409, 'POD_REQUIRED', 'Proof of delivery is required before marking shipment DELIVERED');
        }
      }

      validateShipmentTransition(ship.status as ShipmentStatus, body.status, user.role);

      const resUpdate = await client.query(
        `UPDATE shipments
         SET status = $1,
             delivered_at = CASE WHEN $1 = 'DELIVERED' THEN NOW() ELSE delivered_at END,
             updated_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [body.status, ship.id]
      );

      await client.query(
        `INSERT INTO shipment_status_history (tenant_id, shipment_id, from_status, to_status, changed_by, reason, correlation_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [user.tenantId, ship.id, ship.status, body.status, user.userId, body.reason || null, req.correlationId]
      );

      if (['DELIVERED', 'CANCELLED', 'RETURNED'].includes(body.status)) {
        const activeAssign = await client.query(
          `UPDATE dispatch_assignments SET status = 'COMPLETED', completed_at = NOW(), updated_at = NOW()
           WHERE shipment_id = $1 AND status IN ('ACTIVE', 'ACKNOWLEDGED')
           RETURNING vehicle_id, driver_id`,
          [ship.id]
        );
        if (activeAssign.rowCount && activeAssign.rowCount > 0) {
          const { vehicle_id, driver_id } = activeAssign.rows[0];
          await client.query(`UPDATE vehicles SET status = 'AVAILABLE', updated_at = NOW() WHERE id = $1 AND status != 'MAINTENANCE'`, [vehicle_id]);
          await client.query(`UPDATE drivers SET availability_status = 'AVAILABLE', updated_at = NOW() WHERE id = $1`, [driver_id]);
        }
      }

      return resUpdate.rows[0];
    });

    sseHub.publish(user.tenantId, 'shipment.status_changed', updated);
    res.json({ success: true, data: { shipment: updated }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// Submit Proof of Delivery (Driver / Dispatcher)
router.post('/:id/pod', authenticate, requireRoles('DRIVER', 'DISPATCHER', 'FLEET_ADMIN'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = podSchema.parse(req.body);
    const user = req.user!;

    const result = await withTransaction(async (client) => {
      const shipRes = await client.query(`SELECT * FROM shipments WHERE id = $1 AND tenant_id = $2 FOR UPDATE`, [
        req.params.id,
        user.tenantId,
      ]);
      if (shipRes.rowCount === 0) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Shipment not found');
      const ship = shipRes.rows[0];

      if (user.role === 'DRIVER') {
        const assigned = await client.query(
          `SELECT id FROM dispatch_assignments WHERE shipment_id = $1 AND driver_id = $2 AND status IN ('ACTIVE','ACKNOWLEDGED')`,
          [ship.id, user.driverId]
        );
        if (assigned.rowCount === 0) {
          throw new AppError(403, 'FORBIDDEN', 'Driver can only submit POD for assigned shipments');
        }
      }

      const podRes = await client.query(
        `INSERT INTO proof_of_delivery (tenant_id, shipment_id, driver_id, recipient_name, signature_data, photo_url, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (shipment_id) DO UPDATE SET
           recipient_name = EXCLUDED.recipient_name,
           signature_data = EXCLUDED.signature_data,
           photo_url = EXCLUDED.photo_url,
           notes = EXCLUDED.notes
         RETURNING *`,
        [
          user.tenantId,
          ship.id,
          user.driverId,
          body.recipientName,
          body.signatureData || null,
          body.photoUrl || null,
          body.notes || null,
        ]
      );

      return podRes.rows[0];
    });

    res.status(201).json({ success: true, data: { proofOfDelivery: result }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

export default router;
