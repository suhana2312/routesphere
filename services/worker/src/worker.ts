import dotenv from 'dotenv';
import { Worker, Job } from 'bullmq';
import IORedis from 'ioredis';
import { Pool } from 'pg';

dotenv.config();

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://routesphere:routesphere_dev_pw@localhost:5432/routesphere';

const connection = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });
const pool = new Pool({ connectionString: DATABASE_URL });

export async function processDelayScan(tenantId?: string): Promise<number> {
  const params: unknown[] = [];
  const tenantFilter = tenantId ? 'AND s.tenant_id = $1' : '';
  if (tenantId) params.push(tenantId);

  const delayed = await pool.query(
    `SELECT s.id, s.tenant_id, s.tracking_number, s.window_end, s.estimated_arrival_at
     FROM shipments s
     WHERE s.status IN ('ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY')
       AND (s.estimated_arrival_at > s.window_end OR NOW() > s.window_end)
       ${tenantFilter}`,
    params
  );

  let flagged = 0;
  for (const row of delayed.rows) {
    await pool.query(`UPDATE shipments SET is_delayed = TRUE, updated_at = NOW() WHERE id = $1`, [row.id]);
    const existing = await pool.query(
      `SELECT id FROM delay_alerts WHERE shipment_id = $1 AND status = 'OPEN' LIMIT 1`,
      [row.id]
    );
    if (existing.rowCount === 0) {
      await pool.query(
        `INSERT INTO delay_alerts (tenant_id, shipment_id, severity, delay_minutes, reason, status)
         VALUES ($1, $2, 'HIGH', 20, 'Estimated arrival exceeds delivery window', 'OPEN')`,
        [row.tenant_id, row.id]
      );
      flagged++;
    }
  }
  return flagged;
}

const worker = new Worker(
  'routesphere-jobs',
  async (job: Job) => {
    if (job.name === 'delay-scan') {
      const flagged = await processDelayScan(job.data?.tenantId);
      return { flagged };
    }
    if (job.name === 'notification-retry') {
      const { tenantId, userId, shipmentId, eventType, title, message, dedupKey } = job.data;
      await pool.query(
        `INSERT INTO notifications (tenant_id, user_id, shipment_id, event_type, channel, title, message, dedup_key, delivery_status)
         VALUES ($1,$2,$3,$4,'IN_APP',$5,$6,$7,'SENT')
         ON CONFLICT (tenant_id, dedup_key) DO NOTHING`,
        [tenantId, userId || null, shipmentId || null, eventType, title, message, dedupKey]
      );
      return { delivered: true };
    }
    return { ignored: true };
  },
  { connection, concurrency: 5 }
);

worker.on('failed', async (job, err) => {
  if (!job) return;
  await pool.query(
    `INSERT INTO failed_jobs (tenant_id, queue_name, job_name, job_id, payload, error_message, attempts, status)
     VALUES ($1, 'routesphere-jobs', $2, $3, $4, $5, $6, 'FAILED')`,
    [
      job.data?.tenantId || null,
      job.name,
      job.id || 'unknown',
      JSON.stringify(job.data || {}),
      err.message,
      job.attemptsMade,
    ]
  );
});

async function shutdown() {
  await worker.close();
  await connection.quit();
  await pool.end();
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
