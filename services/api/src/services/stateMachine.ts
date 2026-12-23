import { RoleCode } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

export type ShipmentStatus =
  | 'CREATED'
  | 'READY_FOR_DISPATCH'
  | 'ASSIGNED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'FAILED_DELIVERY'
  | 'RETURNED';

const ALLOWED_TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
  CREATED: ['READY_FOR_DISPATCH', 'CANCELLED'],
  READY_FOR_DISPATCH: ['ASSIGNED', 'CANCELLED'],
  ASSIGNED: ['PICKED_UP', 'READY_FOR_DISPATCH', 'CANCELLED'],
  PICKED_UP: ['IN_TRANSIT'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY', 'FAILED_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'FAILED_DELIVERY'],
  FAILED_DELIVERY: ['OUT_FOR_DELIVERY', 'RETURNED'],
  DELIVERED: [],
  CANCELLED: [],
  RETURNED: [],
};

const ROLE_TRANSITION_PERMISSIONS: Record<RoleCode, ShipmentStatus[]> = {
  DISPATCHER: ['READY_FOR_DISPATCH', 'ASSIGNED', 'CANCELLED', 'RETURNED'],
  FLEET_ADMIN: ['READY_FOR_DISPATCH', 'ASSIGNED', 'CANCELLED', 'RETURNED'],
  WAREHOUSE_OPERATOR: ['READY_FOR_DISPATCH', 'PICKED_UP'],
  DRIVER: ['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED_DELIVERY'],
  CUSTOMER: [],
};

export function validateShipmentTransition(
  currentStatus: ShipmentStatus,
  nextStatus: ShipmentStatus,
  actorRole: RoleCode
): void {
  const validNext = ALLOWED_TRANSITIONS[currentStatus] || [];
  if (!validNext.includes(nextStatus)) {
    throw new AppError(
      409,
      'INVALID_STATE_TRANSITION',
      `Cannot transition shipment from ${currentStatus} to ${nextStatus}`
    );
  }

  const permittedTargets = ROLE_TRANSITION_PERMISSIONS[actorRole] || [];
  if (!permittedTargets.includes(nextStatus)) {
    throw new AppError(
      403,
      'FORBIDDEN_STATUS_TRANSITION',
      `Role ${actorRole} is not authorized to transition shipment to ${nextStatus}`
    );
  }
}
