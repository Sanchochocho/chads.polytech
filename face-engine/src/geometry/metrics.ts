import type { Metrics, NormalizedLandmark, Point2 } from '../types.js';
import { LM, MIDLINE_ANCHORS, SYMMETRY_PAIRS } from './landmarkMap.js';
import { DEG, dist, fitLine, median, mid, reflect, rotateAround } from './vec.js';

export interface FrameGeometryInput {
  landmarks: readonly NormalizedLandmark[];
  frameWidth: number;
  frameHeight: number;
  /** Roll из transformation matrix (°, >0 = против часовой на изображении). */
  rollDeg: number;
  /** Yaw из transformation matrix (°). Нужен только для G08, см. compensateYaw(). По умолчанию 0. */
  yawDeg?: number;
  /** Нейтральная мимика — включать пару уголков рта 61/291 в SYE. */
  neutralExpression: boolean;
}

/** Пиксели: x_px = x·W, y_px = y·H (Face Geometry Spec §3). */
export function toPixels(lms: readonly NormalizedLandmark[], w: number, h: number): Point2[] {
  return lms.map((p) => ({ x: p.x * w, y: p.y * h }));
}

export function boundingBox(pts: readonly Point2[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY, center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 } };
}

/**
 * Roll correction: поворот всех точек вокруг центра bbox на −roll.
 * Roll > 0 = голова наклонена против часовой стрелки; в координатах изображения (y вниз)
 * компенсирующий поворот по часовой = положительный угол rotateAround().
 */
export function correctRoll(pts: readonly Point2[], rollDeg: number): Point2[] {
  const c = boundingBox(pts).center;
  const a = rollDeg / DEG;
  return pts.map((p) => rotateAround(p, c, a));
}

/** Угол наклона глаза: θ = atan2(y_inner − y_outer, |x_outer − x_inner|) в градусах; внешний угол выше → θ > 0. */
export function canthalTilt(outer: Point2, inner: Point2): number {
  return Math.atan2(inner.y - outer.y, Math.abs(outer.x - inner.x)) * DEG;
}

/** G01..G08 для одного кадра (Face Geometry Spec §5). */
export function computeMetrics(input: FrameGeometryInput): Metrics {
  const px = correctRoll(toPixels(input.landmarks, input.frameWidth, input.frameHeight), input.rollDeg);
  const P = (i: number) => px[i];
  const D = (i: number, j: number) => dist(px[i], px[j]);

  const wFace = D(LM.FACE_RIGHT, LM.FACE_LEFT);
  const hFace = D(LM.FOREHEAD_TOP, LM.CHIN);

  const G01 = wFace / hFace;
  const G02 = D(LM.SUBNASAL, LM.CHIN) / hFace;
  const G03 = (D(LM.R_EYE_OUTER, LM.R_EYE_INNER) + D(LM.L_EYE_OUTER, LM.L_EYE_INNER)) / (2 * wFace);
  const cR = mid(P(LM.R_EYE_OUTER), P(LM.R_EYE_INNER));
  const cL = mid(P(LM.L_EYE_OUTER), P(LM.L_EYE_INNER));
  const G04 = dist(cR, cL) / wFace;
  const thR = canthalTilt(P(LM.R_EYE_OUTER), P(LM.R_EYE_INNER));
  const thL = canthalTilt(P(LM.L_EYE_OUTER), P(LM.L_EYE_INNER));
  const G05 = (thR + thL) / 2;
  const G06 = Math.abs(thR - thL);
  const G07 = D(LM.JAW_RIGHT, LM.JAW_LEFT) / wFace;
  const G08 = symmetryError(compensateYaw(px, input.landmarks, input.frameWidth, input.yawDeg ?? 0), wFace, input.neutralExpression);

  return { G01, G02, G03, G04, G05, G06, G07, G08 };
}

/**
 * geom-v1.1: убирает из G08 поворот головы. Разрешённый Quality Gate поворот (до 12°) сдвигает нос относительно
 * щёк, и «асимметрия» росла примерно на 0.01 на каждый градус: при 10° в 7 раз больше, чем при взгляде прямо.
 * Точки доворачиваются на −yaw вокруг вертикальной оси; z здесь только относительная глубина в масштабе x.
 * Остальные метрики по-прежнему считаются без z.
 */
export function compensateYaw(px: readonly Point2[], lms: readonly NormalizedLandmark[], frameWidth: number, yawDeg: number): Point2[] {
  const cos = Math.cos(yawDeg / DEG), sin = Math.sin(yawDeg / DEG);
  return px.map((p, i) => ({ x: p.x * cos + lms[i].z * frameWidth * sin, y: p.y }));
}

/** SYE: медиана |P_left − reflect(P_right)| / W_face относительно LSQ-оси по 168,1,2,152. */
export function symmetryError(px: readonly Point2[], wFace: number, neutral: boolean): number {
  const axis = fitLine(MIDLINE_ANCHORS.map((i) => px[i]));
  const d = SYMMETRY_PAIRS.filter((p) => neutral || !p.neutralOnly).map((p) => dist(px[p.left], reflect(px[p.right], axis)) / wFace);
  return median(d);
}
