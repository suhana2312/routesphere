import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { pool, withTransaction } from '../../db/pool';
import { authenticate, requireRoles } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';

const router = Router();

const createVehicleSchema = z.object({
  homeWarehouseId: z.string().uuid().optional(),
  plateNumber: z.string().min(2).max(40),
  vin: z.string().min(5).max(64),
  vehicleType: z.enum(['CARGO_VAN', 'BOX_TRUCK', 'REEFER_TRUCK', 'SEMI_TRAILER']),
  makeModel: z.string().min(2).max(120),
  maxWeightKg: z.number().positive(),
  maxVolumeM3: z.number().positive(),
  nextServiceDate: z.string().optional(),
});

const createDriverSchema = z.object({
  employeeCode: z.string().min(2).max(40),
  fullName: z.string().min(2).max(150),
  phone: z.string().min(5).max(40),
  licenseNumber: z.string().min(3).max(80),
  licenseClass: z.string().default('CDL-B'),
});

const createMaintenanceSchema = z.object({
  vehicleId: z.string().uuid(),
  maintenanceType: z.enum(['ROUTINE_SERVICE', 'TIRE_REPLACEMENT', 'BRAKE_INSPECTION', 'ENGINE_REPAIR', 'REEFER_CALIBRATION']),
  status: z.enum(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).default('SCHEDULED'),
  scheduledDate: z.string(),
  description: z.string().min(5),
  costUsd: z.number().nonnegative().default(0),
  blocksAvailability: z.boolean().default(true),
});

// Vehicles
router.get('/vehicles', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user!;
    const rows = await pool.query(
      `SELECT v.*, lvp.latitude, lvp.longitude, lvp.event_timestamp AS last_gps_at,
              w.name AS warehouse_name
       FROM vehicles v
       LEFT JOIN latest_vehicle_positions lvp ON lvp.vehicle_id = v.id
       LEFT JOIN warehouses w ON w.id = v.home_warehouse_id
       WHERE v.tenant_id = $1
       ORDER BY v.created_at DESC`,
      [user.tenantId]
    );
    res.json({ success: true, data: { items: rows.rows }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/vehicles', authenticate, requireRoles('FLEET_ADMIN'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = createVehicleSchema.parse(req.body);
    const resVeh = await pool.query(
      `INSERT INTO vehicles (tenant_id, home_warehouse_id, plate_number, vin, vehicle_type, make_model, max_weight_kg, max_volume_m3, next_service_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        req.user!.tenantId,
        body.homeWarehouseId || null,
        body.plateNumber,
        body.vin,
        body.vehicleType,
        body.makeModel,
        body.maxWeightKg,
        body.maxVolumeM3,
        body.nextServiceDate || null,
      ]
    );
    res.status(201).json({ success: true, data: { vehicle: resVeh.rows[0] }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// Drivers
router.get('/drivers', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = await pool.query(
      `SELECT d.*,
              (SELECT da.shipment_id FROM dispatch_assignments da WHERE da.driver_id = d.id AND da.status IN ('ACTIVE','ACKNOWLEDGED') LIMIT 1) AS active_shipment_id
       FROM drivers d
       WHERE d.tenant_id = $1
       ORDER BY d.created_at DESC`,
      [req.user!.tenantId]
    );
    res.json({ success: true, data: { items: rows.rows }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/drivers', authenticate, requireRoles('FLEET_ADMIN'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = createDriverSchema.parse(req.body);
    const resDrv = await pool.query(
      `INSERT INTO drivers (tenant_id, employee_code, full_name, phone, license_number, license_class)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [req.user!.tenantId, body.employeeCode, body.fullName, body.phone, body.licenseNumber, body.licenseClass]
    );
    res.status(201).json({ success: true, data: { driver: resDrv.rows[0] }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// Warehouses & Customers
router.get('/warehouses', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = await pool.query(
      `SELECT w.*,
              (SELECT COUNT(*)::int FROM shipments s WHERE s.warehouse_id = w.id AND s.status IN ('CREATED','READY_FOR_DISPATCH')) AS pending_dispatch_count,
              (SELECT COUNT(*)::int FROM shipments s WHERE s.warehouse_id = w.id AND s.status IN ('IN_TRANSIT','OUT_FOR_DELIVERY')) AS active_outbound_count
       FROM warehouses w WHERE w.tenant_id = $1 ORDER BY w.name ASC`,
      [req.user!.tenantId]
    );
    res.json({ success: true, data: { items: rows.rows }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.get('/customers', authenticate, requireRoles('DISPATCHER', 'FLEET_ADMIN', 'WAREHOUSE_OPERATOR'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = await pool.query(`SELECT * FROM customers WHERE tenant_id = $1 ORDER BY company_name ASC`, [
      req.user!.tenantId,
    ]);
    res.json({ success: true, data: { items: rows.rows }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// Maintenance
router.get('/maintenance', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = await pool.query(
      `SELECT m.*, v.plate_number, v.make_model
       FROM maintenance_records m
       JOIN vehicles v ON v.id = m.vehicle_id
       WHERE m.tenant_id = $1
       ORDER BY m.scheduled_date DESC`,
      [req.user!.tenantId]
    );
    res.json({ success: true, data: { items: rows.rows }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/maintenance', authenticate, requireRoles('FLEET_ADMIN'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = createMaintenanceSchema.parse(req.body);
    const user = req.user!;
    const record = await withTransaction(async (client) => {
      const veh = await client.query(`SELECT id FROM vehicles WHERE id = $1 AND tenant_id = $2`, [
        body.vehicleId,
        user.tenantId,
      ]);
      if (veh.rowCount === 0) throw new AppError(404, 'VEHICLE_NOT_FOUND', 'Vehicle not found');

      const ins = await client.query(
        `INSERT INTO maintenance_records (tenant_id, vehicle_id, maintenance_type, status, scheduled_date, description, cost_usd, blocks_availability, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [
          user.tenantId,
          body.vehicleId,
          body.maintenanceType,
          body.status,
          body.scheduledDate,
          body.description,
          body.costUsd,
          body.blocksAvailability,
          user.userId,
        ]
      );

      if (body.blocksAvailability && ['SCHEDULED', 'IN_PROGRESS'].includes(body.status)) {
        await client.query(`UPDATE vehicles SET status = 'MAINTENANCE', updated_at = NOW() WHERE id = $1`, [
          body.vehicleId,
        ]);
      }
      return ins.rows[0];
    });

    res.status(201).json({ success: true, data: { maintenance: record }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

export default router;
