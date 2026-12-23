import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { pool, withTransaction } from '../../db/pool';
import { env } from '../../config/env';
import { authenticate, AuthUser, RoleCode } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many login attempts' } },
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signAccessToken(user: AuthUser): string {
  return jwt.sign(user, env.JWT_ACCESS_SECRET, { expiresIn: env.JWT_ACCESS_TTL_SECONDS });
}

async function buildAuthUser(userId: string, tenantId: string): Promise<AuthUser> {
  const res = await pool.query(
    `SELECT u.id as user_id, u.email, u.full_name, m.tenant_id, m.role_code, m.warehouse_id,
            d.id as driver_id, c.id as customer_id
     FROM users u
     JOIN memberships m ON m.user_id = u.id AND m.tenant_id = $2
     LEFT JOIN drivers d ON d.user_id = u.id AND d.tenant_id = m.tenant_id
     LEFT JOIN customers c ON c.user_id = u.id AND c.tenant_id = m.tenant_id
     WHERE u.id = $1 AND u.is_active = TRUE AND m.is_active = TRUE`,
    [userId, tenantId]
  );
  if (res.rowCount === 0) {
    throw new AppError(401, 'ACCOUNT_INACTIVE', 'User account or membership is inactive');
  }
  const row = res.rows[0];
  return {
    userId: row.user_id,
    email: row.email,
    fullName: row.full_name,
    tenantId: row.tenant_id,
    role: row.role_code as RoleCode,
    warehouseId: row.warehouse_id || null,
    driverId: row.driver_id || null,
    customerId: row.customer_id || null,
  };
}

router.post('/login', loginLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = loginSchema.parse(req.body);
    const userRes = await pool.query(
      `SELECT u.id, u.email, u.password_hash, u.full_name, u.is_active, m.tenant_id, m.role_code
       FROM users u
       JOIN memberships m ON m.user_id = u.id
       WHERE LOWER(u.email) = LOWER($1) AND m.is_active = TRUE
       LIMIT 1`,
      [body.email]
    );
    if (userRes.rowCount === 0) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }
    const u = userRes.rows[0];
    if (!u.is_active) {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'User account is disabled');
    }

    const valid = await bcrypt.compare(body.password, u.password_hash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const authUser = await buildAuthUser(u.id, u.tenant_id);
    const accessToken = signAccessToken(authUser);
    const rawRefreshToken = crypto.randomBytes(48).toString('hex');
    const sessionId = uuidv4();
    const familyId = uuidv4();
    const expiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_SECONDS * 1000);

    await pool.query(
      `INSERT INTO user_sessions (id, user_id, tenant_id, refresh_token_hash, family_id, expires_at, user_agent, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        sessionId,
        authUser.userId,
        authUser.tenantId,
        hashToken(rawRefreshToken),
        familyId,
        expiresAt,
        req.header('user-agent') || null,
        req.ip || null,
      ]
    );

    res.json({
      success: true,
      data: {
        accessToken,
        refreshToken: rawRefreshToken,
        expiresIn: env.JWT_ACCESS_TTL_SECONDS,
        user: authUser,
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    const tokenHash = hashToken(refreshToken);

    const data = await withTransaction(async (client) => {
      const sessRes = await client.query(
        `SELECT * FROM user_sessions WHERE refresh_token_hash = $1 FOR UPDATE`,
        [tokenHash]
      );
      if (sessRes.rowCount === 0) {
        throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid');
      }
      const sess = sessRes.rows[0];

      // Reuse detection: if already revoked, revoke entire family!
      if (sess.revoked_at) {
        await client.query(`UPDATE user_sessions SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL`, [
          sess.family_id,
        ]);
        throw new AppError(401, 'REFRESH_TOKEN_REUSED', 'Refresh token reuse detected; session family revoked');
      }

      if (new Date(sess.expires_at) < new Date()) {
        throw new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Refresh token expired');
      }

      const newSessionId = uuidv4();
      const newRawRefresh = crypto.randomBytes(48).toString('hex');
      const expiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_SECONDS * 1000);

      await client.query(
        `UPDATE user_sessions SET revoked_at = NOW(), replaced_by_session_id = $1 WHERE id = $2`,
        [newSessionId, sess.id]
      );

      await client.query(
        `INSERT INTO user_sessions (id, user_id, tenant_id, refresh_token_hash, family_id, expires_at, user_agent, ip_address)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          newSessionId,
          sess.user_id,
          sess.tenant_id,
          hashToken(newRawRefresh),
          sess.family_id,
          expiresAt,
          req.header('user-agent') || null,
          req.ip || null,
        ]
      );

      const authUser = await buildAuthUser(sess.user_id, sess.tenant_id);
      const accessToken = signAccessToken(authUser);

      return {
        accessToken,
        refreshToken: newRawRefresh,
        expiresIn: env.JWT_ACCESS_TTL_SECONDS,
        user: authUser,
      };
    });

    res.json({ success: true, data, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = refreshSchema.safeParse(req.body);
    if (parsed.success) {
      await pool.query(
        `UPDATE user_sessions SET revoked_at = NOW() WHERE refresh_token_hash = $1 AND user_id = $2`,
        [hashToken(parsed.data.refreshToken), req.user!.userId]
      );
    } else {
      await pool.query(`UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [
        req.user!.userId,
      ]);
    }
    res.json({ success: true, data: { loggedOut: true }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, (req: Request, res: Response) => {
  res.json({ success: true, data: { user: req.user }, requestId: req.requestId });
});

router.post('/forgot-password', async (req: Request, res: Response, next: NextFunction) => {
  try {
    z.object({ email: z.string().email() }).parse(req.body);
    // Safe constant response preventing email enumeration
    res.json({
      success: true,
      data: {
        message: 'If an account with that email exists, a password recovery link has been queued (sandbox mode).',
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
