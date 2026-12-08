import type { Point2 } from '../types.js';

export const DEG = 180 / Math.PI;

export function dist(a: Point2, b: Point2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function mid(a: Point2, b: Point2): Point2 {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * Поворот точки вокруг центра в координатах изображения (y вниз).
 * Положительный угол визуально поворачивает ПО часовой стрелке.
 */
export function rotateAround(p: Point2, c: Point2, angleRad: number): Point2 {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

export interface Line { point: Point2; dir: Point2 } // dir — единичный вектор

/**
 * Least-squares линия по точкам (total least squares / главная компонента):
 * минимизирует сумму квадратов перпендикулярных расстояний; не зависит от ориентации осей.
 */
export function fitLine(points: readonly Point2[]): Line {
  const n = points.length;
  let mx = 0, my = 0;
  for (const p of points) { mx += p.x; my += p.y; }
  mx /= n; my /= n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of points) {
    const dx = p.x - mx, dy = p.y - my;
    sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
  }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy); // направление главной оси
  return { point: { x: mx, y: my }, dir: { x: Math.cos(theta), y: Math.sin(theta) } };
}

/** Отражение точки относительно линии. */
export function reflect(p: Point2, line: Line): Point2 {
  const { point: o, dir: d } = line;
  const vx = p.x - o.x, vy = p.y - o.y;
  const t = vx * d.x + vy * d.y;
  const px = o.x + t * d.x, py = o.y + t * d.y; // проекция
  return { x: 2 * px - p.x, y: 2 * py - p.y };
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function mad(values: readonly number[], med = median(values)): number {
  return median(values.map((v) => Math.abs(v - med)));
}
