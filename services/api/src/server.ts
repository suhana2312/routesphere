import { createApp } from './app';
import { env } from './config/env';
import { pool } from './db/pool';
import { logger } from './utils/logger';

const app = createApp();

const server = app.listen(env.API_PORT, () => {
  logger.info('RouteSphere Express API listening', { port: env.API_PORT, nodeEnv: env.NODE_ENV });
});

async function shutdown(signal: string) {
  logger.info('Graceful shutdown initiated', { signal });
  server.close(async () => {
    await pool.end();
    logger.info('Database pool closed');
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
