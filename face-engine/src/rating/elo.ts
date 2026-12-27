import { roundHalfAwayFromZero } from '../scoring/engine.js';
import type { ScoringMode } from '../scoring/artifact.js';
import type { BattleOutcome } from '../scoring/outcome.js';

/** Rating Rules elo-v1.0 (Scoring Spec §8, Math Model §5.2–5.3). */
export const ELO_V1 = Object.freeze({
  initialRating: 1000,
  kProvisional: 32,
  kEstablished: 24,
  provisionalBattles: 20,
  maxRatedRematchesPer24h: 3,
});

/**
 * Парное правило K (Math Model §5.3): K=32, пока хотя бы один участник имеет < 20 рейтинговых батлов; иначе 24.
 * Единый K на матч сохраняет нулевую сумму ΔA + ΔB = 0.
 */
export function kFactor(ratedBattlesA: number, ratedBattlesB: number, rules = ELO_V1): number {
  return Math.min(ratedBattlesA, ratedBattlesB) < rules.provisionalBattles ? rules.kProvisional : rules.kEstablished;
}

export function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

export interface EloInput {
  ratingA: number; ratingB: number;
  ratedBattlesA: number; ratedBattlesB: number;
  outcome: BattleOutcome;
}

export interface EloResult { k: number; expectedA: number; sA: number; deltaA: number; deltaB: number; newRatingA: number; newRatingB: number }

/** ΔA = round(K·(S_A − E_A)) (округление один раз, половины от нуля); ΔB = −ΔA. */
export function computeElo(i: EloInput, rules = ELO_V1): EloResult {
  const sA = i.outcome === 'A_WIN' ? 1 : i.outcome === 'B_WIN' ? 0 : 0.5;
  const k = kFactor(i.ratedBattlesA, i.ratedBattlesB, rules);
  const expectedA = expectedScore(i.ratingA, i.ratingB);
  const deltaA = roundHalfAwayFromZero(k * (sA - expectedA)) + 0; // +0 убирает -0
  const deltaB = -deltaA + 0;
  return { k, expectedA, sA, deltaA, deltaB, newRatingA: i.ratingA + deltaA, newRatingB: i.ratingB + deltaB };
}

/**
 * Можно ли менять Elo: только mode='calibrated' (mock и preliminary → без Elo, Math Model §10.2)
 * и не более 3 rated-матчей пары за скользящие 24 часа.
 */
export function isRatingEligible(scoringMode: ScoringMode, ratedMatchesOfPairLast24h: number, rules = ELO_V1): boolean {
  return scoringMode === 'calibrated' && ratedMatchesOfPairLast24h < rules.maxRatedRematchesPer24h;
}
