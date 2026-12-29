import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { pool } from './db/pool';
import { ensureDatabaseReady } from './db/bootstrap';
import { requestIdMiddleware } from './middleware/requestId';
import { errorHandler } from './middleware/errorHandler';
import authRoutes from './routes/v1/auth.routes';
import shipmentsRoutes from './routes/v1/shipments.routes';
import fleetRoutes from './routes/v1/fleet.routes';
import dispatchRoutes from './routes/v1/dispatch.routes';
import proxyRoutes from './routes/v1/proxy.routes';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(requestIdMiddleware);

  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      max: 240,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  // Health & Readiness
  app.get('/', (_req, res) => {
    res.json({
      service: 'routesphere-api',
      status: 'ok',
      health: '/health',
      ready: '/ready',
      apiBase: '/api/v1',
    });
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'routesphere-api', timestamp: new Date().toISOString() });
  });

  app.get('/ready', async (_req, res) => {
    try {
      await ensureDatabaseReady();
      await pool.query('SELECT 1');
      res.json({ status: 'ready', postgres: 'connected' });
    } catch (err) {
      res.status(503).json({ status: 'not_ready', postgres: 'disconnected', detail: (err as Error).message });
    }
  });

  // Ensure schema & seed on first API call in serverless/cloud environments
  app.use('/api/v1', async (_req, _res, next) => {
    try {
      await ensureDatabaseReady();
      next();
    } catch (err) {
      next(err);
    }
  });

  // Versioned REST API v1
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/shipments', shipmentsRoutes);
  app.use('/api/v1', fleetRoutes);
  app.use('/api/v1/dispatch', dispatchRoutes);
  app.use('/api/v1', proxyRoutes);

  app.use(errorHandler);
  return app;
}

export default createApp();
