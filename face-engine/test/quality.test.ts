import { describe, expect, it } from 'vitest';
import { qualityGate } from '../src/quality/gate.js';
import { QUALITY_V1 } from '../src/quality/config.js';
import { lumaStats } from '../src/quality/luminance.js';
import { aggregate, rejectOutliers } from '../src/aggregation/aggregate.js';
import { ScanAttemptCollector } from '../src/scan/collector.js';
import { NEUTRAL_BS, project } from './synthetic.js';
import type { Metrics } from '../src/types.js';

const okLuma = () => ({ meanLuma: 120, clippedFrac: 0.01 });
const obs = (o: Parameters<typeof project>[0] = {}, extra: Partial<Parameters<typeof qualityGate>[0]> = {}) => {
  const p = project(o);
  return { faces: [p.landmarks], blendshapes: NEUTRAL_BS, matrix: p.matrix, frameWidth: p.width, frameHeight: p.height, luma: okLuma, ...extra };
};

describe('Quality Gate quality-v1.1', () => {
  it('accepts a frontal neutral face', () => expect(qualityGate(obs(), QUALITY_V1).ok).toBe(true));
  it('face count must be exactly 1', () => {
    const p = project();
    expect(qualityGate(obs({}, { faces: [] }), QUALITY_V1)).toMatchObject({ ok: false, reason: 'NO_FACE' });
    expect(qualityGate(obs({}, { faces: [p.landmarks, p.landmarks] }), QUALITY_V1)).toMatchObject({ ok: false, reason: 'MULTIPLE_FACES' });
  });
  it.each([
    [{ yaw: 11.5 }, true], [{ yaw: 12.5 }, false], [{ yaw: -12.5 }, false],
    [{ pitch: 9.5 }, true], [{ pitch: 10.5 }, false], [{ pitch: -10.5 }, false],
    [{ roll: 7.5 }, true], [{ roll: 8.5 }, false], [{ roll: -8.5 }, false],
  ])('pose boundaries %o → %s', (pose, ok) => {
    const r = qualityGate(obs(pose), QUALITY_V1);
    expect(r.ok).toBe(ok);
    if (!ok) expect(r).toMatchObject({ reason: 'POSE_OUT_OF_RANGE' });
  });
  it('face size window 40–60% of frame height (quality-v1.1)', () => {
    expect(qualityGate(obs({ distanceCm: 120 }), QUALITY_V1)).toMatchObject({ ok: false, reason: 'FACE_TOO_FAR' });
    expect(qualityGate(obs({ distanceCm: 60 }), QUALITY_V1)).toMatchObject({ ok: false, reason: 'FACE_TOO_FAR' }); // < 40%
    expect(qualityGate(obs({ distanceCm: 32 }), QUALITY_V1)).toMatchObject({ ok: false, reason: 'FACE_TOO_CLOSE' }); // > 60%
    expect(qualityGate(obs({ distanceCm: 45 }), QUALITY_V1).ok).toBe(true);
    expect(qualityGate(obs({ distanceCm: 50 }), QUALITY_V1).ok).toBe(true);
  });
  it('blink and open jaw are rejected', () => {
    expect(qualityGate(obs({}, { blendshapes: { ...NEUTRAL_BS, eyeBlinkLeft: 0.6 } }), QUALITY_V1)).toMatchObject({ ok: false, reason: 'BLINK' });
    expect(qualityGate(obs({}, { blendshapes: { ...NEUTRAL_BS, jawOpen: 0.3 } }), QUALITY_V1)).toMatchObject({ ok: false, reason: 'JAW_OPEN' });
    expect(qualityGate(obs({}, { blendshapes: undefined }), QUALITY_V1).ok).toBe(false);
  });
  it('smile excludes the mouth pair (neutralExpression=false) but keeps the frame', () => {
    const r = qualityGate(obs({}, { blendshapes: { ...NEUTRAL_BS, mouthSmileLeft: 0.7 } }), QUALITY_V1);
    expect(r).toMatchObject({ ok: true, neutralExpression: false });
  });
  it('lighting thresholds', () => {
    expect(qualityGate(obs({}, { luma: () => ({ meanLuma: 30, clippedFrac: 0 }) }), QUALITY_V1)).toMatchObject({ ok: false, reason: 'LOW_LIGHT_OR_BLUR' });
    expect(qualityGate(obs({}, { luma: () => ({ meanLuma: 230, clippedFrac: 0 }) }), QUALITY_V1)).toMatchObject({ ok: false, reason: 'LOW_LIGHT_OR_BLUR' });
    expect(qualityGate(obs({}, { luma: () => ({ meanLuma: 120, clippedFrac: 0.11 }) }), QUALITY_V1)).toMatchObject({ ok: false, reason: 'LOW_LIGHT_OR_BLUR' });
    const px = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 128, 128, 128, 255, 100, 100, 100, 255]);
    expect(lumaStats(px, 5, 250)).toMatchObject({ clippedFrac: 0.5 });
  });
  it('NaN / out-of-frame landmarks are rejected', () => {
    const p = project();
    const bad = p.landmarks.map((l, i) => (i === 152 ? { ...l, y: 1.2 } : l));
    expect(qualityGate(obs({}, { faces: [bad] }), QUALITY_V1)).toMatchObject({ ok: false, reason: 'LANDMARKS_INVALID' });
    const nan = p.landmarks.map((l, i) => (i === 33 ? { ...l, x: NaN } : l));
    expect(qualityGate(obs({}, { faces: [nan] }), QUALITY_V1)).toMatchObject({ ok: false, reason: 'LANDMARKS_INVALID' });
  });
});

