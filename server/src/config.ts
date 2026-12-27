import { VERSIONS, DEV_MOCK_SCANNER_HASH } from '@mogg/shared';
import { FACE_MODEL_SHA256 } from '@mogg/face-engine';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// .env из корня репозитория (удобно на Windows: не нужно экспортировать переменные вручную)
const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile) && process.env.NODE_ENV !== 'test' && !process.env.VITEST) process.loadEnvFile(envFile);

function bool(v: string | undefined, def: boolean): boolean {
  if (v === undefined) return def;
  return v === '1' || v.toLowerCase() === 'true';
}

const isProd = process.env.NODE_ENV === 'production';
const jwtSecret = process.env.JWT_SECRET ?? (isProd ? '' : 'dev-only-insecure-secret-change-me');
if (!jwtSecret) throw new Error('JWT_SECRET обязателен в production');

export const config = {
  isProd,
  port: Number(process.env.PORT ?? 3001),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://mogg:mogg@localhost:5432/mogg',
  jwtSecret,
  sessionTtlSec: 7 * 24 * 3600,
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  /**
   * До калибровки utility curves (scoring mode mock или preliminary) публичный Elo НЕ меняется
   * (Scoring Spec §10, Math Model §10.2 п.6). Флаг ниже — только для локальной разработки/тестов.
   */
  devApplyEloWithMockScoring: !isProd && bool(process.env.DEV_APPLY_ELO_WITH_MOCK_SCORING, false),
  /** Dev-заглушка сканера (без камеры/лица) — только для локальной отладки, в production запрещена. */
  devAllowMockScanner: !isProd && bool(process.env.DEV_ALLOW_MOCK_SCANNER, true),
  /** Зафиксированный checksum модели Face Landmarker (Implementation Decisions §9). */
  get acceptedModelHashes(): string[] {
    return this.devAllowMockScanner ? [FACE_MODEL_SHA256, DEV_MOCK_SCANNER_HASH] : [FACE_MODEL_SHA256];
  },
  versions: VERSIONS,
  turn: {
    urls: (process.env.TURN_URLS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    secret: process.env.TURN_SECRET ?? '',
    ttlSec: 600,
  },
  stunUrls: (process.env.STUN_URLS ?? 'stun:stun.l.google.com:19302').split(',').map((s) => s.trim()).filter(Boolean),
  sweepIntervalMs: Number(process.env.SWEEP_INTERVAL_MS ?? 1000),
};
export type Config = typeof config;
