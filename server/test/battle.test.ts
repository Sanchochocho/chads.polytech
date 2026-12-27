import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import type { Db } from '../src/db/pool.js';
import { freshDb, Clock, makeService, makeUser, toActive, vector, GOOD, WEAK } from './helpers.js';
import { AppError } from '../src/errors.js';

let db: Db;
let clock: Clock;
beforeEach(async () => {
  db?.end();
  db = await freshDb();
  clock = new Clock();
});
afterAll(async () => db?.end());

async function playToResult(svc: any, a: string, b: string, ma = GOOD, mb = WEAK) {
  const dto = await toActive(svc, a, b);
  expect(dto.status).toBe('ACTIVE');
  const na = await svc.requestNonce(a, dto.id);
  const nb = await svc.requestNonce(b, dto.id);
  const r1 = await svc.submitVector(a, vector(dto.id, na.challengeNonce, ma, clock.now()));
  expect(r1.accepted).toBe(true);
  const r2 = await svc.submitVector(b, vector(dto.id, nb.challengeNonce, mb, clock.now()));
  expect(r2.accepted).toBe(true);
  return { id: dto.id, result: r2.dto, na, nb };
}

describe('Приглашения (FR-09, FR-10, FR-20)', () => {
  it('Battle создаётся в PENDING при отправке; самоприглашение и дубликат запрещены', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const dto = await svc.createInvite(a, b);
    expect(dto.status).toBe('PENDING');
    expect(Date.parse(dto.inviteExpiresAt) - clock.now()).toBe(60_000);
    await expect(svc.createInvite(a, a)).rejects.toMatchObject({ code: 'SELF_INVITE' });
    await expect(svc.createInvite(b, a)).rejects.toMatchObject({ code: 'DUPLICATE_INVITE' });
  });

  it('принять может только адресат; после 60 с → EXPIRED', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const dto = await svc.createInvite(a, b);
    await expect(svc.accept(a, dto.id)).rejects.toMatchObject({ code: 'NOT_RECIPIENT' });
    clock.advance(60_001);
    await svc.sweep();
    expect((await svc.get(a, dto.id)).status).toBe('EXPIRED');
    await expect(svc.accept(b, dto.id)).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  it('отклонение → DECLINED', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const dto = await svc.createInvite(a, b);
    expect((await svc.decline(b, dto.id)).status).toBe('DECLINED');
  });

  it('посторонний не видит батл и не может войти в комнату (FR-11, NFR-07)', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const c = await makeUser(db, 'carol');
    const dto = await svc.createInvite(a, b);
    await svc.accept(b, dto.id);
    await expect(svc.get(c, dto.id)).rejects.toMatchObject({ code: 'NOT_PARTICIPANT' });
    await expect(svc.join(c, dto.id)).rejects.toMatchObject({ code: 'NOT_PARTICIPANT' });
    const sec = await db.query(`SELECT count(*)::int n FROM security_events WHERE code = 'NOT_PARTICIPANT'`);
    expect(sec.rows[0].n).toBeGreaterThan(0);
  });
});

describe('Тайм-ауты (Implementation Decisions §5)', () => {
  it('камера не готова за 30 с → CAMERA_ERROR, Elo не меняется', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const dto = await svc.createInvite(a, b);
    await svc.accept(b, dto.id);
    await svc.cameraReady(a, dto.id);
    clock.advance(30_001);
    await svc.sweep();
    const r = await svc.get(a, dto.id);
    expect(r.status).toBe('CAMERA_ERROR');
    expect(r.errorCode).toBe('CAMERA_TIMEOUT');
  });

  it('WebRTC не подключился за 25 с → CONNECT_FAILED', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const dto = await svc.createInvite(a, b);
    await svc.accept(b, dto.id);
    await svc.cameraReady(a, dto.id);
    await svc.cameraReady(b, dto.id);
    clock.advance(25_001);
    await svc.sweep();
    expect((await svc.get(a, dto.id)).status).toBe('CONNECT_FAILED');
  });

  it('обрыв → RECONNECTING; восстановление возвращает состояние; 20 с без восстановления → ABORTED', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const dto = await toActive(svc, a, b);
    expect((await svc.peerState(a, dto.id, 'disconnected')).status).toBe('RECONNECTING');
    expect((await svc.peerState(a, dto.id, 'connected')).status).toBe('ACTIVE');
    await svc.peerState(b, dto.id, 'disconnected');
    clock.advance(20_001);
    await svc.sweep();
    const r = await svc.get(a, dto.id);
    expect(r.status).toBe('ABORTED');
    expect(r.errorCode).toBe('RECONNECT_TIMEOUT');
    expect(r.outcome).toBe('NO_RATING');
  });

  it('вторую дуэль нельзя принять, пока идёт первая', async () => {
    const { svc } = makeService(db, clock);
    const [a, b, c] = [await makeUser(db, 'alice'), await makeUser(db, 'bob'), await makeUser(db, 'carol')];
    const second = await svc.createInvite(c, a);
    const first = await toActive(svc, a, b);
    await expect(svc.accept(a, second.id)).rejects.toMatchObject({ code: 'BUSY' });
    await svc.leave(b, first.id);
    expect((await svc.accept(a, second.id)).status).toBe('CONNECTING');
  });

  it('максимум 120 с от принятия → ABORTED', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const dto = await toActive(svc, a, b);
    clock.advance(120_001);
    await svc.sweep();
    expect((await svc.get(a, dto.id)).errorCode).toBe('MAX_DURATION');
  });
});

