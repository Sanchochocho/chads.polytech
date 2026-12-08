/** Исход батла (Scoring Spec §7). Elo не участвует в определении победителя. */
export type BattleOutcome = 'A_WIN' | 'B_WIN' | 'DRAW';
export const DRAW_THRESHOLD = 2.0;

export function decideOutcome(scoreA: number, scoreB: number, threshold = DRAW_THRESHOLD): { outcome: BattleOutcome; sA: 0 | 0.5 | 1 } {
  if (!Number.isFinite(scoreA) || !Number.isFinite(scoreB)) throw new Error('Scores must be finite');
  const diff = scoreA - scoreB;
  if (Math.abs(diff) <= threshold) return { outcome: 'DRAW', sA: 0.5 };
  return diff > 0 ? { outcome: 'A_WIN', sA: 1 } : { outcome: 'B_WIN', sA: 0 };
}
