import { describe, expect, it } from 'vitest';
import { ArtifactScoringEngine, roundHalfAwayFromZero } from '../src/scoring/engine.js';
import { MOCK_SCORING_ARTIFACT } from '../src/scoring/mockArtifact.js';
import { decideOutcome } from '../src/scoring/outcome.js';
import { validateFeatureVector } from '../src/scoring/validateVector.js';
import { computeElo, isRatingEligible, kFactor } from '../src/rating/elo.js';
import { PRELIMINARY_SCORING_ARTIFACT } from '../src/scoring/preliminaryArtifact.js';
import type { ScoringArtifact } from '../src/scoring/artifact.js';
import { FACE_MODEL_SHA256, GEOMETRY_VERSION, QUALITY_VERSION } from '../src/versions.js';

const engine = new ArtifactScoringEngine(MOCK_SCORING_ARTIFACT);
const metrics = { G01: 0.74, G02: 0.41, G03: 0.19, G04: 0.47, G05: 1, G06: 0.4, G07: 0.81, G08: 0.012 };

describe('Face Score score-v1.0 structure', () => {
  it('reproduces Math Model §9.3 arithmetic (U values 70/64/72/68/60/80/75/85 → 72.8 → 73)', () => {
    // Артефакт с постоянными кривыми, дающими ровно демонстрационные U.
    const flat = (u: number) => ({ knots: [[0, u], [1, u]] as [number, number][] });
    const demo: ScoringArtifact = { ...MOCK_SCORING_ARTIFACT, utilityCurves: { G01: flat(70), G02: flat(64), G03: flat(72), G04: flat(68), G05: flat(60), G06: flat(80), G07: flat(75), G08: flat(85) } };
    const r = new ArtifactScoringEngine(demo).score(metrics);
    expect(r.components.P).toBeCloseTo(67); expect(r.components.E).toBeCloseTo(70); expect(r.components.C).toBeCloseTo(66);
    expect(r.components.raw).toBeCloseTo(72.8, 9);
    expect(r.score).toBe(73);
  });
  it('is deterministic and within 0..100', () => {
    const a = engine.score(metrics), b = engine.score({ ...metrics });
    expect(a).toEqual(b);
    expect(a.score).toBeGreaterThanOrEqual(0); expect(a.score).toBeLessThanOrEqual(100);
    expect(engine.mode).toBe('mock');
  });
  it('rejects NaN / missing / out-of-range input without clamping', () => {
    expect(() => engine.score({ ...metrics, G01: NaN })).toThrow(/INVALID_SCORE_INPUT/);
    expect(() => engine.score({ ...metrics, G08: 0.9 })).toThrow(/INVALID_SCORE_INPUT/);
    const { G03: _drop, ...rest } = metrics;
    expect(() => engine.score(rest as typeof metrics)).toThrow(/INVALID_SCORE_INPUT/);
  });
  it('artifact hash is stable', async () => {
    expect(await engine.hash()).toBe(await new ArtifactScoringEngine({ ...MOCK_SCORING_ARTIFACT }).hash());
  });
  it('rounding is half away from zero and robust to float noise', () => {
    expect(roundHalfAwayFromZero(72.5)).toBe(73);
    expect(roundHalfAwayFromZero(-16.5)).toBe(-17);
    expect(roundHalfAwayFromZero(72.49999999999999)).toBe(73);
  });
});

describe('score-v1.1-preliminary', () => {
  const e = new ArtifactScoringEngine(PRELIMINARY_SCORING_ARTIFACT);
  const n = PRELIMINARY_SCORING_ARTIFACT.normalization!;
  const typical = Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v.median])) as typeof metrics;
  const u = (over: Partial<typeof metrics>) => e.score({ ...typical, ...over }).components;
  it('typical face scores well, with room above it', () => {
    expect(e.score(typical).score).toBeGreaterThan(75);
    expect(e.score(typical).score).toBeLessThan(95);
  });
  it('directions: averageness, larger eyes, positive tilt, symmetry', () => {
    for (const id of ['G01', 'G02', 'G04', 'G07'] as const) for (const s of [-2, 2])
      expect(u({ [id]: typical[id] + s * n[id].iqr }).utilities[id]).toBeLessThan(u({}).utilities[id] - 20);
    expect(u({ G03: 0.225 }).E).toBeGreaterThan(u({}).E);
    expect(u({ G05: 6 }).C).toBeGreaterThan(u({ G05: 0 }).C);
    expect(u({ G08: 0.01 }).S).toBeGreaterThan(u({ G08: 0.03 }).S);
  });
});

