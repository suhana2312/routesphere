import fs from 'fs';
import path from 'path';
import { pool } from './pool';
import { logger } from '../utils/logger';

export async function runMigrations(): Promise<void> {
  const localSql = path.resolve(__dirname, '../../sql/migrations');
  const rootSql = path.resolve(__dirname, '../../../../database/migrations');
  const migrationsDir = fs.existsSync(localSql) ? localSql : rootSql;
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const existing = await pool.query('SELECT 1 FROM schema_migrations WHERE filename = $1', [file]);
    if (existing.rowCount && existing.rowCount > 0) {
      continue;
    }
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
    await pool.query('BEGIN');
    try {
      await pool.query(sql);
      await pool.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
      await pool.query('COMMIT');
      logger.info('Applied migration', { file });
    } catch (err) {
      await pool.query('ROLLBACK');
      throw err;
    }
  }
}

if (require.main === module) {
  runMigrations()
    .then(() => {
      logger.info('All migrations applied successfully');
      process.exit(0);
    })
    .catch((err) => {
      logger.error('Migration failed', { error: (err as Error).message });
      process.exit(1);
    });
}
