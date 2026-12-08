export type MetricId = 'G01' | 'G02' | 'G03' | 'G04' | 'G05' | 'G06' | 'G07' | 'G08';
export const METRIC_IDS: readonly MetricId[] = ['G01', 'G02', 'G03', 'G04', 'G05', 'G06', 'G07', 'G08'];
export type Metrics = Record<MetricId, number>;

/** Метрики в градусах (stability: MAD ≤ 1.5°). Остальные — безразмерные. */
export const ANGLE_METRICS: readonly MetricId[] = ['G05', 'G06'];

export interface Point2 { x: number; y: number }
/** Нормализованный landmark MediaPipe (x,y ∈ [0,1] относительно кадра, z — относительная глубина). */
export interface NormalizedLandmark { x: number; y: number; z: number }

/** Коды ошибок скана (Face Geometry Spec §9) + итоговый NO_VALID_SCAN (Math Model §3.1). */
export type ScanErrorCode =
  | 'CAMERA_PERMISSION_DENIED'
  | 'NO_FACE'
  | 'MULTIPLE_FACES'
  | 'POSE_OUT_OF_RANGE'
  | 'LOW_LIGHT_OR_BLUR'
  | 'INSUFFICIENT_FRAMES'
  | 'QUALITY_UNSTABLE'
  | 'NO_VALID_SCAN'
  | 'MODEL_INTEGRITY_FAILED';
