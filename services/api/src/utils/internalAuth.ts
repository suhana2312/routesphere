import crypto from 'crypto';
import { env } from '../config/env';

export function signInternalHeaders(tenantId: string, userId: string, role: string, correlationId: string) {
  const timestamp = Date.now().toString();
  const payload = `${tenantId}:${userId}:${role}:${timestamp}`;
  const signature = crypto.createHmac('sha256', env.INTERNAL_SERVICE_SECRET).update(payload).digest('hex');
  return {
    'x-tenant-id': tenantId,
    'x-user-id': userId,
    'x-user-role': role,
    'x-internal-timestamp': timestamp,
    'x-internal-signature': signature,
    'x-correlation-id': correlationId,
  };
}
