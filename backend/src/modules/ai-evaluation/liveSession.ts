import type { EvaluationResult } from './provider.js';

/**
 * The WebRTC call remains peer-to-peer. During a 25s live round each browser
 * submits one small JPEG sample at five synchronized checkpoints. Samples are
 * only held in memory until the matching AI request finishes, then discarded.
 */
export const LIVE_DURATION_MS = 25_000;
export const LIVE_SAMPLE_INTERVAL_MS = 5_000;
export const LIVE_SAMPLE_COUNT = 5;
export const LIVE_FINISH_GRACE_MS = 20_000;
export const LIVE_MIN_SUCCESSFUL_UPDATES = 3;
const LIVE_SAMPLE_LATE_TOLERANCE_MS = 6_000;

export type LiveScoreUpdate = {
  sampleIndex: number;
  elapsedMs: number;
  evaluatedAt: string;
  scores: Array<{ userId: string; score: number; presentationNotes: string }>;
};

type LiveSession = {
  battleId: string;
  participantIds: [string, string];
  startedAt: number;
  endsAt: number;
  samples: Map<string, Map<number, Buffer>>;
  receivedIndexes: Map<string, Set<number>>;
  processing: Set<number>;
  completed: Set<number>;
  updates: LiveScoreUpdate[];
  scoreRevision: number;
  provider: string;
  model: string;
  promptVersion: string;
};

const sessions = new Map<string, LiveSession>();

export function startLiveSession(battleId: string, participantIds: [string, string], startedAt = Date.now()) {
  const existing = sessions.get(battleId);
  if (existing) return getLiveSessionSnapshot(battleId, participantIds[0], participantIds[1]);
  const session: LiveSession = {
    battleId,
    participantIds,
    startedAt,
    endsAt: startedAt + LIVE_DURATION_MS,
    samples: new Map(participantIds.map((id) => [id, new Map<number, Buffer>()])),
    receivedIndexes: new Map(participantIds.map((id) => [id, new Set<number>()])),
    processing: new Set(),
    completed: new Set(),
    updates: [],
    scoreRevision: 0,
    provider: 'openai',
    model: 'unknown',
    promptVersion: 'mogg-live-presentation-v1',
  };
  sessions.set(battleId, session);
  return getLiveSessionSnapshot(battleId, participantIds[0], participantIds[1]);
}

export function hasLiveSession(battleId: string) {
  return sessions.has(battleId);
}

export function isLiveSessionActive(battleId: string) {
  return sessions.has(battleId);
}

export function submitLiveSample(battleId: string, userId: string, sampleIndex: number, image: Buffer) {
  const session = sessions.get(battleId);
  if (!session) throw new Error('LIVE_SESSION_NOT_FOUND');
  if (!session.participantIds.includes(userId)) throw new Error('LIVE_PARTICIPANT_FORBIDDEN');
  if (!Number.isInteger(sampleIndex) || sampleIndex < 0 || sampleIndex >= LIVE_SAMPLE_COUNT) throw new Error('LIVE_SAMPLE_INDEX_INVALID');
  if (Date.now() > session.endsAt + LIVE_FINISH_GRACE_MS) throw new Error('LIVE_SESSION_EXPIRED');
  const sampleDeadline = session.startedAt + sampleIndex * LIVE_SAMPLE_INTERVAL_MS + 900 + LIVE_SAMPLE_LATE_TOLERANCE_MS;
  if (Date.now() > sampleDeadline) throw new Error('LIVE_SAMPLE_TOO_LATE');
  const received = session.receivedIndexes.get(userId)!;
  const otherId = session.participantIds.find((id) => id !== userId)!;
  if (received.has(sampleIndex)) {
    return {
      duplicate: true,
      paired: session.receivedIndexes.get(otherId)?.has(sampleIndex) ?? false,
    };
  }
  received.add(sampleIndex);
  session.samples.get(userId)!.set(sampleIndex, image);
  return {
    duplicate: false,
    paired: session.receivedIndexes.get(session.participantIds[0])!.has(sampleIndex)
      && session.receivedIndexes.get(session.participantIds[1])!.has(sampleIndex),
  };
}

export function claimLiveInterval(battleId: string, sampleIndex: number) {
  const session = sessions.get(battleId);
  if (!session || session.completed.has(sampleIndex) || session.processing.has(sampleIndex)) return null;
  const [aId, bId] = session.participantIds;
  const a = session.samples.get(aId)?.get(sampleIndex);
  const b = session.samples.get(bId)?.get(sampleIndex);
  if (!a || !b) return null;
  session.processing.add(sampleIndex);
  return { userA: aId, userB: bId, imageA: a, imageB: b, startedAt: session.startedAt };
}

