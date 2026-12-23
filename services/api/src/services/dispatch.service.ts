import { v4 as uuidv4 } from 'uuid';
import { withTransaction } from '../db/pool';
import { AppError } from '../middleware/errorHandler';
import { RoleCode } from '../middleware/auth';
import { sseHub } from '../realtime/sse';

export interface AssignInput {
  tenantId: string;
  shipmentId: string;
  vehicleId: string;
  driverId: string;
  actorUserId: string;
  actorRole: RoleCode;
  correlationId: string;
  notes?: string;
}

export async function assignShipmentTransactional(input: AssignInput) {
  const result = await withTransaction(async (client) => {
    // 1. Lock shipment row
    const shipRes = await client.query(
      `SELECT id, tracking_number, status, total_weight_kg, total_volume_m3, customer_id
       FROM shipments WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [input.shipmentId, input.tenantId]
    );
    if (shipRes.rowCount === 0) {
      throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Shipment not found in tenant');
    }
    const shipment = shipRes.rows[0];
    if (!['CREATED', 'READY_FOR_DISPATCH', 'ASSIGNED'].includes(shipment.status)) {
      throw new AppError(409, 'SHIPMENT_NOT_ASSIGNABLE', `Shipment in status ${shipment.status} cannot be assigned`);
    }

    // 2. Lock vehicle row & check maintenance/availability
    const vehRes = await client.query(
      `SELECT id, plate_number, status, max_weight_kg, max_volume_m3
       FROM vehicles WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [input.vehicleId, input.tenantId]
    );
    if (vehRes.rowCount === 0) {
      throw new AppError(404, 'VEHICLE_NOT_FOUND', 'Vehicle not found in tenant');
    }
    const vehicle = vehRes.rows[0];
    if (vehicle.status === 'MAINTENANCE' || vehicle.status === 'RETIRED') {
      throw new AppError(409, 'VEHICLE_MAINTENANCE', `Vehicle ${vehicle.plate_number} is in ${vehicle.status} status`);
    }

    const maintLock = await client.query(
      `SELECT id FROM maintenance_records
       WHERE vehicle_id = $1 AND tenant_id = $2 AND status IN ('SCHEDULED', 'IN_PROGRESS') AND blocks_availability = TRUE
       LIMIT 1`,
      [input.vehicleId, input.tenantId]
    );
    if (maintLock.rowCount && maintLock.rowCount > 0) {
      throw new AppError(409, 'VEHICLE_MAINTENANCE_LOCK', 'Vehicle has an active blocking maintenance schedule');
    }

    if (vehicle.status !== 'AVAILABLE') {
      throw new AppError(409, 'VEHICLE_UNAVAILABLE', `Vehicle ${vehicle.plate_number} is currently ${vehicle.status}`);
    }

    if (shipment.total_weight_kg > vehicle.max_weight_kg || shipment.total_volume_m3 > vehicle.max_volume_m3) {
      throw new AppError(
        422,
        'CAPACITY_EXCEEDED',
        `Shipment (${shipment.total_weight_kg}kg / ${shipment.total_volume_m3}m3) exceeds vehicle capacity (${vehicle.max_weight_kg}kg / ${vehicle.max_volume_m3}m3)`
      );
    }

    // 3. Lock driver row & check availability
    const drvRes = await client.query(
      `SELECT id, full_name, user_id, availability_status
       FROM drivers WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [input.driverId, input.tenantId]
    );
    if (drvRes.rowCount === 0) {
      throw new AppError(404, 'DRIVER_NOT_FOUND', 'Driver not found in tenant');
    }
    const driver = drvRes.rows[0];
    if (!['AVAILABLE', 'ON_DUTY'].includes(driver.availability_status)) {
      throw new AppError(409, 'DRIVER_UNAVAILABLE', `Driver ${driver.full_name} is ${driver.availability_status}`);
    }

    // Check if driver already has an active assignment for another shipment
    const activeDriverAssign = await client.query(
      `SELECT id FROM dispatch_assignments
       WHERE driver_id = $1 AND tenant_id = $2 AND status IN ('ACTIVE', 'ACKNOWLEDGED') AND shipment_id != $3`,
      [input.driverId, input.tenantId, input.shipmentId]
    );
    if (activeDriverAssign.rowCount && activeDriverAssign.rowCount > 0) {
      throw new AppError(409, 'DRIVER_BUSY', `Driver ${driver.full_name} already has an active assignment`);
    }

    // 4. If shipment already had an active assignment (reassignment), mark old assignment REASSIGNED & release old vehicle
    const prevAssignRes = await client.query(
      `SELECT id, vehicle_id, driver_id FROM dispatch_assignments
       WHERE shipment_id = $1 AND tenant_id = $2 AND status IN ('ACTIVE', 'ACKNOWLEDGED') FOR UPDATE`,
      [input.shipmentId, input.tenantId]
    );
    if (prevAssignRes.rowCount && prevAssignRes.rowCount > 0) {
      const prev = prevAssignRes.rows[0];
      await client.query(`UPDATE dispatch_assignments SET status = 'REASSIGNED', updated_at = NOW() WHERE id = $1`, [
        prev.id,
      ]);
      await client.query(`UPDATE vehicles SET status = 'AVAILABLE', updated_at = NOW() WHERE id = $1`, [prev.vehicle_id]);
    }

    // 5. Create new assignment & update vehicle/driver/shipment
    const assignmentId = uuidv4();
    await client.query(
      `INSERT INTO dispatch_assignments (id, tenant_id, shipment_id, vehicle_id, driver_id, status, assigned_by, notes)
       VALUES ($1, $2, $3, $4, $5, 'ACTIVE', $6, $7)`,
      [assignmentId, input.tenantId, input.shipmentId, input.vehicleId, input.driverId, input.actorUserId, input.notes || null]
    );

    await client.query(`UPDATE vehicles SET status = 'ASSIGNED', updated_at = NOW() WHERE id = $1`, [input.vehicleId]);
    await client.query(`UPDATE drivers SET availability_status = 'ON_DUTY', updated_at = NOW() WHERE id = $1`, [
      input.driverId,
    ]);
    await client.query(`UPDATE shipments SET status = 'ASSIGNED', updated_at = NOW() WHERE id = $1`, [input.shipmentId]);

    await client.query(
      `INSERT INTO shipment_status_history (tenant_id, shipment_id, from_status, to_status, changed_by, reason, correlation_id)
       VALUES ($1, $2, $3, 'ASSIGNED', $4, $5, $6)`,
      [
        input.tenantId,
        input.shipmentId,
        shipment.status,
        input.actorUserId,
        input.notes || `Assigned to ${vehicle.plate_number} / ${driver.full_name}`,
        input.correlationId,
      ]
    );

    // 6. Deduped notification + audit log
    const dedupKey = `assigned:${input.shipmentId}:${assignmentId}`;
    await client.query(
      `INSERT INTO notifications (tenant_id, user_id, shipment_id, event_type, channel, title, message, dedup_key)
       VALUES ($1, $2, $3, 'SHIPMENT_ASSIGNED', 'IN_APP', $4, $5, $6)
       ON CONFLICT (tenant_id, dedup_key) DO NOTHING`,
      [
        input.tenantId,
        driver.user_id,
        input.shipmentId,
        `New Assignment: ${shipment.tracking_number}`,
        `Shipment ${shipment.tracking_number} assigned to vehicle ${vehicle.plate_number}.`,
        dedupKey,
      ]
    );

    await client.query(
      `INSERT INTO audit_logs (tenant_id, actor_user_id, actor_role, action, resource_type, resource_id, correlation_id, details)
       VALUES ($1, $2, $3, 'DISPATCH_ASSIGN', 'SHIPMENT', $4, $5, $6)`,
      [
        input.tenantId,
        input.actorUserId,
        input.actorRole,
        input.shipmentId,
        input.correlationId,
        JSON.stringify({ assignmentId, vehicleId: input.vehicleId, driverId: input.driverId }),
      ]
    );

    return {
      assignmentId,
      shipmentId: input.shipmentId,
      trackingNumber: shipment.tracking_number,
      vehicleId: input.vehicleId,
      driverId: input.driverId,
      status: 'ASSIGNED',
    };
  });

  sseHub.publish(input.tenantId, 'shipment.assigned', result);
  return result;
}
