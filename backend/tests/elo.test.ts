import { describe, expect, it } from 'vitest';
import { calculateElo, expectedScore, resolveOutcome } from '../src/modules/rating/elo.js';

describe('Elo rating', () => {
  it('starts with even expected score for equal ratings', () => {
    expect(expectedScore(1000, 1000)).toBe(0.5);
  });
  it('rewards a win and lowers the losing score', () => {
    const result = calculateElo(1000, 1000, 'A_WIN');
    expect(result.ratingA).toBe(1016);
    expect(result.ratingB).toBe(984);
    expect(result.deltaA + result.deltaB).toBe(0);
  });
  it('resolves differences of two or less as a draw', () => {
    expect(resolveOutcome(66, 64)).toBe('DRAW');
    expect(resolveOutcome(65, 62)).toBe('A_WIN');
    expect(resolveOutcome(40, 70)).toBe('B_WIN');
  });
});
