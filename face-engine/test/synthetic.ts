import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { composeRotation, toColumnMajor } from '../src/geometry/pose.js';
import type { NormalizedLandmark } from '../src/types.js';

/** Canonical face model MediaPipe (468 вершин, см), Apache-2.0. */
export const CANONICAL: [number, number, number][] = readFileSync(fileURLToPath(new URL('./fixtures/canonical_face_model.obj', import.meta.url)), 'utf8')
  .split('\n').filter((l) => l.startsWith('v ')).map((l) => l.trim().split(/\s+/).slice(1, 4).map(Number) as [number, number, number]);

export interface ProjectOpts { yaw?: number; pitch?: number; roll?: number; width?: number; height?: number; distanceCm?: number; focalPx?: number; scaleXY?: [number, number]; offsetPx?: [number, number] }

/**
 * Проецирует canonical model в невидеркальный кадр: камера MediaPipe (x вправо, y вверх, смотрит в −z).
 * z как у MediaPipe: относительная глубина в масштабе x, меньше = ближе к камере.
 * Возвращает нормализованные landmarks и facial transformation matrix (column-major), согласованные между собой.
 */
export function project(o: ProjectOpts = {}, vertices = CANONICAL) {
  const W = o.width ?? 1280, H = o.height ?? 720, dz = o.distanceCm ?? 45, f = o.focalPx ?? H * 1.2;
  const R = composeRotation(o.yaw ?? 0, o.pitch ?? 0, o.roll ?? 0);
  const t: [number, number, number] = [0, 0, -dz];
  const [sx, sy] = o.scaleXY ?? [1, 1];
  const [ox, oy] = o.offsetPx ?? [0, 0];
  const landmarks: NormalizedLandmark[] = vertices.map(([x, y, z]) => {
    const X = R[0][0] * x * sx + R[0][1] * y * sy + R[0][2] * z + t[0];
    const Y = R[1][0] * x * sx + R[1][1] * y * sy + R[1][2] * z + t[1];
    const Z = R[2][0] * x * sx + R[2][1] * y * sy + R[2][2] * z + t[2];
    const px = W / 2 + ox + (f * X) / -Z;
    const py = H / 2 + oy - (f * Y) / -Z;
    return { x: px / W, y: py / H, z: (-(Z + dz) * f) / dz / W };
  });
  return { landmarks, matrix: { rows: 4, columns: 4, data: toColumnMajor(R, t) }, width: W, height: H };
}

export const NEUTRAL_BS = { eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05, jawOpen: 0.02, mouthSmileLeft: 0.05, mouthSmileRight: 0.05 };
