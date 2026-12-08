/**
 * Браузерный сканер на MediaPipe Face Landmarker (@mediapipe/tasks-vision, режим VIDEO).
 * Реализует FaceScanner: 10 FPS × 4 c (до 40 кандидатов), ≥24 валидных, 1 повтор, лимит 20 c.
 * Кадры и landmarks остаются в памяти браузера; наружу уходит только агрегированный FeatureVector.
 *
 * Выполнение: throttled main-thread (допустимый fallback по Implementation Decisions §2).
 * Перенос в Web Worker — следующий шаг (см. README).
 */
import { FaceLandmarker, FilesetResolver, type FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import type { FaceScanner, FeatureVector, ScanContext, ScanProgress, ScanResult } from '../contracts/featureVector.js';
import { QUALITY_V1, type QualityConfig } from '../quality/config.js';
import { lumaStats } from '../quality/luminance.js';
import type { FrameObservation } from '../quality/gate.js';
import { ScanAttemptCollector } from './collector.js';
import { FACE_MODEL_SHA256, FACE_MODEL_URL, GEOMETRY_VERSION, QUALITY_VERSION, TASKS_VISION_VERSION } from '../versions.js';

/**
 * WASM по умолчанию раздаётся самим приложением из node_modules/@mediapipe/tasks-vision/wasm
 * (версия совпадает с lockfile, нет зависимости от CDN). См. vite.config.ts — плагин копирования.
 */
export const DEFAULT_WASM_BASE_URL = '/mediapipe/wasm';
export const CDN_WASM_BASE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/wasm`;

export interface MediaPipeScannerOptions {
  modelUrl?: string;
  expectedModelHash?: string;
  wasmBaseUrl?: string;
  delegate?: 'GPU' | 'CPU';
  quality?: QualityConfig;
  /** Колбэк каждого обработанного кадра (для отладки/overlay в демо). */
  onFrame?: (result: FaceLandmarkerResult, gate: ReturnType<ScanAttemptCollector['add']>) => void;
}

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', buf);
  return 'sha256:' + Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('');
}

export class MediaPipeFaceScanner implements FaceScanner {
  private landmarker?: FaceLandmarker;
  private modelHash = '';
  private lastTs = 0;
  private attempts = new Map<string, number>();
  private startedAt = new Map<string, number>();
  private readonly cfg: QualityConfig;
  private canvas?: OffscreenCanvas | HTMLCanvasElement;

  constructor(private readonly opts: MediaPipeScannerOptions = {}) {
    this.cfg = opts.quality ?? QUALITY_V1;
  }

  /** Загружает и проверяет model asset (checksum), создаёт FaceLandmarker. GPU с откатом на CPU. */
  async init(): Promise<void> {
    if (this.landmarker) return;
    const res = await fetch(this.opts.modelUrl ?? FACE_MODEL_URL);
    if (!res.ok) throw new Error(`Model download failed: ${res.status}`);
    const buf = await res.arrayBuffer();
    this.modelHash = await sha256Hex(buf);
    const expected = this.opts.expectedModelHash ?? FACE_MODEL_SHA256;
    if (this.modelHash !== expected) throw Object.assign(new Error('MODEL_INTEGRITY_FAILED'), { code: 'MODEL_INTEGRITY_FAILED' });

    const fileset = await FilesetResolver.forVisionTasks(
      this.opts.wasmBaseUrl ?? DEFAULT_WASM_BASE_URL,
    );
    const make = (delegate: 'GPU' | 'CPU') =>
      FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: new Uint8Array(buf), delegate },
        runningMode: 'VIDEO',
        numFaces: 2,
        minFaceDetectionConfidence: this.cfg.minConfidence,
        minFacePresenceConfidence: this.cfg.minConfidence,
        minTrackingConfidence: this.cfg.minConfidence,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
    const preferred = this.opts.delegate ?? 'GPU';
    try {
      this.landmarker = await make(preferred);
    } catch (e) {
      if (preferred === 'CPU') throw e;
      this.landmarker = await make('CPU');
    }
  }

  getModelHash(): string { return this.modelHash; }

  /** Одна попытка скана. Вторая неудача для того же battleId → NO_VALID_SCAN. */
  async scan(video: HTMLVideoElement, ctx: ScanContext, onProgress?: (p: ScanProgress) => void): Promise<ScanResult> {
    try {
      await this.init();
    } catch (e) {
      return { ok: false, code: (e as { code?: string }).code === 'MODEL_INTEGRITY_FAILED' ? 'MODEL_INTEGRITY_FAILED' : 'NO_VALID_SCAN', retryAllowed: false };
    }
    const cfg = this.cfg;
    const attempt = (this.attempts.get(ctx.battleId) ?? 0) + 1;
    if (attempt > cfg.maxAttempts) return { ok: false, code: 'NO_VALID_SCAN', retryAllowed: false };
    this.attempts.set(ctx.battleId, attempt);
    if (!this.startedAt.has(ctx.battleId)) this.startedAt.set(ctx.battleId, performance.now());
    const deadline = this.startedAt.get(ctx.battleId)! + cfg.maxAnalysisMs;

    const collector = new ScanAttemptCollector(cfg);
    const t0 = performance.now();
    for (let i = 0; i < cfg.maxCandidates; i++) {
      const due = t0 + i * cfg.sampleIntervalMs;
      const wait = due - performance.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      if (performance.now() > deadline) break;
      if (performance.now() - t0 > cfg.scanDurationMs + cfg.sampleIntervalMs) break;
      this.processFrame(video, collector);
      onProgress?.({ attempt, candidates: collector.candidates, validFrames: collector.samples.length, maxCandidates: cfg.maxCandidates, minValidFrames: cfg.minValidFrames, hint: collector.dominantReject() });
    }

    const r = collector.finish();
    if (!r.ok) {
      const retryAllowed = attempt < cfg.maxAttempts && performance.now() < deadline;
      return { ok: false, code: retryAllowed ? r.errorCode! : 'NO_VALID_SCAN', retryAllowed, hint: r.code === 'QUALITY_UNSTABLE' ? 'QUALITY_UNSTABLE' : collector.dominantReject() };
    }
    const vector: FeatureVector = {
      battleId: ctx.battleId,
      challengeNonce: ctx.challengeNonce,
      capturedAt: new Date().toISOString(),
      geometryVersion: GEOMETRY_VERSION,
      modelHash: this.modelHash,
      qualityVersion: QUALITY_VERSION,
      validFrameCount: r.validFrameCount,
      metrics: r.metrics,
      qualityFlags: r.flags,
      clientIntegrity: 'UNVERIFIED_CLIENT',
    };
    return { ok: true, vector };
  }

  /** Сброс счётчика попыток (новый батл). */
  reset(battleId: string): void { this.attempts.delete(battleId); this.startedAt.delete(battleId); }

  /** Один кадр без накопления (live-preview, overlay-проверка mapping). Нужен предварительный init(). */
  inspect(video: HTMLVideoElement): { result: FaceLandmarkerResult; gate: ReturnType<ScanAttemptCollector['add']>; frameWidth: number; frameHeight: number } | undefined {
    const c = new ScanAttemptCollector(this.cfg);
    let out: ReturnType<MediaPipeFaceScanner['inspect']>;
    this.processFrame(video, c, (result, gate) => (out = { result, gate, frameWidth: video.videoWidth, frameHeight: video.videoHeight }));
    return out;
  }

  private processFrame(video: HTMLVideoElement, collector: ScanAttemptCollector, cb = this.opts.onFrame) {
    const lm = this.landmarker!;
    const w = video.videoWidth, h = video.videoHeight;
    if (!w || !h) return;
    let ts = performance.now();
    if (ts <= this.lastTs) ts = this.lastTs + 1; // монотонный timestamp
    this.lastTs = ts;
    const res = lm.detectForVideo(video, ts);
    const bsRaw = res.faceBlendshapes?.[0]?.categories ?? [];
    const blendshapes: Record<string, number> = {};
    for (const c of bsRaw) blendshapes[c.categoryName] = c.score;
    const obs: FrameObservation = {
      faces: res.faceLandmarks,
      blendshapes: res.faceBlendshapes?.length ? blendshapes : undefined,
      matrix: res.facialTransformationMatrixes?.[0],
      frameWidth: w,
      frameHeight: h,
      luma: (box) => this.cropLuma(video, box),
    };
    const g = collector.add(obs);
    cb?.(res, g);
  }

  /** Яркость crop лица: исходный (невидеркальный) кадр уменьшается до ≤128 px по большей стороне. */
  private cropLuma(video: HTMLVideoElement, box: { x: number; y: number; width: number; height: number }) {
    const scale = Math.min(1, 128 / Math.max(box.width, box.height));
    const cw = Math.max(1, Math.round(box.width * scale)), ch = Math.max(1, Math.round(box.height * scale));
    if (!this.canvas) this.canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(cw, ch) : document.createElement('canvas');
    this.canvas.width = cw; this.canvas.height = ch;
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
    ctx.drawImage(video, box.x, box.y, box.width, box.height, 0, 0, cw, ch);
    const data = ctx.getImageData(0, 0, cw, ch).data;
    return lumaStats(data, this.cfg.lowClipLuma, this.cfg.highClipLuma);
  }

  close(): void { this.landmarker?.close(); this.landmarker = undefined; }
}
