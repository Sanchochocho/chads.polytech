import type { Metrics, ScanErrorCode } from '../types.js';

/** Feature Vector (Face Geometry Spec §8). Только агрегированные значения: без кадров и landmarks. */
export interface FeatureVector {
  battleId: string;
  /** Необязателен: Backend определяет участника по auth/session; при несовпадении — отклонить. */
  participantId?: string;
  challengeNonce: string;
  capturedAt: string;
  geometryVersion: string;
  modelHash: string;
  qualityVersion: string;
  validFrameCount: number;
  metrics: Metrics;
  qualityFlags: string[];
  clientIntegrity: 'UNVERIFIED_CLIENT';
}

/** Коды успешных проверок, которые клиент передаёт в qualityFlags. */
export const QUALITY_FLAGS = [
  'SINGLE_FACE',
  'LANDMARKS_VALID',
  'POSE_OK',
  'FACE_SIZE_OK',
  'EXPRESSION_OK',
  'LIGHT_OK',
  'MIN_FRAMES_OK',
  'STABILITY_OK',
] as const;
export type QualityFlag = (typeof QUALITY_FLAGS)[number];

export interface ScanContext { battleId: string; challengeNonce: string }

export interface ScanProgress {
  attempt: number;
  candidates: number;
  validFrames: number;
  maxCandidates: number;
  minValidFrames: number;
  /** Последняя причина отбраковки (подсказка UI). */
  hint?: string;
}

export type ScanResult =
  | { ok: true; vector: FeatureVector }
  | { ok: false; code: ScanErrorCode; retryAllowed: boolean; hint?: string };

/** Интерфейс, согласованный с потоком прототипа батла. */
export interface FaceScanner {
  scan(video: HTMLVideoElement, ctx: ScanContext, onProgress?: (p: ScanProgress) => void): Promise<ScanResult>;
}
