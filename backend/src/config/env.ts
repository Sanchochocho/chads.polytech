import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  FRONTEND_ORIGIN: z.string().default('http://localhost:5173'),
  SESSION_SECRET: z.string().min(24).default('local-development-session-secret-change-me'),
  COOKIE_SECURE: z.string().optional(),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(7),
  INVITATION_TTL_SECONDS: z.coerce.number().int().positive().default(120),
  AI_PROVIDER: z.string().default('openai'),
  AI_API_KEY: z.string().optional().default(''),
  AI_MODEL: z.string().default('gpt-4.1-mini'),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  STUN_URL: z.string().default('stun:stun.l.google.com:19302'),
  TURN_URL: z.string().optional().default(''),
  TURN_USERNAME: z.string().optional().default(''),
  TURN_CREDENTIAL: z.string().optional().default(''),
});

export const env = envSchema.parse(process.env);
export const secureCookie = env.COOKIE_SECURE === undefined ? env.NODE_ENV === 'production' : env.COOKIE_SECURE === 'true';
if (env.COOKIE_SAME_SITE === 'none' && !secureCookie) {
  throw new Error('COOKIE_SAME_SITE=none requires COOKIE_SECURE=true.');
}
export const frontendOrigins = env.FRONTEND_ORIGIN.split(',').map((value) => value.trim()).filter(Boolean);
