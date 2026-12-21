import { GEOMETRY_VERSION, QUALITY_VERSION, type FaceScanner, type ScanProgress, type ScanResult, type ScanContext } from '@mogg/face-engine';
import { DEV_MOCK_SCANNER_HASH } from '@mogg/shared';

export type { FaceScanner, ScanProgress, ScanResult };

/** Реальный сканер: MediaPipe Face Landmarker + Geometry Engine (пакет face-engine). */
export async function createMediaPipeScanner(): Promise<FaceScanner & { init(): Promise<void>; reset(id: string): void }> {
  const mod = await import('@mogg/face-engine/browser');
  const s = new mod.MediaPipeFaceScanner({ wasmBaseUrl: '/mediapipe/wasm' });
  return s;
}

/**
 * DEV-заглушка сканера: не анализирует лицо, генерирует правдоподобные агрегированные метрики.
 * Нужна только для отладки WebRTC/state machine без камеры с лицом. Сервер принимает её modelHash
 * только вне production. Включается параметром ?scanner=mock.
 */
export class DevMockScanner implements FaceScanner {
  private attempts = new Map<string, number>();
  constructor(private fail = false) {}
  async init() {}
  reset(id: string) { this.attempts.delete(id); }
  async scan(_video: HTMLVideoElement, ctx: ScanContext, onProgress?: (p: ScanProgress) => void): Promise<ScanResult> {
    const attempt = (this.attempts.get(ctx.battleId) ?? 0) + 1;
    this.attempts.set(ctx.battleId, attempt);
    let valid = 0;
    for (let i = 1; i <= 40; i++) {
      await new Promise((r) => setTimeout(r, 100));
      if (i % 5 !== 0) valid++;
      onProgress?.({ attempt, candidates: i, validFrames: valid, maxCandidates: 40, minValidFrames: 24 });
    }
    if (this.fail) return { ok: false, code: attempt >= 2 ? 'NO_VALID_SCAN' : 'POSE_OUT_OF_RANGE', retryAllowed: attempt < 2, hint: 'DEV: имитация неудачи' };
    const j = (x: number, d: number) => +(x + (Math.random() - 0.5) * d).toFixed(4);
    return {
      ok: true,
      vector: {
        battleId: ctx.battleId,
        challengeNonce: ctx.challengeNonce,
        capturedAt: new Date().toISOString(),
        geometryVersion: GEOMETRY_VERSION,
        modelHash: DEV_MOCK_SCANNER_HASH,
        qualityVersion: QUALITY_VERSION,
        validFrameCount: valid,
        metrics: {
          G01: j(0.88, 0.12), G02: j(0.36, 0.06), G03: j(0.21, 0.04), G04: j(0.45, 0.06),
          G05: j(4, 8), G06: Math.abs(j(1.5, 3)), G07: j(0.8, 0.12), G08: Math.abs(j(0.03, 0.03)),
        },
        qualityFlags: ['SINGLE_FACE', 'LANDMARKS_VALID', 'POSE_OK', 'FACE_SIZE_OK', 'EXPRESSION_OK', 'LIGHT_OK', 'MIN_FRAMES_OK', 'STABILITY_OK'],
        clientIntegrity: 'UNVERIFIED_CLIENT',
      },
    };
  }
}
