import { pool } from '../db/pool';
import { logger } from '../utils/logger';

export interface NotificationPayload {
  tenantId: string;
  userId?: string | null;
  shipmentId?: string | null;
  eventType: string;
  channel: 'IN_APP' | 'EMAIL_SANDBOX' | 'SMS_SANDBOX';
  title: string;
  message: string;
  dedupKey: string;
  simulateOutage?: boolean;
}

export async function sendNotificationWithRetry(payload: NotificationPayload, maxRetries = 2) {
  let lastErr: Error | null = null;

  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    try {
      if (payload.simulateOutage) {
        throw new Error('SANDBOX_NOTIFICATION_PROVIDER_UNAVAILABLE');
      }

      const res = await pool.query(
        `INSERT INTO notifications (tenant_id, user_id, shipment_id, event_type, channel, title, message, dedup_key, delivery_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'SENT')
         ON CONFLICT (tenant_id, dedup_key) DO NOTHING
         RETURNING id, delivery_status`,
        [
          payload.tenantId,
          payload.userId || null,
          payload.shipmentId || null,
          payload.eventType,
          payload.channel,
          payload.title,
          payload.message,
          payload.dedupKey,
        ]
      );

      return {
        delivered: true,
        duplicate: res.rowCount === 0,
        notificationId: res.rows[0]?.id || null,
      };
    } catch (err) {
      lastErr = err as Error;
      logger.warn('Notification attempt failed', {
        attempt,
        dedupKey: payload.dedupKey,
        error: lastErr.message,
      });
    }
  }

  // Record in failed_jobs for controlled recovery
  await pool.query(
    `INSERT INTO failed_jobs (tenant_id, queue_name, job_name, job_id, payload, error_message, attempts, status)
     VALUES ($1, 'notifications', $2, $3, $4, $5, $6, 'FAILED')`,
    [
      payload.tenantId,
      payload.eventType,
      payload.dedupKey,
      JSON.stringify(payload),
      lastErr?.message || 'Unknown error',
      maxRetries + 1,
    ]
  );

  return { delivered: false, duplicate: false, error: lastErr?.message };
}
