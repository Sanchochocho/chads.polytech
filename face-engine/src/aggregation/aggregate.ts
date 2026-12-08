import { METRIC_IDS, type MetricId, type Metrics } from '../types.js';
import { mad, median } from '../geometry/vec.js';
import type { QualityConfig } from '../quality/config.js';

export interface MetricStats { value: number; mad: number; relativeMad: number; kept: number; dropped: number }

export type AggregateResult =
  | { ok: true; metrics: Metrics; stats: Record<MetricId, MetricStats>; validFrameCount: number }
  | { ok: false; code: 'INSUFFICIENT_FRAMES' | 'QUALITY_UNSTABLE'; validFrameCount: number; stats?: Record<MetricId, MetricStats>; unstable?: MetricId[] };

/** Отбрасывает значения, отклоняющиеся от медианы более чем на k×MAD (при MAD=0 остаются только равные медиане). */
export function rejectOutliers(values: readonly number[], k: number): number[] {
  const med = median(values);
  const m = mad(values, med);
  return values.filter((v) => Math.abs(v - med) <= k * m);
}

/**
 * Временная агрегация (Face Geometry Spec §7):
 * ≥ minValidFrames кадров → для каждой метрики отсечение 3×MAD → медиана оставшихся →
 * stability gate (Relative MAD ≤ 5% для ratio, MAD ≤ 1.5° для углов) на оставшихся кадрах.
 */
export function aggregate(samples: readonly Metrics[], cfg: QualityConfig): AggregateResult {
  const validFrameCount = samples.length;
  if (validFrameCount < cfg.minValidFrames) return { ok: false, code: 'INSUFFICIENT_FRAMES', validFrameCount };

  const metrics = {} as Metrics;
  const stats = {} as Record<MetricId, MetricStats>;
  for (const id of METRIC_IDS) {
    const all = samples.map((s) => s[id]);
    const kept = rejectOutliers(all, cfg.outlierMadK);
    const value = median(kept);
    const m = mad(kept, value);
    metrics[id] = value;
    stats[id] = { value, mad: m, relativeMad: value !== 0 ? m / Math.abs(value) : m === 0 ? 0 : Infinity, kept: kept.length, dropped: all.length - kept.length };
  }

  const unstable: MetricId[] = [];
  for (const id of cfg.stabilityRatioFeatures) if (!(stats[id].relativeMad <= cfg.maxRelativeMad)) unstable.push(id);
  for (const id of cfg.stabilityAngleFeatures) if (!(stats[id].mad <= cfg.maxAngleMadDeg)) unstable.push(id);
  if (unstable.length) return { ok: false, code: 'QUALITY_UNSTABLE', validFrameCount, stats, unstable };

  return { ok: true, metrics, stats, validFrameCount };
}
