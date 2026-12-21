import type { MetricId } from '../types.js';

/**
 * Пороги quality-v1.1 (v1.0 + окно высоты лица 40–60%; G08 вне stability gate — подтверждено владельцем) (Face Geometry Spec §6–7, Implementation Decisions §3–4).
 * Изменение любого значения = новая QUALITY_VERSION.
 */
export interface QualityConfig {
  minConfidence: number;          // detection/presence/tracking (передаётся в FaceLandmarker options)
  maxAbsYawDeg: number;
  maxAbsPitchDeg: number;
  maxAbsRollDeg: number;
  minBoxHeightFrac: number;
  /** quality-v1.1: верхняя граница высоты лица — ограничивает дистанцию и перспективные искажения. */
  maxBoxHeightFrac: number;
  minBoxHeightPx: number;
  minBoxWidthFrac: number;
  minMeanLuma: number;
  maxMeanLuma: number;
  maxClippedFrac: number;
  /** Пиксель «клиппирован», если luma ≤ lowClip или ≥ highClip (допущение A6). */
  lowClipLuma: number;
  highClipLuma: number;
  maxBlink: number;               // eyeBlinkLeft/Right < 0.50
  maxJawOpen: number;             // jawOpen < 0.25
  /** Нейтральная мимика для пары 61/291 (допущение A4): mouthSmileLeft/Right < этого значения. */
  maxSmileForNeutral: number;
  sampleIntervalMs: number;       // 10 FPS
  scanDurationMs: number;         // 4 c
  maxCandidates: number;          // 40
  minValidFrames: number;         // 24
  outlierMadK: number;            // 3×MAD
  maxRelativeMad: number;         // 5% для ratio features
  maxAngleMadDeg: number;         // 1.5° для углов
  /** Ratio features, к которым применяется Relative MAD (допущение A3: G08 по умолчанию исключён). */
  stabilityRatioFeatures: readonly MetricId[];
  stabilityAngleFeatures: readonly MetricId[];
  maxAttempts: number;            // 2
  maxAnalysisMs: number;          // 20 c на участника
}

/** quality-v1.1 (имя константы сохранено для совместимости импорта). */
export const QUALITY_V1: QualityConfig = Object.freeze<QualityConfig>({
  minConfidence: 0.7,
  maxAbsYawDeg: 12,
  maxAbsPitchDeg: 10,
  maxAbsRollDeg: 8,
  minBoxHeightFrac: 0.4,
  maxBoxHeightFrac: 0.6,
  minBoxHeightPx: 160,
  minBoxWidthFrac: 0.2,
  minMeanLuma: 40,
  maxMeanLuma: 220,
  maxClippedFrac: 0.1,
  lowClipLuma: 5,
  highClipLuma: 250,
  maxBlink: 0.5,
  maxJawOpen: 0.25,
  maxSmileForNeutral: 0.5,
  sampleIntervalMs: 100,
  scanDurationMs: 4000,
  maxCandidates: 40,
  minValidFrames: 24,
  outlierMadK: 3,
  maxRelativeMad: 0.05,
  maxAngleMadDeg: 1.5,
  stabilityRatioFeatures: ['G01', 'G02', 'G03', 'G04', 'G07'],
  stabilityAngleFeatures: ['G05', 'G06'],
  maxAttempts: 2,
  maxAnalysisMs: 20000,
});
