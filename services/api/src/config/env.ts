import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://routesphere:routesphere_dev_pw@localhost:5432/routesphere'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_ACCESS_SECRET: z.string().min(16).default('dev-access-secret-change-in-production-32chars'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev-refresh-secret-change-in-production-32chars'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  JWT_REFRESH_TTL_SECONDS: z.coerce.number().int().positive().default(604800),
  INTERNAL_SERVICE_SECRET: z.string().min(8).default('dev-internal-hmac-secret'),
  WEBHOOK_SIGNING_SECRET: z.string().min(8).default('dev-webhook-hmac-secret'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  TRACKING_SERVICE_URL: z.string().default('http://localhost:8001'),
  ROUTE_SERVICE_URL: z.string().default('http://localhost:8002'),
  AI_SERVICE_URL: z.string().default('http://localhost:8003'),
  AI_ENABLED: z
    .string()
    .transform((v) => v === 'true')
    .default('true'),
  GEOCODING_MODE: z.enum(['mock', 'nominatim']).default('mock'),
});

export const env = envSchema.parse(process.env);
