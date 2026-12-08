import { describe, expect, it } from 'vitest';
import { composeRotation, decomposePose, toColumnMajor } from '../src/geometry/pose.js';
import { LM } from '../src/geometry/landmarkMap.js';
import { project } from './synthetic.js';

const mat = (y: number, p: number, r: number) => ({ data: toColumnMajor(composeRotation(y, p, r), [1, 2, -40]) });

describe('decomposePose', () => {
  it('round-trips known yaw/pitch/roll (degrees)', () => {
    for (const [y, p, r] of [[0, 0, 0], [11.9, -9.9, 7.9], [-12, 10, -8], [30, 20, 15], [-5, 3, 0]]) {
      const pose = decomposePose(mat(y, p, r));
      expect(pose.yawDeg).toBeCloseTo(y, 6);
      expect(pose.pitchDeg).toBeCloseTo(p, 6);
      expect(pose.rollDeg).toBeCloseTo(r, 6);
    }
  });

  it('accepts row-major layout too', () => {
    const cm = mat(7, -4, 3).data;
    const rm = new Array(16).fill(0).map((_, i) => cm[(i % 4) * 4 + Math.floor(i / 4)]);
    const pose = decomposePose({ data: rm });
    expect(pose.yawDeg).toBeCloseTo(7, 6);
    expect(pose.pitchDeg).toBeCloseTo(-4, 6);
    expect(pose.rollDeg).toBeCloseTo(3, 6);
  });

  it('removes uniform scale', () => {
    const d = mat(5, 5, 5).data.map((v, i) => (i < 12 && i % 4 !== 3 ? v * 2.5 : v));
    expect(decomposePose({ data: d }).rollDeg).toBeCloseTo(5, 6);
  });

  it('axis semantics on the image: +roll = counter-clockwise, +yaw = nose to image right, +pitch = nose down', () => {
    const base = project();
    const rolled = project({ roll: 8 });
    // Субъектный правый глаз (33) слева на невидеркальном кадре. При CCW-наклоне он опускается (y растёт).
    expect(rolled.landmarks[LM.R_EYE_OUTER].y).toBeGreaterThan(base.landmarks[LM.R_EYE_OUTER].y);
    expect(rolled.landmarks[LM.L_EYE_OUTER].y).toBeLessThan(base.landmarks[LM.L_EYE_OUTER].y);
    expect(project({ yaw: 10 }).landmarks[LM.NOSE_TIP].x).toBeGreaterThan(base.landmarks[LM.NOSE_TIP].x);
    expect(project({ pitch: 10 }).landmarks[LM.NOSE_TIP].y).toBeGreaterThan(base.landmarks[LM.NOSE_TIP].y);
  });
});
