import { DEG } from './vec.js';

/**
 * Декомпозиция facial transformation matrix MediaPipe (4×4) в yaw/pitch/roll.
 *
 * Соглашения (geom-v1.0, покрыто тестами test/pose.test.ts):
 *  - Пространство камеры MediaPipe: x вправо (по изображению), y вверх, z к камере (камера смотрит в −z).
 *  - Матрица переводит canonical face model в пространство камеры: p_cam = R·p + t.
 *  - Матрица в `data` хранится column-major (элемент (r,c) = data[c*4 + r]); раскладка
 *    определяется автоматически по положению translation, см. readRotation().
 *  - R = Ry(yaw) · Rx(pitch) · Rz(roll) (порядок Y-X-Z), все углы в ГРАДУСАХ на выходе.
 *  - yaw > 0: лицо повёрнуто к правому краю изображения (поворот вокруг +y).
 *  - pitch > 0: лицо опущено вниз (поворот вокруг +x).
 *  - roll > 0: голова наклонена ПРОТИВ часовой стрелки на (невидеркальном) изображении.
 */
export interface Pose { yawDeg: number; pitchDeg: number; rollDeg: number }

export interface MatrixLike { rows?: number; columns?: number; data: ArrayLike<number> }

type M3 = [[number, number, number], [number, number, number], [number, number, number]];

/** Читает 3×3 вращение (с нормализацией столбцов на случай масштаба). */
export function readRotation(m: MatrixLike): M3 {
  const d = m.data;
  if (d.length !== 16) throw new Error('Expected 4x4 matrix');
  // Column-major: translation в d[12..14], нижняя строка d[3],d[7],d[11] = 0.
  // Row-major: translation в d[3],d[7],d[11]. Выбираем по тому, где нули нижней строки.
  const colMajor = Math.abs(d[3]) + Math.abs(d[7]) + Math.abs(d[11]) <= Math.abs(d[12]) + Math.abs(d[13]) + Math.abs(d[14]);
  const at = (r: number, c: number) => (colMajor ? d[c * 4 + r] : d[r * 4 + c]);
  const R: M3 = [
    [at(0, 0), at(0, 1), at(0, 2)],
    [at(1, 0), at(1, 1), at(1, 2)],
    [at(2, 0), at(2, 1), at(2, 2)],
  ];
  for (let c = 0; c < 3; c++) {
    const n = Math.hypot(R[0][c], R[1][c], R[2][c]) || 1;
    for (let r = 0; r < 3; r++) R[r][c] /= n;
  }
  return R;
}

export function decomposePose(m: MatrixLike): Pose {
  const R = readRotation(m);
  const sp = Math.max(-1, Math.min(1, -R[1][2]));
  const pitch = Math.asin(sp);
  const yaw = Math.atan2(R[0][2], R[2][2]);
  const roll = Math.atan2(R[1][0], R[1][1]);
  return { yawDeg: yaw * DEG, pitchDeg: pitch * DEG, rollDeg: roll * DEG };
}

/** Строит матрицу вращения Ry·Rx·Rz (для тестов и синтетических данных). Углы в градусах. */
export function composeRotation(yawDeg: number, pitchDeg: number, rollDeg: number): M3 {
  const a = yawDeg / DEG, b = pitchDeg / DEG, c = rollDeg / DEG;
  const Ry: M3 = [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
  const Rx: M3 = [[1, 0, 0], [0, Math.cos(b), -Math.sin(b)], [0, Math.sin(b), Math.cos(b)]];
  const Rz: M3 = [[Math.cos(c), -Math.sin(c), 0], [Math.sin(c), Math.cos(c), 0], [0, 0, 1]];
  return mul(mul(Ry, Rx), Rz);
}

function mul(A: M3, B: M3): M3 {
  const C: M3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) C[i][j] += A[i][k] * B[k][j];
  return C;
}

/** 4×4 column-major из R и t. */
export function toColumnMajor(R: M3, t: [number, number, number]): number[] {
  const d = new Array<number>(16).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) d[c * 4 + r] = R[r][c];
  d[12] = t[0]; d[13] = t[1]; d[14] = t[2]; d[15] = 1;
  return d;
}