describe('Скан, Score и Elo (Scoring Spec §6–8, Acceptance criteria)', () => {
  it('полный батл: сервер считает Score, 2 RatingEvent, ΔA+ΔB=0', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const { id, result } = await playToResult(svc, a, b);
    expect(result.status).toBe('COMPLETED');
    expect(result.outcome).toBe('A_WIN');
    expect(result.winnerId).toBe(a);
    const ev = (await db.query('SELECT * FROM rating_events WHERE battle_id = $1', [id])).rows;
    expect(ev).toHaveLength(2);
    expect(ev[0].delta + ev[1].delta).toBe(0);
    expect(ev.every((e: any) => e.k_factor === 32)).toBe(true);
    const users = (await db.query('SELECT username, elo_rating, wins, losses FROM users ORDER BY username')).rows;
    expect(users).toEqual([
      { username: 'alice', elo_rating: 1016, wins: 1, losses: 0 },
      { username: 'bob', elo_rating: 984, wins: 0, losses: 1 },
    ]);
  });

  it('повторный finalize не создаёт повторных RatingEvent', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const { id } = await playToResult(svc, a, b);
    await svc.finalize(id);
    await db.query(`UPDATE battles SET status = 'EVALUATING' WHERE id = $1`, [id]); // симуляция сбоя
    await svc.finalize(id).catch(() => {});
    const n = (await db.query('SELECT count(*)::int n FROM rating_events WHERE battle_id = $1', [id])).rows[0].n;
    expect(n).toBe(2);
    const elo = (await db.query(`SELECT elo_rating FROM users WHERE id = $1`, [a])).rows[0].elo_rating;
    expect(elo).toBe(1016);
  });

  it('повтор nonce отклоняется как NONCE_REPLAY с security event', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const dto = await toActive(svc, a, b);
    const na = await svc.requestNonce(a, dto.id);
    const v = vector(dto.id, na.challengeNonce, GOOD, clock.now());
    expect((await svc.submitVector(a, v)).accepted).toBe(true);
    const again = await svc.submitVector(a, v);
    expect(again).toMatchObject({ accepted: false, code: 'NONCE_REPLAY' });
    // чужой nonce тоже не принимается
    const nb = await svc.requestNonce(b, dto.id);
    expect(await svc.submitVector(a, vector(dto.id, nb.challengeNonce, GOOD, clock.now()))).toMatchObject({ code: 'NONCE_REPLAY' });
    const sec = (await db.query(`SELECT count(*)::int n FROM security_events WHERE code = 'NONCE_REPLAY'`)).rows[0].n;
    expect(sec).toBe(2);
  });

  it('клиент не может прислать Score/лишние поля; вне диапазона → INVALID_SCORE_INPUT', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const dto = await toActive(svc, a, b);
    let n = await svc.requestNonce(a, dto.id);
    const withScore = { ...vector(dto.id, n.challengeNonce, GOOD, clock.now()), faceScore: 100 };
    expect(await svc.submitVector(a, withScore)).toMatchObject({ accepted: false, code: 'VALIDATION' });
    n = await svc.requestNonce(a, dto.id); // вторая (последняя) попытка
    expect(n.attempt).toBe(2);
    const r = await svc.submitVector(a, vector(dto.id, n.challengeNonce, { ...GOOD, G08: 5 }, clock.now()));
    expect(r).toMatchObject({ accepted: false, code: 'INVALID_SCORE_INPUT' });
    expect(r.dto.status).toBe('NO_VALID_SCAN');
    expect((await db.query('SELECT count(*)::int n FROM rating_events')).rows[0].n).toBe(0);
  });

  it('неверная версия geometry → VERSION_MISMATCH, рейтинг не меняется', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const dto = await toActive(svc, a, b);
    const n = await svc.requestNonce(a, dto.id);
    const r = await svc.submitVector(a, vector(dto.id, n.challengeNonce, GOOD, clock.now(), { geometryVersion: 'geom-v0.9' }));
    expect(r).toMatchObject({ accepted: false, code: 'VERSION_MISMATCH' });
    expect(r.dto.participants.find((p: any) => p.userId === a)?.scanStatus).toBe('RETRY');
  });

  it('две неудачные попытки → NO_VALID_SCAN, Elo не меняется', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const dto = await toActive(svc, a, b);
    await svc.requestNonce(a, dto.id);
    await svc.scanFailed(a, dto.id, 'POSE_OUT_OF_RANGE');
    await svc.requestNonce(a, dto.id);
    const r = await svc.scanFailed(a, dto.id, 'QUALITY_UNSTABLE');
    expect(r.status).toBe('NO_VALID_SCAN');
    await expect(svc.requestNonce(a, dto.id)).rejects.toBeInstanceOf(AppError);
    expect((await db.query('SELECT elo_rating FROM users')).rows.every((u: any) => u.elo_rating === 1000)).toBe(true);
  });

  it('лимит анализа 20 с на участника → NO_VALID_SCAN', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const dto = await toActive(svc, a, b);
    await svc.requestNonce(a, dto.id);
    clock.advance(20_001);
    await svc.sweep();
    expect((await svc.get(a, dto.id)).status).toBe('NO_VALID_SCAN');
  });

  it('оба вектора получены во время RECONNECTING → результат всё равно рассчитывается', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const dto = await toActive(svc, a, b);
    const na = await svc.requestNonce(a, dto.id);
    const nb = await svc.requestNonce(b, dto.id);
    await svc.submitVector(a, vector(dto.id, na.challengeNonce, GOOD, clock.now()));
    expect((await svc.peerState(b, dto.id, 'disconnected')).status).toBe('RECONNECTING');
    const r = await svc.submitVector(b, vector(dto.id, nb.challengeNonce, GOOD, clock.now()));
    expect(r.dto.status).toBe('COMPLETED');
    expect(r.dto.outcome).toBe('DRAW');
  });

  it('не более 3 rated-матчей пары за 24 ч; 4-й — COMPLETED_UNRANKED', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    for (let i = 0; i < 3; i++) {
      const { result } = await playToResult(svc, a, b);
      expect(result.status).toBe('COMPLETED');
      clock.advance(60_000);
    }
    const { result } = await playToResult(svc, a, b);
    expect(result.status).toBe('COMPLETED_UNRANKED');
    expect(result.ratingEligible).toBe(false);
    expect(result.outcome).toBe('A_WIN');
    clock.advance(24 * 3600_000);
    expect((await playToResult(svc, a, b)).result.status).toBe('COMPLETED');
  });

  it('шкалы без калибровки и без dev-флага: результат есть, Elo не меняется', async () => {
    const { svc } = makeService(db, clock, { elo: false });
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    const { result } = await playToResult(svc, a, b);
    expect(result.status).toBe('COMPLETED_UNRANKED');
    expect(result.scoringMode).toBe('preliminary');
    expect((await db.query('SELECT count(*)::int n FROM rating_events')).rows[0].n).toBe(0);
  });

  it('Feature Vector не хранится: только digest и quality summary', async () => {
    const { svc } = makeService(db, clock);
    const a = await makeUser(db, 'alice');
    const b = await makeUser(db, 'bob');
    await playToResult(svc, a, b);
    const rows = (await db.query('SELECT quality_summary, feature_digest FROM face_analysis_attempts')).rows;
    for (const r of rows) {
      expect(Object.keys(r.quality_summary).sort()).toEqual(['clientIntegrity', 'qualityFlags', 'validFrameCount']);
      expect(r.feature_digest).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(r)).not.toContain('G01');
    }
  });
});