export function saveLiveIntervalResult(battleId: string, sampleIndex: number, result: EvaluationResult) {
  const session = sessions.get(battleId);
  if (!session) return null;
  session.processing.delete(sampleIndex);
  session.completed.add(sampleIndex);
  // Release the actual image buffers immediately after the provider has returned.
  for (const participantId of session.participantIds) session.samples.get(participantId)?.delete(sampleIndex);
  session.provider = result.provider;
  session.model = result.model;
  session.promptVersion = result.promptVersion;
  session.scoreRevision += 1;
  const update: LiveScoreUpdate = {
    sampleIndex,
    elapsedMs: Math.min(LIVE_DURATION_MS, Math.max(0, Date.now() - session.startedAt)),
    evaluatedAt: new Date().toISOString(),
    scores: result.results.map((entry) => ({ userId: entry.userId, score: entry.score, presentationNotes: entry.presentationNotes })),
  };
  session.updates.push(update);
  session.updates.sort((a, b) => a.sampleIndex - b.sampleIndex);
  return update;
}

export function failLiveInterval(battleId: string, sampleIndex: number) {
  const session = sessions.get(battleId);
  if (!session) return;
  session.processing.delete(sampleIndex);
  session.completed.add(sampleIndex);
  for (const participantId of session.participantIds) session.samples.get(participantId)?.delete(sampleIndex);
}

export function getLiveSessionSnapshot(battleId: string, viewerId: string, opponentId: string) {
  const session = sessions.get(battleId);
  if (!session) return null;
  const running = getLiveRunningResult(battleId);
  return {
    started_at: new Date(session.startedAt).toISOString(),
    ends_at: new Date(session.endsAt).toISOString(),
    duration_ms: LIVE_DURATION_MS,
    interval_ms: LIVE_SAMPLE_INTERVAL_MS,
    sample_count: LIVE_SAMPLE_COUNT,
    my_samples_received: session.receivedIndexes.get(viewerId)?.size ?? 0,
    opponent_samples_received: session.receivedIndexes.get(opponentId)?.size ?? 0,
    completed_updates: session.updates.length,
    processing_updates: session.processing.size,
    failed_updates: session.completed.size - session.updates.length,
    score_revision: session.scoreRevision,
    latest_scores: running?.results.map((entry) => ({ user_id: entry.userId, score: entry.score, notes: entry.presentationNotes })) ?? [],
    last_sample_index: session.updates.at(-1)?.sampleIndex ?? null,
    provider: session.provider,
    model: session.model,
  };
}

export function getLiveProgress(battleId: string) {
  const session = sessions.get(battleId);
  if (!session) return null;
  return {
    sample_count: LIVE_SAMPLE_COUNT,
    participant_samples: Object.fromEntries(session.participantIds.map((id) => [id, session.receivedIndexes.get(id)?.size ?? 0])),
    completed_updates: session.updates.length,
    processing_updates: session.processing.size,
    failed_updates: session.completed.size - session.updates.length,
  };
}

export function getLiveRunningResult(battleId: string): EvaluationResult | null {
  const session = sessions.get(battleId);
  if (!session || session.updates.length === 0) return null;
  const resultByUser = new Map<string, { total: number; count: number; latestNotes: string }>();
  for (const update of session.updates) {
    for (const entry of update.scores) {
      const current = resultByUser.get(entry.userId) ?? { total: 0, count: 0, latestNotes: entry.presentationNotes };
      current.total += entry.score;
      current.count += 1;
      current.latestNotes = entry.presentationNotes;
      resultByUser.set(entry.userId, current);
    }
  }
  const results = session.participantIds.map((userId) => {
    const aggregate = resultByUser.get(userId);
    if (!aggregate || aggregate.count === 0) return null;
    return {
      userId,
      score: Math.round(aggregate.total / aggregate.count),
      presentationNotes: `${aggregate.latestNotes} (среднее по ${aggregate.count} контрольным точкам)`.slice(0, 240),
    };
  });
  if (results.some((entry) => !entry)) return null;
  return {
    provider: session.provider,
    model: session.model,
    promptVersion: session.promptVersion,
    results: results as NonNullable<(typeof results)[number]>[],
  };
}

export function aggregateLiveResults(battleId: string): EvaluationResult | null {
  const session = sessions.get(battleId);
  if (!session || session.updates.length < LIVE_MIN_SUCCESSFUL_UPDATES) return null;
  return getLiveRunningResult(battleId);
}

export function clearLiveSession(battleId: string) {
  const session = sessions.get(battleId);
  if (!session) return;
  for (const participantSamples of session.samples.values()) participantSamples.clear();
  session.samples.clear();
  session.receivedIndexes.clear();
  session.processing.clear();
  session.completed.clear();
  session.updates.length = 0;
  session.scoreRevision = 0;
  sessions.delete(battleId);
}
