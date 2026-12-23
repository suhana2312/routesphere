const REDACT_KEYS = ['password', 'password_hash', 'token', 'refresh_token', 'secret', 'authorization', 'api_key'];

export function sanitizeForLog(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') {
    return obj
      .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
      .replace(/postgresql:\/\/[^\s"']+/gi, 'postgresql://[REDACTED]');
  }
  if (Array.isArray(obj)) {
    return obj.map(sanitizeForLog);
  }
  if (typeof obj === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (REDACT_KEYS.some((rk) => k.toLowerCase().includes(rk))) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeForLog(v);
      }
    }
    return out;
  }
  return obj;
}

export const logger = {
  info(message: string, meta: Record<string, unknown> = {}) {
    console.log(
      JSON.stringify({
        level: 'info',
        timestamp: new Date().toISOString(),
        message,
        ...(sanitizeForLog(meta) as Record<string, unknown>),
      })
    );
  },
  warn(message: string, meta: Record<string, unknown> = {}) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        timestamp: new Date().toISOString(),
        message,
        ...(sanitizeForLog(meta) as Record<string, unknown>),
      })
    );
  },
  error(message: string, meta: Record<string, unknown> = {}) {
    console.error(
      JSON.stringify({
        level: 'error',
        timestamp: new Date().toISOString(),
        message,
        ...(sanitizeForLog(meta) as Record<string, unknown>),
      })
    );
  },
};
