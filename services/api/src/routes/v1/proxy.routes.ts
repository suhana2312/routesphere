import { Router, Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../../db/pool';
import { env } from '../../config/env';
import { authenticate, requireRoles } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { signInternalHeaders } from '../../utils/internalAuth';
import { sseHub } from '../../realtime/sse';
import { geocodeAddress } from '../../integrations/maps.adapter';
import { verifyWebhookSignature } from '../../integrations/shipping.adapter';

const router = Router();

async function forwardJson(baseUrl: string, path: string, req: Request, timeoutMs = 15000) {
  const user = req.user!;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      ...signInternalHeaders(user.tenantId, user.userId, user.role, req.correlationId),
    };
    const res = await fetch(`${baseUrl}${path}`, {
      method: req.method,
      headers,
      body: ['POST', 'PUT', 'PATCH'].includes(req.method) ? JSON.stringify(req.body) : undefined,
      signal: controller.signal,
    });
    const data = await res.json();
    return { status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

// --- Real-time SSE Stream ---
router.get('/realtime/stream', authenticate, (req: Request, res: Response) => {
  const clientId = uuidv4();
  const lastEventId = req.header('last-event-id');
  sseHub.addClient(clientId, req.user!.tenantId, res, lastEventId);
  req.on('close', () => sseHub.removeClient(clientId));
});

// --- Dashboard & Analytics (Derived from PostgreSQL) ---
router.get('/analytics/overview', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tenantId = req.user!.tenantId;
    const [shipStats, vehStats, drvStats, delayStats] = await Promise.all([
      pool.query(
        `SELECT
           COUNT(*)::int AS total_shipments,
           COUNT(*) FILTER (WHERE status IN ('CREATED','READY_FOR_DISPATCH'))::int AS pending_assignments,
           COUNT(*) FILTER (WHERE status IN ('ASSIGNED','PICKED_UP','IN_TRANSIT','OUT_FOR_DELIVERY'))::int AS active_shipments,
           COUNT(*) FILTER (WHERE status = 'IN_TRANSIT')::int AS in_transit_shipments,
           COUNT(*) FILTER (WHERE status = 'DELIVERED')::int AS delivered_shipments,
           COUNT(*) FILTER (WHERE is_delayed = TRUE AND status != 'DELIVERED')::int AS delayed_shipments,
           COALESCE(AVG(EXTRACT(EPOCH FROM (delivered_at - created_at)) / 60.0) FILTER (WHERE delivered_at IS NOT NULL), 0)::float AS avg_delivery_minutes,
           COALESCE(100.0 * COUNT(*) FILTER (WHERE status = 'DELIVERED' AND delivered_at <= window_end) / NULLIF(COUNT(*) FILTER (WHERE status = 'DELIVERED'), 0), 100.0)::float AS on_time_percentage
         FROM shipments WHERE tenant_id = $1`,
        [tenantId]
      ),
      pool.query(
        `SELECT
           COUNT(*)::int AS total_vehicles,
           COUNT(*) FILTER (WHERE status = 'AVAILABLE')::int AS available_vehicles,
           COUNT(*) FILTER (WHERE status = 'MAINTENANCE')::int AS maintenance_vehicles
         FROM vehicles WHERE tenant_id = $1`,
        [tenantId]
      ),
      pool.query(
        `SELECT
           COUNT(*)::int AS total_drivers,
           COUNT(*) FILTER (WHERE availability_status IN ('AVAILABLE','ON_DUTY'))::int AS active_drivers
         FROM drivers WHERE tenant_id = $1`,
        [tenantId]
      ),
      pool.query(
        `SELECT status, COUNT(*)::int AS count FROM shipments WHERE tenant_id = $1 GROUP BY status`,
        [tenantId]
      ),
    ]);

    res.json({
      success: true,
      data: {
        summary: {
          ...shipStats.rows[0],
          ...vehStats.rows[0],
          ...drvStats.rows[0],
        },
        statusDistribution: delayStats.rows,
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
});

// --- Notifications ---
router.get('/notifications', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user!;
    const rows = await pool.query(
      `SELECT * FROM notifications
       WHERE tenant_id = $1 AND (user_id IS NULL OR user_id = $2)
       ORDER BY created_at DESC LIMIT 50`,
      [user.tenantId, user.userId]
    );
    res.json({ success: true, data: { items: rows.rows }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/:id/read', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await pool.query(`UPDATE notifications SET is_read = TRUE WHERE id = $1 AND tenant_id = $2`, [
      req.params.id,
      req.user!.tenantId,
    ]);
    res.json({ success: true, data: { read: true }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// --- Audit Logs (Fleet Admin only) ---
router.get('/audit-logs', authenticate, requireRoles('FLEET_ADMIN'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = await pool.query(
      `SELECT * FROM audit_logs WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 100`,
      [req.user!.tenantId]
    );
    res.json({ success: true, data: { items: rows.rows }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// --- Geocoding Integration ---
router.post('/integrations/geocode', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const address = String(req.body?.address || '');
    if (address.length < 3) throw new AppError(400, 'INVALID_ADDRESS', 'Address must be at least 3 characters');
    const result = await geocodeAddress(address);
    res.json({ success: true, data: result, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// --- Carrier Webhook (HMAC Verified + Replay Protected) ---
router.post('/webhooks/carrier', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawBody = JSON.stringify(req.body);
    const check = verifyWebhookSignature(
      rawBody,
      req.header('x-routesphere-signature'),
      req.header('x-routesphere-timestamp')
    );
    if (!check.valid) {
      throw new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', check.reason || 'Webhook verification failed');
    }
    res.json({ success: true, data: { accepted: true }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// --- Tracking Service Proxy (FastAPI) ---
router.all('/tracking/*', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const subPath = req.path.replace(/^\/tracking/, '') || '/';
    const qs = req.url.includes('?') ? `?${req.url.split('?')[1]}` : '';
    const { status, data } = await forwardJson(env.TRACKING_SERVICE_URL, `/api/v1/tracking${subPath}${qs}`, req);
    if (req.method === 'POST' && subPath.includes('/events') && status < 300) {
      sseHub.publish(req.user!.tenantId, 'gps.updated', data);
    }
    res.status(status).json(data);
  } catch (err) {
    next(new AppError(503, 'TRACKING_SERVICE_UNAVAILABLE', 'Tracking service is currently unreachable'));
  }
});

// --- Route Optimization Proxy (Python FastAPI) ---
router.all('/routes/*', authenticate, requireRoles('DISPATCHER', 'FLEET_ADMIN'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const subPath = req.path.replace(/^\/routes/, '') || '/';
    const { status, data } = await forwardJson(env.ROUTE_SERVICE_URL, `/api/v1/routes${subPath}`, req);
    res.status(status).json(data);
  } catch {
    next(new AppError(503, 'ROUTE_SERVICE_UNAVAILABLE', 'Route optimization service is currently unreachable'));
  }
});

// --- AI & Agentic Service Proxy (Graceful degradation when AI_ENABLED=false) ---
router.all('/ai/*', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  if (!env.AI_ENABLED) {
    return res.status(503).json({
      success: false,
      error: {
        code: 'AI_DISABLED',
        message: 'AI assistant is currently disabled by configuration. Core logistics workflows remain fully operational.',
      },
      requestId: req.requestId,
    });
  }
  try {
    const subPath = req.path.replace(/^\/ai/, '') || '/';
    const { status, data } = await forwardJson(env.AI_SERVICE_URL, `/api/v1/ai${subPath}`, req, 20000);
    res.status(status).json(data);
  } catch {
    next(new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'AI service is temporarily unavailable; core logistics workflows are unaffected.'));
  }
});

export default router;
