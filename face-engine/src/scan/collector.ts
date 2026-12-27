import type { Metrics, ScanErrorCode } from '../types.js';
import { computeMetrics } from '../geometry/metrics.js';
import { qualityGate, type FrameObservation, type FrameRejectReason, type GateResult } from '../quality/gate.js';
import type { QualityConfig } from '../quality/config.js';
import { aggregate, type AggregateResult } from '../aggregation/aggregate.js';
import type { QualityFlag } from '../contracts/featureVector.js';

/** Независимое от браузера ядро одной попытки скана: Quality Gate → G01..G08 → агрегация. */
export class ScanAttemptCollector {
  readonly samples: Metrics[] = [];
  readonly rejects: Partial<Record<FrameRejectReason, number>> = {};
  candidates = 0;
  private lumaChecked = true;

  constructor(private readonly cfg: QualityConfig) {}

  add(obs: FrameObservation): GateResult {
    this.candidates++;
    const g = qualityGate(obs, this.cfg);
    if (!g.ok) {
      this.rejects[g.reason] = (this.rejects[g.reason] ?? 0) + 1;
      return g;
    }
    if (!g.luma) this.lumaChecked = false;
    this.samples.push(
      computeMetrics({ landmarks: g.landmarks, frameWidth: obs.frameWidth, frameHeight: obs.frameHeight, rollDeg: g.pose.rollDeg, yawDeg: g.pose.yawDeg, neutralExpression: g.neutralExpression }),
    );
    return g;
  }

  /** Самая частая причина отбраковки — для подсказки пользователю. */
  dominantReject(): FrameRejectReason | undefined {
    let best: FrameRejectReason | undefined, n = 0;
    for (const [k, v] of Object.entries(this.rejects) as [FrameRejectReason, number][]) if (v > n) { best = k; n = v; }
    return best;
  }

  finish(): AggregateResult & { flags: QualityFlag[]; errorCode?: ScanErrorCode } {
    const r = aggregate(this.samples, this.cfg);
    if (!r.ok) {
      // Для недостатка кадров отдаём более конкретную причину, если она очевидна (NO_FACE/MULTIPLE_FACES/POSE/LIGHT).
      const dom = this.dominantReject();
      const specific: ScanErrorCode | undefined =
        r.code === 'INSUFFICIENT_FRAMES' && (dom === 'NO_FACE' || dom === 'MULTIPLE_FACES' || dom === 'POSE_OUT_OF_RANGE' || dom === 'LOW_LIGHT_OR_BLUR') ? dom : undefined;
      return { ...r, flags: [], errorCode: specific ?? r.code };
    }
    const flags: QualityFlag[] = ['SINGLE_FACE', 'LANDMARKS_VALID', 'POSE_OK', 'FACE_SIZE_OK', 'EXPRESSION_OK'];
    if (this.lumaChecked) flags.push('LIGHT_OK');
    flags.push('MIN_FRAMES_OK', 'STABILITY_OK');
    return { ...r, flags };
  }
}
