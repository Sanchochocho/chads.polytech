import type { MetricId } from '../types.js';

/** Utility curve: кусочно-линейная по узлам (≤4 узла по Scoring Spec §4), значения 0..100, плоская экстраполяция. */
export interface UtilityCurve { knots: ReadonlyArray<readonly [x: number, u: number]> }

export interface ScoringWeights { proportion: number; eyes: number; canthal: number; jaw: number; symmetry: number }

/** mock: только для тестов; preliminary: рабочие шкалы без проверки на оценках людей; calibrated: после калибровки. */
export type ScoringMode = 'mock' | 'preliminary' | 'calibrated';

/** Scoring artifact (Scoring Spec §9). Неизменяемый; хэш проверяется при загрузке. */
export interface ScoringArtifact {
  scoringVersion: string;
  geometryVersion: string;
  mode: ScoringMode;
  weights: ScoringWeights;
  /** Внутренние веса компонентов (Scoring Spec §3). */
  componentWeights: { P: [number, number]; E: [number, number]; C: [number, number] };
  utilityCurves: Record<MetricId, UtilityCurve>;
  /** Допустимые диапазоны входных метрик; вне диапазона → INVALID_SCORE_INPUT. */
  inputRanges: Record<MetricId, readonly [min: number, max: number]>;
  normalization?: Record<MetricId, { median: number; iqr: number }>;
  calibrationDatasetId: string | null;
  validationMetrics: Record<string, number> | null;
  notes?: string;
}

export function evalCurve(c: UtilityCurve, x: number): number {
  const k = c.knots;
  if (x <= k[0][0]) return k[0][1];
  if (x >= k[k.length - 1][0]) return k[k.length - 1][1];
  for (let i = 1; i < k.length; i++) {
    if (x <= k[i][0]) {
      const [x0, u0] = k[i - 1], [x1, u1] = k[i];
      return u0 + ((x - x0) / (x1 - x0)) * (u1 - u0);
    }
  }
  return k[k.length - 1][1];
}

/** Детерминированная сериализация (сортировка ключей) для artifactHash. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canonicalJson).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v as object).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .map((k) => JSON.stringify(k) + ':' + canonicalJson((v as Record<string, unknown>)[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}
