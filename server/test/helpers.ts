import { randomUUID } from 'node:crypto';
import { createPool, type Db } from '../src/db/pool.js';
import { migrate } from '../src/db/migrate.js';
import { BattleService, type Notifier } from '../src/modules/battles/service.js';
import { createScoringEngine } from '../src/modules/scoring/engine.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { GEOMETRY_VERSION, QUALITY_VERSION } from '@mogg/face-engine';
import { DEV_MOCK_SCANNER_HASH, type FeatureVector, type Metrics } from '@mogg/shared';

export const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://mogg:mogg@localhost:5432/mogg_test';

export async function freshDb(): Promise<Db> {
  const db = createPool(TEST_DB);
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(db);
  return db;
}

export class Clock {
  t = Date.parse('2026-12-08T10:00:00Z');
  now = () => this.t;
  advance(ms: number) { this.t += ms; }
}

export function makeService(db: Db, clock: Clock, opts: { elo?: boolean } = {}) {
  const events: { type: string; status: string }[] = [];
  const notifier: Notifier = {
    battleUpdated: (d) => events.push({ type: 'update', status: d.status }),
    inviteCreated: (d) => events.push({ type: 'invite', status: d.status }),
  };
  const svc = new BattleService(db, createScoringEngine(), notifier, {
    devApplyEloWithMockScoring: opts.elo ?? true,
    acceptedModelHashes: [DEV_MOCK_SCANNER_HASH],
    now: clock.now,
  });
  return { svc, events };
}

let pwHash: string | null = null;
export async function makeUser(db: Db, name: string) {
  pwHash ??= await hashPassword('password123');
  const r = await db.query<{ id: string }>(
    'INSERT INTO users (email, username, password_hash) VALUES ($1,$2,$3) RETURNING id',
    [`${name.toLowerCase()}@test.local`, name, pwHash],
  );
  return r.rows[0].id;
}

export const GOOD: Metrics = { G01: 0.9, G02: 0.35, G03: 0.22, G04: 0.45, G05: 4, G06: 1, G07: 0.8, G08: 0.03 };
export const WEAK: Metrics = { G01: 0.7, G02: 0.28, G03: 0.17, G04: 0.33, G05: -5, G06: 6, G07: 0.65, G08: 0.08 };

export function vector(battleId: string, nonce: string, metrics: Metrics, now: number, over: Partial<FeatureVector> = {}): FeatureVector {
  return {
    battleId,
    challengeNonce: nonce,
    capturedAt: new Date(now).toISOString(),
    geometryVersion: GEOMETRY_VERSION,
    modelHash: DEV_MOCK_SCANNER_HASH,
    qualityVersion: QUALITY_VERSION,
    validFrameCount: 32,
    metrics,
    qualityFlags: ['SINGLE_FACE', 'POSE_OK', 'MIN_FRAMES_OK', 'STABILITY_OK'],
    clientIntegrity: 'UNVERIFIED_CLIENT',
    ...over,
  };
}

/** Доводит батл до фазы ACTIVE (оба подключены по WebRTC). */
export async function toActive(svc: BattleService, a: string, b: string) {
  const battle = await svc.createInvite(a, b);
  await svc.accept(b, battle.id);
  await svc.join(a, battle.id);
  await svc.join(b, battle.id);
  await svc.cameraReady(a, battle.id);
  await svc.cameraReady(b, battle.id);
  await svc.peerState(a, battle.id, 'connected');
  const dto = await svc.peerState(b, battle.id, 'connected');
  return dto;
}

export const uid = () => randomUUID();
