import { METRIC_IDS, type MetricId, type Metrics } from '../types.js';
import { canonicalJson, evalCurve, type ScoringArtifact } from './artifact.js';

export interface ScoreComponents { P: number; E: number; C: number; J: number; S: number; utilities: Record<MetricId, number>; raw: number }
export interface ScoreOutput { score: number; components: ScoreComponents }

export class InvalidScoreInputError extends Error {
  readonly code = 'INVALID_SCORE_INPUT';
  constructor(readonly details: string) { super(`INVALID_SCORE_INPUT: ${details}`); }
}

/** Интерфейс, согласованный с потоком прототипа батла. */
export interface ScoringEngine {
  readonly version: string;
  readonly mode: 'mock' | 'calibrated';
  score(metrics: Metrics): ScoreOutput;
}

/** Округление половин от нуля (детерминированно; Math.round(-16.5) = -16 в JS, нам нужно -17). */
export function roundHalfAwayFromZero(x: number): number {
  const r = Math.round(Math.abs(x) * 1e9) / 1e9; // гасим ошибки плавающей точки вида 72.49999999
  return Math.sign(x) * Math.round(r);
}

export class ArtifactScoringEngine implements ScoringEngine {
  readonly version: string;
  readonly mode: 'mock' | 'calibrated';

  constructor(private readonly a: ScoringArtifact) {
    const w = a.weights;
    const sum = w.proportion + w.eyes + w.canthal + w.jaw + w.symmetry;
    if (Math.abs(sum - 1) > 1e-9) throw new Error('Scoring weights must sum to 1');
    for (const id of METRIC_IDS) {
      const k = a.utilityCurves[id]?.knots;
      if (!k || k.length < 2 || k.length > 4) throw new Error(`Curve ${id}: 2..4 knots required`);
      for (let i = 0; i < k.length; i++) {
        if (!(k[i][1] >= 0 && k[i][1] <= 100)) throw new Error(`Curve ${id}: utility out of 0..100`);
        if (i > 0 && !(k[i][0] > k[i - 1][0])) throw new Error(`Curve ${id}: knots must be strictly increasing`);
      }
    }
    this.version = a.scoringVersion;
    this.mode = a.mode;
  }

  get artifact(): ScoringArtifact { return this.a; }

  /** SHA-256 канонического JSON артефакта (для artifactHash). Работает в Node ≥18 и браузере. */
  async hash(): Promise<string> {
    const bytes = new TextEncoder().encode(canonicalJson(this.a));
    const h = await crypto.subtle.digest('SHA-256', bytes);
    return 'sha256:' + Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  /** Проверка входа: все G01..G08, конечные, в допустимых диапазонах. Без молчаливого clamp. */
  validate(metrics: Metrics): void {
    for (const id of METRIC_IDS) {
      const v = (metrics as Record<string, unknown>)[id];
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new InvalidScoreInputError(`${id} missing or not finite`);
      const [lo, hi] = this.a.inputRanges[id];
      if (v < lo || v > hi) throw new InvalidScoreInputError(`${id}=${v} outside [${lo}, ${hi}]`);
    }
  }

  score(metrics: Metrics): ScoreOutput {
    this.validate(metrics);
    const U = {} as Record<MetricId, number>;
    for (const id of METRIC_IDS) U[id] = evalCurve(this.a.utilityCurves[id], metrics[id]);
    const cw = this.a.componentWeights;
    const P = cw.P[0] * U.G01 + cw.P[1] * U.G02;
    const E = cw.E[0] * U.G03 + cw.E[1] * U.G04;
    const C = cw.C[0] * U.G05 + cw.C[1] * U.G06;
    const J = U.G07;
    const S = U.G08;
    const w = this.a.weights;
    const raw = w.proportion * P + w.eyes * E + w.canthal * C + w.jaw * J + w.symmetry * S;
    if (!Number.isFinite(raw) || raw < -1e-9 || raw > 100 + 1e-9) throw new InvalidScoreInputError(`raw score ${raw} outside 0..100`);
    const score = roundHalfAwayFromZero(Math.min(100, Math.max(0, raw)));
    return { score, components: { P, E, C, J, S, utilities: U, raw } };
  }
}
