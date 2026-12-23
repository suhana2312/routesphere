import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool';
import { authenticate, requireRoles } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { assignShipmentTransactional } from '../../services/dispatch.service';

const router = Router();

const assignSchema = z.object({
  shipmentId: z.string().uuid(),
  vehicleId: z.string().uuid(),
  driverId: z.string().uuid(),
  notes: z.string().max(500).optional(),
});

router.post('/assign', authenticate, requireRoles('DISPATCHER', 'FLEET_ADMIN'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = assignSchema.parse(req.body);
    const user = req.user!;
    const result = await assignShipmentTransactional({
      tenantId: user.tenantId,
      shipmentId: body.shipmentId,
      vehicleId: body.vehicleId,
      driverId: body.driverId,
      actorUserId: user.userId,
      actorRole: user.role,
      correlationId: req.correlationId,
      notes: body.notes,
    });
    res.status(201).json({ success: true, data: result, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.get('/assignments', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user!;
    const params: unknown[] = [user.tenantId];
    let filter = '';
    if (user.role === 'DRIVER') {
      if (!user.driverId) return res.json({ success: true, data: { items: [] }, requestId: req.requestId });
      params.push(user.driverId);
      filter = `AND da.driver_id = $${params.length}`;
    }

    const rows = await pool.query(
      `SELECT da.*, s.tracking_number, s.status AS shipment_status, s.pickup_address, s.delivery_address,
              v.plate_number, v.vehicle_type, d.full_name AS driver_name
       FROM dispatch_assignments da
       JOIN shipments s ON s.id = da.shipment_id
       JOIN vehicles v ON v.id = da.vehicle_id
       JOIN drivers d ON d.id = da.driver_id
       WHERE da.tenant_id = $1 ${filter}
       ORDER BY da.created_at DESC`,
      params
    );
    res.json({ success: true, data: { items: rows.rows }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/assignments/:id/acknowledge', authenticate, requireRoles('DRIVER'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user!;
    const resUpd = await pool.query(
      `UPDATE dispatch_assignments
       SET status = 'ACKNOWLEDGED', acknowledged_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2 AND driver_id = $3 AND status = 'ACTIVE'
       RETURNING *`,
      [req.params.id, user.tenantId, user.driverId]
    );
    if (resUpd.rowCount === 0) {
      throw new AppError(404, 'ASSIGNMENT_NOT_FOUND', 'Active assignment not found for this driver');
    }
    res.json({ success: true, data: { assignment: resUpd.rows[0] }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.get('/delay-alerts', authenticate, requireRoles('DISPATCHER', 'FLEET_ADMIN'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = await pool.query(
      `SELECT da.*, s.tracking_number, s.status AS shipment_status, s.delivery_address
       FROM delay_alerts da
       JOIN shipments s ON s.id = da.shipment_id
       WHERE da.tenant_id = $1
       ORDER BY da.detected_at DESC`,
      [req.user!.tenantId]
    );
    res.json({ success: true, data: { items: rows.rows }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

export default router;