describe('temporal aggregation', () => {
  const base: Metrics = { G01: 0.74, G02: 0.41, G03: 0.19, G04: 0.47, G05: 1, G06: 0.5, G07: 0.81, G08: 0.02 };
  const jitter = (i: number, a = 0.003) => Object.fromEntries(Object.entries(base).map(([k, v]) => [k, v * (1 + a * Math.sin(i * 1.7 + k.charCodeAt(2)))])) as Metrics;

  it('3×MAD outlier filter drops a tracker glitch', () => {
    expect(rejectOutliers([1, 1.01, 0.99, 1.0, 1.02, 5], 3)).not.toContain(5);
  });
  it('< 24 frames → INSUFFICIENT_FRAMES', () => {
    expect(aggregate(Array.from({ length: 23 }, (_, i) => jitter(i)), QUALITY_V1)).toMatchObject({ ok: false, code: 'INSUFFICIENT_FRAMES' });
  });
  it('stable samples with a few glitches aggregate to the median', () => {
    const s = Array.from({ length: 30 }, (_, i) => jitter(i));
    s[3] = { ...s[3], G01: 1.3 }; s[9] = { ...s[9], G05: 15 };
    const r = aggregate(s, QUALITY_V1);
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.metrics.G01).toBeCloseTo(0.74, 2); expect(r.metrics.G05).toBeCloseTo(1, 1); expect(r.validFrameCount).toBe(30); }
  });
  it('unstable ratio → QUALITY_UNSTABLE', () => {
    const s = Array.from({ length: 30 }, (_, i) => ({ ...jitter(i), G01: 0.74 * (1 + 0.15 * Math.sin(i)) }));
    expect(aggregate(s, QUALITY_V1)).toMatchObject({ ok: false, code: 'QUALITY_UNSTABLE', unstable: ['G01'] });
  });
  it('unstable angle (MAD > 1.5°) → QUALITY_UNSTABLE', () => {
    const s = Array.from({ length: 30 }, (_, i) => ({ ...jitter(i), G05: 1 + 4 * Math.sin(i) }));
    expect(aggregate(s, QUALITY_V1)).toMatchObject({ ok: false, code: 'QUALITY_UNSTABLE', unstable: ['G05'] });
  });
});

describe('ScanAttemptCollector (frames → vector)', () => {
  it('blinks in a few frames are rejected, not averaged in', () => {
    const c = new ScanAttemptCollector(QUALITY_V1);
    for (let i = 0; i < 40; i++) {
      const pose = { yaw: Math.sin(i) * 3, pitch: Math.cos(i) * 2, roll: Math.sin(i * 0.7) * 4 };
      c.add(obs(pose, i % 8 === 0 ? { blendshapes: { ...NEUTRAL_BS, eyeBlinkRight: 0.9 } } : {}));
    }
    const r = c.finish();
    expect(r.ok).toBe(true);
    expect(r.validFrameCount).toBe(35);
    expect(c.rejects.BLINK).toBe(5);
    expect(r.flags).toContain('STABILITY_OK');
  });
  it('mostly two faces → MULTIPLE_FACES', () => {
    const c = new ScanAttemptCollector(QUALITY_V1);
    const p = project();
    for (let i = 0; i < 40; i++) c.add(obs({}, i < 30 ? { faces: [p.landmarks, p.landmarks] } : {}));
    expect(c.finish()).toMatchObject({ ok: false, errorCode: 'MULTIPLE_FACES' });
  });
});
