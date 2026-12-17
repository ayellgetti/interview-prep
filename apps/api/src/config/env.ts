import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  APP_URL: z.string().url(),
  CRM_URL: z.string().url(),
  CORS_ORIGINS: z.string().transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(32),
  SESSION_TTL_SECONDS: z.coerce.number().default(7 * 24 * 3600),
  SESSION_MAX_SECONDS: z.coerce.number().default(30 * 24 * 3600),
  ADMIN_SESSION_TTL_SECONDS: z.coerce.number().default(4 * 3600),
  ADMIN_SESSION_MAX_SECONDS: z.coerce.number().default(12 * 3600),
  BCRYPT_COST: z.coerce.number().int().min(12).max(15).default(12),
  COOKIE_SECURE: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  SMTP_URL: z.string().default(''),
  EMAIL_FROM: z.string().default('InterviewForge <no-reply@localhost>'),
});

export const env = schema.parse(process.env);
export type Env = typeof env;
