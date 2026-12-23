import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { pool } from './pool';
import { logger } from '../utils/logger';

export async function runSeed(): Promise<void> {
  const seedFile = path.resolve(__dirname, '../../../../database/seeds/seed.sql');
  const sql = fs.readFileSync(seedFile, 'utf-8');
  await pool.query(sql);

  // Ensure demo password hash is genuinely computed by bcryptjs for 'DemoPass123!'
  const passwordHash = await bcrypt.hash('DemoPass123!', 10);
  await pool.query(`UPDATE users SET password_hash = $1 WHERE email LIKE '%.demo'`, [passwordHash]);
  logger.info('Seed data applied and demo passwords hashed');
}

if (require.main === module) {
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      logger.error('Seed failed', { error: (err as Error).message });
      process.exit(1);
    });
}
