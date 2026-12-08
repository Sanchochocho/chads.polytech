import { METRIC_IDS } from '../types.js';
import type { FeatureVector } from '../contracts/featureVector.js';
import { QUALITY_FLAGS } from '../contracts/featureVector.js';
import { InvalidScoreInputError, type ArtifactScoringEngine } from './engine.js';

/**
 * Серверная проверка Feature Vector (Face Geometry Spec §8, Math Model §6.2, NFR-08).
 * Не проверяет здесь: membership в battle, одноразовость nonce и его привязку к userId/TTL —
 * это обязанности Backend-сервиса с хранилищем (передаются в checkNonce/ownership снаружи).
 */
export type VectorRejectCode = 'INVALID_SCHEMA' | 'VERSION_MISMATCH' | 'INVALID_SCORE_INPUT' | 'TIMESTAMP_OUT_OF_WINDOW';

export interface ValidationPolicy {
  supportedGeometryVersions: readonly string[];
  supportedQualityVersions: readonly string[];
  supportedModelHashes: readonly string[];
  now: Date;
  /** Насколько capturedAt может быть в прошлом (по умолчанию 120 c = TTL nonce) — допущение A7. */
  maxAgeMs?: number;
  /** Допуск расхождения часов в будущее (по умолчанию 10 c) — допущение A7. */
  maxFutureSkewMs?: number;
}

const ALLOWED_KEYS = new Set([
  'battleId', 'participantId', 'challengeNonce', 'capturedAt', 'geometryVersion', 'modelHash',
  'qualityVersion', 'validFrameCount', 'metrics', 'qualityFlags', 'clientIntegrity',
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEX128 = /^[0-9a-f]{32}$/i;

export type VectorValidation = { ok: true; vector: FeatureVector } | { ok: false; code: VectorRejectCode; reason: string };

export function validateFeatureVector(input: unknown, engine: ArtifactScoringEngine, policy: ValidationPolicy): VectorValidation {
  const bad = (code: VectorRejectCode, reason: string): VectorValidation => ({ ok: false, code, reason });
  if (!input || typeof input !== 'object' || Array.isArray(input)) return bad('INVALID_SCHEMA', 'not an object');
  const v = input as Record<string, unknown>;
  // Клиент не может прислать Score/Elo/outcome или любые лишние поля.
  for (const k of Object.keys(v)) if (!ALLOWED_KEYS.has(k)) return bad('INVALID_SCHEMA', `unexpected field ${k}`);

  if (typeof v.battleId !== 'string' || !UUID.test(v.battleId)) return bad('INVALID_SCHEMA', 'battleId');
  if (v.participantId !== undefined && (typeof v.participantId !== 'string' || !UUID.test(v.participantId))) return bad('INVALID_SCHEMA', 'participantId');
  if (typeof v.challengeNonce !== 'string' || !(UUID_V4.test(v.challengeNonce) || HEX128.test(v.challengeNonce))) return bad('INVALID_SCHEMA', 'challengeNonce');
  if (typeof v.capturedAt !== 'string' || Number.isNaN(Date.parse(v.capturedAt))) return bad('INVALID_SCHEMA', 'capturedAt');
  if (v.clientIntegrity !== 'UNVERIFIED_CLIENT') return bad('INVALID_SCHEMA', 'clientIntegrity');
  if (!Number.isInteger(v.validFrameCount) || (v.validFrameCount as number) < 24 || (v.validFrameCount as number) > 40) return bad('INVALID_SCHEMA', 'validFrameCount');
  if (!Array.isArray(v.qualityFlags) || !v.qualityFlags.every((f) => typeof f === 'string' && (QUALITY_FLAGS as readonly string[]).includes(f))) return bad('INVALID_SCHEMA', 'qualityFlags');
  if (new Set(v.qualityFlags).size !== v.qualityFlags.length) return bad('INVALID_SCHEMA', 'qualityFlags duplicates');

  for (const [field, list] of [['geometryVersion', policy.supportedGeometryVersions], ['qualityVersion', policy.supportedQualityVersions], ['modelHash', policy.supportedModelHashes]] as const) {
    if (typeof v[field] !== 'string') return bad('INVALID_SCHEMA', field);
    if (!list.includes(v[field] as string)) return bad('VERSION_MISMATCH', field);
  }
  if (v.geometryVersion !== engine.artifact.geometryVersion) return bad('VERSION_MISMATCH', 'geometryVersion vs scoring artifact');

  const t = Date.parse(v.capturedAt as string), now = policy.now.getTime();
  if (now - t > (policy.maxAgeMs ?? 120_000) || t - now > (policy.maxFutureSkewMs ?? 10_000)) return bad('TIMESTAMP_OUT_OF_WINDOW', 'capturedAt');

  const m = v.metrics;
  if (!m || typeof m !== 'object' || Array.isArray(m)) return bad('INVALID_SCHEMA', 'metrics');
  for (const k of Object.keys(m)) if (!(METRIC_IDS as readonly string[]).includes(k)) return bad('INVALID_SCHEMA', `metrics.${k}`);
  try {
    engine.validate(m as FeatureVector['metrics']);
  } catch (e) {
    if (e instanceof InvalidScoreInputError) return bad('INVALID_SCORE_INPUT', e.details);
    throw e;
  }
  return { ok: true, vector: v as unknown as FeatureVector };
}
