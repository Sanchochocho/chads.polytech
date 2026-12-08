export type MatchOutcome = 'A_WIN' | 'B_WIN' | 'DRAW';
export function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
}
export function calculateElo(ratingA: number, ratingB: number, outcome: MatchOutcome, k = 32) {
  const scoreA = outcome === 'A_WIN' ? 1 : outcome === 'B_WIN' ? 0 : 0.5;
  const scoreB = 1 - scoreA;
  const nextA = Math.round(ratingA + k * (scoreA - expectedScore(ratingA, ratingB)));
  const nextB = Math.round(ratingB + k * (scoreB - expectedScore(ratingB, ratingA)));
  return { ratingA: nextA, ratingB: nextB, deltaA: nextA - ratingA, deltaB: nextB - ratingB };
}
export function resolveOutcome(scoreA: number, scoreB: number): MatchOutcome {
  if (Math.abs(scoreA - scoreB) <= 2) return 'DRAW';
  return scoreA > scoreB ? 'A_WIN' : 'B_WIN';
}
