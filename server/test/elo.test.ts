import { describe, it, expect } from 'vitest';
import { computeElo, kFactor, decideOutcome } from '../src/modules/rating/elo.js';
import { createScoringEngine } from '../src/modules/scoring/engine.js';
import { GOOD, WEAK } from './helpers.js';

// Подробные unit-тесты Elo/Score — в пакете face-engine; здесь — контракт, на который опирается сервер.
describe('Elo + Score, используемые сервером', () => {
  it('Math Model §9.4: 1000 vs 1000, K=32, A проиграл → −16/+16', () => {
    const r = computeElo({ ratingA: 1000, ratingB: 1000, ratedBattlesA: 0, ratedBattlesB: 0, outcome: 'B_WIN' });
    expect([r.k, r.deltaA, r.deltaB]).toEqual([32, -16, 16]);
  });
  it('парный K и порог ничьей 2.0', () => {
    expect(kFactor(19, 40)).toBe(32);
    expect(kFactor(20, 20)).toBe(24);
    expect(decideOutcome(70, 72).outcome).toBe('DRAW');
    expect(decideOutcome(70, 73).outcome).toBe('B_WIN');
  });
  it('рабочие шкалы: детерминирован и различает тестовые векторы', () => {
    const e = createScoringEngine();
    expect(e.mode).toBe('preliminary');
    expect(e.score(GOOD)).toEqual(e.score({ ...GOOD }));
    console.log('scores', e.score(GOOD).score, e.score(WEAK).score);
    expect(e.score(GOOD).score - e.score(WEAK).score).toBeGreaterThan(2);
  });
});
