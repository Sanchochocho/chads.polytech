import { describe, expect, it } from 'vitest';
import { canthalTilt, computeMetrics, symmetryError } from '../src/geometry/metrics.js';
import { fitLine, reflect } from '../src/geometry/vec.js';
import { METRIC_IDS, type Point2 } from '../src/types.js';
import { LM } from '../src/geometry/landmarkMap.js';
import { project, CANONICAL } from './synthetic.js';

const metricsOf = (o: Parameters<typeof project>[0] = {}) => {
  const p = project(o);
  return computeMetrics({ landmarks: p.landmarks, frameWidth: p.width, frameHeight: p.height, rollDeg: o?.roll ?? 0, neutralExpression: true });
};

describe('geometry-v1.0 metrics', () => {
  it('reproduces the Math Model §9.2 worked example with synthetic pixel landmarks', () => {
    // Строим точки так, чтобы D совпадали с примером: W=300, H=420, D(2,152)=150, глаза 68/72, D(C_R,C_L)=140, θ 4°/6°, D(172,397)=230.
    const pts: Point2[] = Array.from({ length: 478 }, () => ({ x: 500, y: 400 }));
    const set = (i: number, x: number, y: number) => (pts[i] = { x, y });
    set(LM.FACE_RIGHT, 350, 400); set(LM.FACE_LEFT, 650, 400);
    set(LM.FOREHEAD_TOP, 500, 190); set(LM.CHIN, 500, 610); set(LM.SUBNASAL, 500, 460);
    const t4 = Math.tan((4 * Math.PI) / 180), t6 = Math.tan((6 * Math.PI) / 180);
    // Правый глаз (слева на кадре): outer слева, inner справа; центр = 430. Левый: центр = 570 → D(C_R,C_L)=140.
    set(LM.R_EYE_OUTER, 430 - 34, 350 - (34 * t4)); set(LM.R_EYE_INNER, 430 + 34, 350 + 34 * t4);
    set(LM.L_EYE_OUTER, 570 + 36, 350 - 36 * t6); set(LM.L_EYE_INNER, 570 - 36, 350 + 36 * t6);
    set(LM.JAW_RIGHT, 385, 550); set(LM.JAW_LEFT, 615, 550);
    const W = 1000, H = 800;
    const lms = pts.map((p) => ({ x: p.x / W, y: p.y / H, z: 0 }));
    const m = computeMetrics({ landmarks: lms, frameWidth: W, frameHeight: H, rollDeg: 0, neutralExpression: false });
    expect(m.G01).toBeCloseTo(0.7143, 4);
    expect(m.G02).toBeCloseTo(0.3571, 4);
    expect(m.G03).toBeCloseTo(0.2333, 2); // длины глаз по гипотенузе чуть больше 68/72 px
    expect(m.G04).toBeCloseTo(0.4667, 4);
    expect(m.G05).toBeCloseTo(5, 6);
    expect(m.G06).toBeCloseTo(2, 6);
    expect(m.G07).toBeCloseTo(0.7667, 4);
  });

  it('canthal tilt sign: outer corner higher → positive for both eyes', () => {
    expect(canthalTilt({ x: 0, y: 0 }, { x: 10, y: 1 })).toBeGreaterThan(0); // правый глаз: outer слева
    expect(canthalTilt({ x: 10, y: 0 }, { x: 0, y: 1 })).toBeGreaterThan(0); // левый глаз: outer справа
    expect(canthalTilt({ x: 0, y: 1 }, { x: 10, y: 0 })).toBeLessThan(0);
  });

  it('canonical face: symmetric → SYE≈0, CTB≈0', () => {
    const m = metricsOf();
    expect(m.G08).toBeLessThan(1e-6);
    expect(m.G06).toBeLessThan(1e-6);
    for (const id of METRIC_IDS) expect(Number.isFinite(m[id])).toBe(true);
  });

  it('scale invariance: same perspective, different image scale/position → identical ratios', () => {
    const a = metricsOf({ focalPx: 700 }), b = metricsOf({ focalPx: 1100, offsetPx: [120, -40] });
    for (const id of ['G01', 'G02', 'G03', 'G04', 'G07'] as const) expect(Math.abs(a[id] / b[id] - 1)).toBeLessThan(0.002);
  });

  it('KNOWN LIMITATION: perspective changes ratios with camera distance (documented, see README Q2)', () => {
    // 234/454 лежат ~5.5 см глубже уголков глаз, поэтому при приближении лицо «сужается» на изображении.
    const near = metricsOf({ distanceCm: 35 }), far = metricsOf({ distanceCm: 60 });
    const dG01 = Math.abs(near.G01 / far.G01 - 1);
    expect(dG01).toBeGreaterThan(0.05);
    expect(dG01).toBeLessThan(0.1);
  });

  it('aspect ratio: 640×480 and 1280×720 give comparable ratios', () => {
    const a = metricsOf({ width: 640, height: 480, focalPx: 600 });
    const b = metricsOf({ width: 1280, height: 720, focalPx: 900 });
    for (const id of ['G01', 'G02', 'G03', 'G04', 'G07'] as const) expect(Math.abs(a[id] / b[id] - 1)).toBeLessThan(0.005);
    expect(Math.abs(a.G05 - b.G05)).toBeLessThan(0.1);
  });

  it('roll correction: metrics at roll ±8° match roll 0°', () => {
    const base = metricsOf();
    for (const roll of [-8, -3, 5, 8]) {
      const m = metricsOf({ roll });
      for (const id of ['G01', 'G02', 'G03', 'G04', 'G07'] as const) expect(m[id]).toBeCloseTo(base[id], 4);
      expect(m.G05).toBeCloseTo(base.G05, 2);
      expect(m.G06).toBeLessThan(0.05);
    }
  });

  it('without roll correction tilt would be biased (guards the sign of correction)', () => {
    const p = project({ roll: 8 });
    const wrong = computeMetrics({ landmarks: p.landmarks, frameWidth: p.width, frameHeight: p.height, rollDeg: -8, neutralExpression: true });
    expect(wrong.G06).toBeGreaterThan(20);
  });

  it('SYE grows with asymmetry', () => {
    const asym = CANONICAL.map((v, i) => (i === LM.L_EYE_OUTER || i === LM.FACE_LEFT || i === LM.JAW_LEFT || i === LM.BROW_LEFT || i === 386 || i === 374 || i === 362 ? ([v[0] + 0.4, v[1] + 0.3, v[2]] as [number, number, number]) : v));
    const p = project({}, asym);
    const m = computeMetrics({ landmarks: p.landmarks, frameWidth: p.width, frameHeight: p.height, rollDeg: 0, neutralExpression: true });
    expect(m.G08).toBeGreaterThan(0.02);
  });

  it('G08 (geom-v1.1): an allowed head turn is not counted as asymmetry', () => {
    for (const yaw of [-10, 6, 10]) {
      const p = project({ yaw });
      const base = { landmarks: p.landmarks, frameWidth: p.width, frameHeight: p.height, rollDeg: 0, neutralExpression: true };
      const raw = computeMetrics(base).G08, fixed = computeMetrics({ ...base, yawDeg: yaw }).G08;
      expect(raw).toBeGreaterThan(0.05);
      expect(fixed).toBeLessThan(raw / 2);
    }
  });

  it('reflect across a fitted vertical axis', () => {
    const axis = fitLine([{ x: 5, y: 0 }, { x: 5, y: 3 }, { x: 5, y: 7 }, { x: 5, y: 10 }]);
    const r = reflect({ x: 2, y: 4 }, axis);
    expect(r.x).toBeCloseTo(8, 9); expect(r.y).toBeCloseTo(4, 9);
    expect(symmetryError).toBeTypeOf('function');
  });
});
