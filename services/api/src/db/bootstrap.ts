import { pool } from './pool';
import { runMigrations } from './migrate';
import { runSeed } from './seed';
import { logger } from '../utils/logger';

let readyPromise: Promise<void> | null = null;

export async function ensureDatabaseReady(): Promise<void> {
  if (!readyPromise) {
    readyPromise = (async () => {
      try {
        const check = await pool.query(`SELECT to_regclass('public.tenants') AS tbl`);
        if (!check.rows[0]?.tbl) {
          logger.info('Bootstrapping database schema and synthetic seed data');
          await runMigrations();
          await runSeed();
        }
      } catch (err) {
        readyPromise = null;
        throw err;
      }
    })();
  }
  return readyPromise;
}