describe('outcome (draw threshold 2.0)', () => {
  it.each([[73, 78, 'B_WIN'], [73, 74, 'DRAW'], [75, 73, 'DRAW'], [76, 73, 'A_WIN'], [50, 50, 'DRAW']] as const)('%i vs %i → %s', (a, b, o) => {
    expect(decideOutcome(a, b).outcome).toBe(o);
  });
});

describe('Elo elo-v1.0', () => {
  it('Math Model §9.4: 1000 vs 1000, K=32, A loses → 984 / 1016', () => {
    const r = computeElo({ ratingA: 1000, ratingB: 1000, ratedBattlesA: 0, ratedBattlesB: 0, outcome: 'B_WIN' });
    expect(r).toMatchObject({ k: 32, deltaA: -16, deltaB: 16, newRatingA: 984, newRatingB: 1016 });
  });
  it('zero-sum for many cases, draw between equals changes nothing', () => {
    for (const [ra, rb] of [[1000, 1200], [1350, 990], [1500, 1500]]) for (const outcome of ['A_WIN', 'B_WIN', 'DRAW'] as const) {
      const r = computeElo({ ratingA: ra, ratingB: rb, ratedBattlesA: 25, ratedBattlesB: 3, outcome });
      expect(r.deltaA + r.deltaB).toBe(0);
    }
    expect(computeElo({ ratingA: 1000, ratingB: 1000, ratedBattlesA: 0, ratedBattlesB: 0, outcome: 'DRAW' }).deltaA).toBe(0);
  });
  it('pairwise K: 32 while either player has < 20 rated battles, then 24', () => {
    expect(kFactor(19, 100)).toBe(32); expect(kFactor(20, 20)).toBe(24);
  });
  it('uncalibrated scoring never changes Elo; rematch limit 3 per 24h', () => {
    expect(isRatingEligible('mock', 0)).toBe(false);
    expect(isRatingEligible('preliminary', 0)).toBe(false);
    expect(isRatingEligible('calibrated', 2)).toBe(true);
    expect(isRatingEligible('calibrated', 3)).toBe(false);
  });
});

describe('server-side Feature Vector validation', () => {
  const now = new Date('2026-12-08T10:00:00Z');
  const policy = { supportedGeometryVersions: [GEOMETRY_VERSION], supportedQualityVersions: [QUALITY_VERSION], supportedModelHashes: [FACE_MODEL_SHA256], now };
  const good = {
    battleId: '7b0f1f1e-2a4c-4d8e-9f00-0a1b2c3d4e5f', challengeNonce: 'c2a9c4a0-1b2c-4d3e-8f4a-5b6c7d8e9f00', capturedAt: '2026-12-08T09:59:30Z',
    geometryVersion: GEOMETRY_VERSION, modelHash: FACE_MODEL_SHA256, qualityVersion: QUALITY_VERSION, validFrameCount: 33,
    metrics, qualityFlags: ['SINGLE_FACE', 'STABILITY_OK'], clientIntegrity: 'UNVERIFIED_CLIENT',
  };
  it('accepts a valid vector', () => expect(validateFeatureVector(good, engine, policy).ok).toBe(true));
  it.each([
    [{ score: 99 }, 'INVALID_SCHEMA'],
    [{ eloDelta: 10 }, 'INVALID_SCHEMA'],
    [{ validFrameCount: 20 }, 'INVALID_SCHEMA'],
    [{ geometryVersion: 'geom-v0.9' }, 'VERSION_MISMATCH'],
    [{ modelHash: 'sha256:deadbeef' }, 'VERSION_MISMATCH'],
    [{ capturedAt: '2026-12-08T09:50:00Z' }, 'TIMESTAMP_OUT_OF_WINDOW'],
    [{ metrics: { ...metrics, G04: Infinity } }, 'INVALID_SCORE_INPUT'],
    [{ metrics: { ...metrics, G99: 1 } }, 'INVALID_SCHEMA'],
    [{ clientIntegrity: 'VERIFIED' }, 'INVALID_SCHEMA'],
    [{ qualityFlags: ['RAW_FRAMES'] }, 'INVALID_SCHEMA'],
  ])('rejects %o → %s', (patch, code) => {
    expect(validateFeatureVector({ ...good, ...patch }, engine, policy)).toMatchObject({ ok: false, code });
  });
});
