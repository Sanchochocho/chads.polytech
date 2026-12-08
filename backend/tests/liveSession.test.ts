import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aggregateLiveResults,
  claimLiveInterval,
  clearLiveSession,
  failLiveInterval,
  getLiveProgress,
  getLiveRunningResult,
  saveLiveIntervalResult,
  startLiveSession,
  submitLiveSample,
} from '../src/modules/ai-evaluation/liveSession.js';
import type { EvaluationResult } from '../src/modules/ai-evaluation/provider.js';

const battleId = '7b18d081-887d-4596-ba68-196b80956154';
const playerA = 'player-a';
const playerB = 'player-b';
const startTime = new Date('2026-11-01T10:00:00.000Z').getTime();

function result(scoreA: number, scoreB: number): EvaluationResult {
  return {
    provider: 'openai',
    model: 'gpt-4.1-mini',
    promptVersion: 'mogg-live-presentation-v1',
    results: [
      { userId: playerA, score: scoreA, presentationNotes: 'Neutral note A' },
      { userId: playerB, score: scoreB, presentationNotes: 'Neutral note B' },
    ],
  };
}

function submitPair(index: number) {
  const imageA = Buffer.from(`image-a-${index}`);
  const imageB = Buffer.from(`image-b-${index}`);
  expect(submitLiveSample(battleId, playerA, index, imageA).paired).toBe(false);
  expect(submitLiveSample(battleId, playerB, index, imageB).paired).toBe(true);
  const claimed = claimLiveInterval(battleId, index);
  expect(claimed?.userA).toBe(playerA);
  expect(claimed?.userB).toBe(playerB);
  return claimed;
}

describe('liveSession', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(startTime);
    clearLiveSession(battleId);
    startLiveSession(battleId, [playerA, playerB], startTime);
  });

  afterEach(() => {
    clearLiveSession(battleId);
    vi.useRealTimers();
  });

  it('pairs one sample from each participant and prevents duplicate processing', () => {
    submitPair(0);
    expect(claimLiveInterval(battleId, 0)).toBeNull();
    const duplicate = submitLiveSample(battleId, playerA, 0, Buffer.from('duplicate'));
    expect(duplicate.duplicate).toBe(true);
    expect(duplicate.paired).toBe(true);
  });

  it('publishes rolling scores and requires at least three successful checkpoints', () => {
    for (let index = 0; index < 3; index += 1) {
      vi.setSystemTime(startTime + index * 5_000 + 900);
      submitPair(index);
      saveLiveIntervalResult(battleId, index, result(70 + index, 60 + index));
    }

    const running = getLiveRunningResult(battleId);
    expect(running?.results.find((entry) => entry.userId === playerA)?.score).toBe(71);
    expect(running?.results.find((entry) => entry.userId === playerB)?.score).toBe(61);
    expect(aggregateLiveResults(battleId)?.results).toHaveLength(2);
    expect(getLiveProgress(battleId)?.completed_updates).toBe(3);
  });

  it('does not finalize when fewer than three checkpoints succeeded', () => {
    vi.setSystemTime(startTime + 900);
    submitPair(0);
    saveLiveIntervalResult(battleId, 0, result(72, 64));

    vi.setSystemTime(startTime + 5_900);
    submitPair(1);
    failLiveInterval(battleId, 1);

    expect(aggregateLiveResults(battleId)).toBeNull();
    expect(getLiveProgress(battleId)?.failed_updates).toBe(1);
  });

  it('rejects samples outside their checkpoint window', () => {
    vi.setSystemTime(startTime + 8_000);
    expect(() => submitLiveSample(battleId, playerA, 0, Buffer.from('late'))).toThrow('LIVE_SAMPLE_TOO_LATE');
  });
});
