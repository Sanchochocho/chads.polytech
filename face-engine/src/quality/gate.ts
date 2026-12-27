import type { NormalizedLandmark } from '../types.js';
import { MAPPED_LANDMARK_IDS } from '../geometry/landmarkMap.js';
import { boundingBox, toPixels } from '../geometry/metrics.js';
import { decomposePose, type MatrixLike, type Pose } from '../geometry/pose.js';
import type { LumaStats } from './luminance.js';
import type { QualityConfig } from './config.js';

/** Причины отбраковки кадра (внутренние подсказки UI). */
export type FrameRejectReason =
  | 'NO_FACE'
  | 'MULTIPLE_FACES'
  | 'LANDMARKS_INVALID'
  | 'POSE_OUT_OF_RANGE'
  | 'FACE_TOO_FAR'
  | 'FACE_TOO_CLOSE'
  | 'LOW_LIGHT_OR_BLUR'
  | 'BLINK'
  | 'JAW_OPEN';

export interface FrameObservation {
  faces: readonly (readonly NormalizedLandmark[])[];
  /** Blendshapes первого лица: categoryName → score. */
  blendshapes?: Readonly<Record<string, number>>;
  matrix?: MatrixLike;
  frameWidth: number;
  frameHeight: number;
  /** Ленивая оценка яркости crop лица (bbox в пикселях) — вызывается только если остальные проверки пройдены. */
  luma?: (box: { x: number; y: number; width: number; height: number }) => LumaStats;
}

export type GateResult =
  | { ok: true; landmarks: readonly NormalizedLandmark[]; pose: Pose; neutralExpression: boolean; luma?: LumaStats }
  | { ok: false; reason: FrameRejectReason; pose?: Pose };

export function qualityGate(f: FrameObservation, cfg: QualityConfig): GateResult {
  if (f.faces.length === 0) return { ok: false, reason: 'NO_FACE' };
  if (f.faces.length > 1) return { ok: false, reason: 'MULTIPLE_FACES' };
  const lms = f.faces[0];

  for (const id of MAPPED_LANDMARK_IDS) {
    const p = lms[id];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) {
      return { ok: false, reason: 'LANDMARKS_INVALID' };
    }
  }

  if (!f.matrix) return { ok: false, reason: 'POSE_OUT_OF_RANGE' };
  const pose = decomposePose(f.matrix);
  if (![pose.yawDeg, pose.pitchDeg, pose.rollDeg].every(Number.isFinite)) return { ok: false, reason: 'POSE_OUT_OF_RANGE' };
  if (Math.abs(pose.yawDeg) > cfg.maxAbsYawDeg || Math.abs(pose.pitchDeg) > cfg.maxAbsPitchDeg || Math.abs(pose.rollDeg) > cfg.maxAbsRollDeg) {
    return { ok: false, reason: 'POSE_OUT_OF_RANGE', pose };
  }

  const box = boundingBox(toPixels(lms, f.frameWidth, f.frameHeight));
  if (box.height > cfg.maxBoxHeightFrac * f.frameHeight) return { ok: false, reason: 'FACE_TOO_CLOSE', pose };
  if (box.height < cfg.minBoxHeightFrac * f.frameHeight || box.height < cfg.minBoxHeightPx || box.width < cfg.minBoxWidthFrac * f.frameWidth) {
    return { ok: false, reason: 'FACE_TOO_FAR', pose };
  }

  const bs = f.blendshapes ?? {};
  const blinkL = bs.eyeBlinkLeft, blinkR = bs.eyeBlinkRight, jaw = bs.jawOpen;
  // Без blendshapes невозможно проверить моргание/мимику → кадр не принимается.
  if (blinkL === undefined || blinkR === undefined || jaw === undefined) return { ok: false, reason: 'BLINK', pose };
  if (!(blinkL < cfg.maxBlink && blinkR < cfg.maxBlink)) return { ok: false, reason: 'BLINK', pose };
  if (!(jaw < cfg.maxJawOpen)) return { ok: false, reason: 'JAW_OPEN', pose };

  let luma: LumaStats | undefined;
  if (f.luma) {
    const x = Math.max(0, Math.floor(box.minX)), y = Math.max(0, Math.floor(box.minY));
    luma = f.luma({ x, y, width: Math.min(f.frameWidth - x, Math.ceil(box.width)), height: Math.min(f.frameHeight - y, Math.ceil(box.height)) });
    if (!(luma.meanLuma >= cfg.minMeanLuma && luma.meanLuma <= cfg.maxMeanLuma && luma.clippedFrac <= cfg.maxClippedFrac)) {
      return { ok: false, reason: 'LOW_LIGHT_OR_BLUR', pose };
    }
  }

  const smileL = bs.mouthSmileLeft ?? 0, smileR = bs.mouthSmileRight ?? 0;
  const neutralExpression = smileL < cfg.maxSmileForNeutral && smileR < cfg.maxSmileForNeutral;
  return { ok: true, landmarks: lms, pose, neutralExpression, luma };
}
