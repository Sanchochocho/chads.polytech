import { createHash, randomUUID } from 'node:crypto';
import {
  TERMINAL_STATUSES,
  TIMEOUTS,
  SCAN,
  type BattleDto,
  type BattleStatus,
  type ErrorCode,
} from '@mogg/shared';
import type { Db, Tx } from '../../db/pool.js';
import { withTx } from '../../db/pool.js';
import { AppError, bad, conflict, forbidden, notFound } from '../../errors.js';
import { validateFeatureVector, QUALITY_VERSION, GEOMETRY_VERSION } from '@mogg/face-engine';
import type { ServerScoringEngine } from '../scoring/engine.js';
import { decideOutcome, computeElo, ELO_V1, RATING_RULES_VERSION } from '../rating/elo.js';
import { loadBattleDto, loadBattleDtos } from './dto.js';

export interface Notifier {
  battleUpdated(dto: BattleDto): void;
  inviteCreated(dto: BattleDto): void;
}

export interface BattleServiceOptions {
  /** Только для разработки: применять Elo при mock scoring. По спецификации выключено. */
  devApplyEloWithMockScoring: boolean;
  /** Поддерживаемые checksum модели Face Landmarker (+ dev-хеш заглушки сканера вне production). */
  acceptedModelHashes: string[];
  now?: () => number;
}

type BattleRow = {
  id: string;
  challenger_id: string;
  opponent_id: string;
  status: BattleStatus;
  resume_status: BattleStatus | null;
  invite_expires_at: Date;
  camera_deadline: Date | null;
  connect_deadline: Date | null;
  reconnect_deadline: Date | null;
  max_deadline: Date | null;
  rtc_epoch: number;
};
type PartRow = {
  id: string;
  user_id: string;
  role: 'challenger' | 'opponent';
  connection_status: string;
  scan_status: string;
  analysis_deadline: Date | null;
  final_score: number | null;
};

const POST_ACCEPT_LIVE: BattleStatus[] = ['CONNECTING', 'ACTIVE', 'RECONNECTING', 'SCANNING'];
const isTerminal = (s: BattleStatus) => TERMINAL_STATUSES.has(s);
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export class BattleService {
  private now: () => number;
  constructor(
    private db: Db,
    private scoring: ServerScoringEngine,
    private notifier: Notifier,
    private opts: BattleServiceOptions,
  ) {
    this.now = opts.now ?? Date.now;
  }

  private date(offsetMs = 0) {
    return new Date(this.now() + offsetMs);
  }

  get eloEnabled() {
    return this.scoring.mode === 'calibrated' || this.opts.devApplyEloWithMockScoring;
  }

  // ---------- helpers ----------

  /** Очередь на батл: события одного батла применяются строго в порядке поступления. */
  private queues = new Map<string, Promise<unknown>>();
  private serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(key) ?? Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    this.queues.set(key, next);
    next.finally(() => {
      if (this.queues.get(key) === next) this.queues.delete(key);
    }).catch(() => {});
    return next;
  }

  /** Выполняет изменение под блокировкой строки battle и рассылает обновление после commit. */
  private mutate<T>(
    battleId: string,
    fn: (tx: Tx, b: BattleRow, parts: PartRow[]) => Promise<T>,
  ): Promise<{ result: T; dto: BattleDto }> {
    return this.serial(battleId, () => this.mutateNow(battleId, fn));
  }

  private async mutateNow<T>(
    battleId: string,
    fn: (tx: Tx, b: BattleRow, parts: PartRow[]) => Promise<T>,
  ): Promise<{ result: T; dto: BattleDto }> {
    const result = await withTx(this.db, async (tx) => {
      const b = (await tx.query<BattleRow>('SELECT * FROM battles WHERE id = $1 FOR UPDATE', [battleId])).rows[0];
      if (!b) throw notFound('Батл не найден');
      const parts = (
        await tx.query<PartRow>('SELECT * FROM battle_participants WHERE battle_id = $1 ORDER BY role', [battleId])
      ).rows;
      return fn(tx, b, parts);
    });
    const dto = (await loadBattleDto(this.db, battleId))!;
    this.notifier.battleUpdated(dto);
    return { result, dto };
  }

  private part(parts: PartRow[], userId: string): PartRow {
    const p = parts.find((x) => x.user_id === userId);
    if (!p) throw forbidden('NOT_PARTICIPANT', 'Вы не участник этого батла');
    return p;
  }

  private async setStatus(tx: Tx, id: string, status: BattleStatus, extra: Record<string, unknown> = {}) {
    const cols = ['status', ...Object.keys(extra)];
    const vals = [status, ...Object.values(extra)];
    const set = cols.map((c, i) => `${c} = $${i + 2}`).join(', ');
    await tx.query(`UPDATE battles SET ${set} WHERE id = $1`, [id, ...vals]);
  }

  /** Технический терминальный исход без изменения Elo. */
  private async terminate(tx: Tx, b: BattleRow, status: BattleStatus, code: ErrorCode | null) {
    await this.setStatus(tx, b.id, status, {
      outcome: status === 'DECLINED' || status === 'EXPIRED' ? null : 'NO_RATING',
      error_code: code,
      completed_at: this.date(),
      camera_deadline: null,
      connect_deadline: null,
      reconnect_deadline: null,
    });
  }

  async securityEvent(userId: string | null, battleId: string | null, code: string, details: object = {}) {
    await this.db.query('INSERT INTO security_events (user_id, battle_id, code, details) VALUES ($1,$2,$3,$4)', [
      userId,
      battleId,
      code,
      JSON.stringify(details),
    ]);
  }

  // ---------- invitations (FR-09, FR-10) ----------

  async createInvite(challengerId: string, opponentId: string): Promise<BattleDto> {
    if (challengerId === opponentId) throw bad('SELF_INVITE', 'Нельзя пригласить самого себя');
    const id = await withTx(this.db, async (tx) => {
      const opp = await tx.query('SELECT id FROM users WHERE id = $1', [opponentId]);
      if (!opp.rowCount) throw notFound('Соперник не найден');
      // Сериализуем создание приглашений одной пары
      const [a, b] = [challengerId, opponentId].sort();
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`pair:${a}:${b}`]);
      const active = await tx.query(
        `SELECT id FROM battles
          WHERE ((challenger_id = $1 AND opponent_id = $2) OR (challenger_id = $2 AND opponent_id = $1))
            AND status NOT IN ('DECLINED','EXPIRED','COMPLETED','COMPLETED_UNRANKED','CONNECT_FAILED','CAMERA_ERROR','NO_VALID_SCAN','ABORTED','FAILED_PROCESSING')
            AND NOT (status = 'PENDING' AND invite_expires_at <= $3)`,
        [challengerId, opponentId, this.date()],
      );
      if (active.rowCount) throw conflict('DUPLICATE_INVITE', 'С этим участником уже есть активное приглашение или батл');
      const ins = await tx.query<{ id: string }>(
        `INSERT INTO battles (challenger_id, opponent_id, status, invite_expires_at, scoring_mode,
                              geometry_version, quality_version, scoring_version, rating_rules_version)
         VALUES ($1,$2,'PENDING',$3,$4,$5,$6,$7,$8) RETURNING id`,
        [challengerId, opponentId, this.date(TIMEOUTS.invitationTtlMs), this.scoring.mode, GEOMETRY_VERSION, QUALITY_VERSION, this.scoring.version, RATING_RULES_VERSION],
      );
      const bid = ins.rows[0].id;
      await tx.query(
        `INSERT INTO battle_participants (battle_id, user_id, role) VALUES ($1,$2,'challenger'), ($1,$3,'opponent')`,
        [bid, challengerId, opponentId],
      );
      return bid;
    });
    const dto = (await loadBattleDto(this.db, id))!;
    this.notifier.inviteCreated(dto);
    this.notifier.battleUpdated(dto);
    return dto;
  }

  async accept(userId: string, battleId: string) {
    return (
      await this.mutate(battleId, async (tx, b) => {
        if (b.opponent_id !== userId) throw forbidden('NOT_RECIPIENT', 'Принять приглашение может только адресат');
        if (b.status !== 'PENDING') throw conflict('INVALID_STATE', 'Приглашение уже неактивно');
        if (b.invite_expires_at.getTime() <= this.now()) {
          await this.terminate(tx, b, 'EXPIRED', null);
          return 'expired' as const;
        }
        await this.assertFree(tx, [b.challenger_id, b.opponent_id]);
        // PENDING → ACCEPTED → CONNECTING: приватная комната создаётся сразу после принятия
        await this.setStatus(tx, b.id, 'CONNECTING', {
          accepted_at: this.date(),
          camera_deadline: this.date(TIMEOUTS.cameraReadinessMs),
          max_deadline: this.date(TIMEOUTS.maxBattleMs),
        });
        return 'ok' as const;
      })
    ).dto;
  }

  /** Камера и видеосвязь у человека одни, поэтому вторую дуэль параллельно начать нельзя. */
  private async assertFree(tx: Tx, userIds: string[]) {
    // Блокировка участников: два одновременных «Принять» не проскочат оба
    await tx.query('SELECT id FROM users WHERE id = ANY($1) ORDER BY id FOR UPDATE', [userIds]);
    const live = await tx.query(
      `SELECT 1 FROM battles WHERE (challenger_id = ANY($1) OR opponent_id = ANY($1))
          AND status IN ('CONNECTING','ACTIVE','RECONNECTING','SCANNING','EVALUATING') LIMIT 1`,
      [userIds],
    );
    if (live.rowCount) throw conflict('BUSY', 'Один из участников сейчас в другой дуэли. Попробуйте через минуту.');
  }

  async decline(userId: string, battleId: string) {
    return (
      await this.mutate(battleId, async (tx, b) => {
        if (b.opponent_id !== userId) throw forbidden('NOT_RECIPIENT', 'Отклонить приглашение может только адресат');
        if (b.status !== 'PENDING') throw conflict('INVALID_STATE', 'Приглашение уже неактивно');
        await this.terminate(tx, b, b.invite_expires_at.getTime() <= this.now() ? 'EXPIRED' : 'DECLINED', null);
      })
    ).dto;
  }

  /** Отмена исходящего приглашения отправителем (не входит в спецификацию явно; завершает как DECLINED). */
  async cancel(userId: string, battleId: string) {
    return (
      await this.mutate(battleId, async (tx, b) => {
        if (b.challenger_id !== userId) throw forbidden('NOT_CHALLENGER', 'Отменить может только отправитель');
        if (b.status !== 'PENDING') throw conflict('INVALID_STATE', 'Приглашение уже неактивно');
        await this.terminate(tx, b, 'DECLINED', null);
      })
    ).dto;
  }

  async get(userId: string, battleId: string): Promise<BattleDto> {
    const dto = await loadBattleDto(this.db, battleId);
    if (!dto) throw notFound('Батл не найден');
    if (!dto.participants.some((p) => p.userId === userId)) {
      await this.securityEvent(userId, battleId, 'NOT_PARTICIPANT', { op: 'get' });
      throw forbidden('NOT_PARTICIPANT', 'Вы не участник этого батла');
    }
    return dto;
  }

  async list(userId: string, box: 'incoming' | 'outgoing' | 'all', limit = 30): Promise<BattleDto[]> {
    const where =
      box === 'incoming' ? 'opponent_id = $1' : box === 'outgoing' ? 'challenger_id = $1' : '(challenger_id = $1 OR opponent_id = $1)';
    const ids = await this.db.query<{ id: string }>(
      `SELECT id FROM battles WHERE ${where} ORDER BY created_at DESC LIMIT $2`,
      [userId, limit],
    );
    return loadBattleDtos(this.db, ids.rows.map((r) => r.id));
  }

  // ---------- battle room (FR-11..FR-13, FR-21) ----------

  async join(userId: string, battleId: string): Promise<BattleDto> {
    return (
      await this.mutate(battleId, async (tx, b, parts) => {
        const p = this.part(parts, userId);
        if (!POST_ACCEPT_LIVE.includes(b.status) && !isTerminal(b.status))
          throw conflict('INVALID_STATE', 'Комната открывается после принятия приглашения');
        if (POST_ACCEPT_LIVE.includes(b.status) && p.connection_status === 'INVITED')
          await tx.query(`UPDATE battle_participants SET connection_status = 'JOINED' WHERE id = $1`, [p.id]);
      })
    ).dto;
  }

  async cameraReady(userId: string, battleId: string) {
    return (
      await this.mutate(battleId, async (tx, b, parts) => {
        const p = this.part(parts, userId);
        if (!POST_ACCEPT_LIVE.includes(b.status)) throw conflict('INVALID_STATE', 'Батл не активен');
        await tx.query(`UPDATE battle_participants SET connection_status = 'CAMERA_READY' WHERE id = $1`, [p.id]);
        const other = parts.find((x) => x.id !== p.id)!;
        const bothReady = ['CAMERA_READY', 'PEER_CONNECTED'].includes(other.connection_status);
        const extra: Record<string, unknown> = { rtc_epoch: b.rtc_epoch + 1 };
        if (b.status === 'CONNECTING' && bothReady && !b.connect_deadline) {
          // Первичное WebRTC-подключение: 25 с с момента готовности обеих камер
          extra.connect_deadline = this.date(TIMEOUTS.initialConnectMs);
          extra.camera_deadline = null;
        }
        await this.setStatus(tx, b.id, b.status, extra);
      })
    ).dto;
  }

  async cameraError(userId: string, battleId: string, code: ErrorCode) {
    return (
      await this.mutate(battleId, async (tx, b, parts) => {
        this.part(parts, userId);
        if (isTerminal(b.status)) return;
        const c: ErrorCode = code === 'CAMERA_PERMISSION_DENIED' ? code : 'CAMERA_TIMEOUT';
        await this.terminate(tx, b, b.status === 'CONNECTING' ? 'CAMERA_ERROR' : 'ABORTED', c);
      })
    ).dto;
  }

  async peerState(userId: string, battleId: string, state: 'connected' | 'disconnected') {
    return (
      await this.mutate(battleId, async (tx, b, parts) => {
        const p = this.part(parts, userId);
        if (isTerminal(b.status) || b.status === 'EVALUATING') return;
        const newConn = state === 'connected' ? 'PEER_CONNECTED' : 'DISCONNECTED';
        await tx.query(`UPDATE battle_participants SET connection_status = $2 WHERE id = $1`, [p.id, newConn]);
        const other = parts.find((x) => x.id !== p.id)!;
        if (state === 'connected') {
          if (other.connection_status !== 'PEER_CONNECTED') return;
          if (b.status === 'CONNECTING') {
            await this.setStatus(tx, b.id, 'ACTIVE', { started_at: this.date(), connect_deadline: null, camera_deadline: null });
          } else if (b.status === 'RECONNECTING') {
            await this.setStatus(tx, b.id, b.resume_status ?? 'ACTIVE', { resume_status: null, reconnect_deadline: null });
          }
        } else if (b.status === 'ACTIVE' || b.status === 'SCANNING') {
          await this.setStatus(tx, b.id, 'RECONNECTING', {
            resume_status: b.status,
            reconnect_deadline: this.date(TIMEOUTS.reconnectGraceMs),
          });
        }
      })
    ).dto;
  }

  async leave(userId: string, battleId: string) {
    return (
      await this.mutate(battleId, async (tx, b, parts) => {
        this.part(parts, userId);
        if (isTerminal(b.status) || b.status === 'EVALUATING') return;
        if (b.status === 'PENDING') throw conflict('INVALID_STATE', 'Используйте отклонение/отмену приглашения');
        await this.terminate(tx, b, 'ABORTED', 'PARTICIPANT_LEFT');
      })
    ).dto;
  }

  // ---------- scanning (Face Geometry Spec §7–8, Scoring Spec §6) ----------

  async requestNonce(userId: string, battleId: string) {
    const nonce = randomUUID();
    const expiresAt = this.date(TIMEOUTS.nonceTtlMs);
    const { result } = await this.mutate(battleId, async (tx, b, parts) => {
      const p = this.part(parts, userId);
      const scanPhase = b.status === 'ACTIVE' || b.status === 'SCANNING';
      if (!scanPhase) throw conflict('INVALID_STATE', 'Скан доступен после установления видеосвязи');
      if (p.scan_status === 'VALID' || p.scan_status === 'FAILED') throw conflict('INVALID_STATE', 'Скан уже завершён');
      const attempts = (
        await tx.query<{ id: string; attempt_no: number; status: string }>(
          'SELECT id, attempt_no, status FROM face_analysis_attempts WHERE participant_id = $1 ORDER BY attempt_no',
          [p.id],
        )
      ).rows;
      const inProgress = attempts.find((a) => a.status === 'IN_PROGRESS');
      let attemptNo: number;
      if (inProgress) {
        // Перезапуск той же попытки (например, перезагрузка страницы): старый nonce аннулируется
        attemptNo = inProgress.attempt_no;
        await tx.query(
          'UPDATE face_analysis_attempts SET challenge_nonce_hash = $2, nonce_expires_at = $3, nonce_used_at = NULL WHERE id = $1',
          [inProgress.id, sha256(nonce), expiresAt],
        );
      } else {
        attemptNo = attempts.length + 1;
        if (attemptNo > SCAN.maxAttempts) throw conflict('INVALID_STATE', 'Попытки скана исчерпаны');
        await tx.query(
          `INSERT INTO face_analysis_attempts (participant_id, attempt_no, challenge_nonce_hash, nonce_expires_at)
           VALUES ($1,$2,$3,$4)`,
          [p.id, attemptNo, sha256(nonce), expiresAt],
        );
      }
      await tx.query(
        `UPDATE battle_participants SET scan_status = 'SCANNING',
           analysis_deadline = COALESCE(analysis_deadline, $2) WHERE id = $1`,
        [p.id, this.date(TIMEOUTS.analysisLimitMs)],
      );
      if (b.status === 'ACTIVE') await this.setStatus(tx, b.id, 'SCANNING');
      return { challengeNonce: nonce, attempt: attemptNo, expiresAt: expiresAt.toISOString() };
    });
    return result;
  }

  /** Неудачная попытка на клиенте (Quality Gate): первая → RETRY, вторая → NO_VALID_SCAN. */
  async scanFailed(userId: string, battleId: string, code: ErrorCode) {
    return (
      await this.mutate(battleId, async (tx, b, parts) => {
        const p = this.part(parts, userId);
        if (!(b.status === 'SCANNING' || (b.status === 'RECONNECTING' && b.resume_status === 'SCANNING')))
          throw conflict('INVALID_STATE', 'Батл не в фазе сканирования');
        const a = (
          await tx.query<{ id: string; attempt_no: number }>(
            `SELECT id, attempt_no FROM face_analysis_attempts WHERE participant_id = $1 AND status = 'IN_PROGRESS'`,
            [p.id],
          )
        ).rows[0];
        if (!a) throw conflict('INVALID_STATE', 'Нет активной попытки скана');
        await this.failAttempt(tx, b, p, a, code);
      })
    ).dto;
  }

  private async failAttempt(tx: Tx, b: BattleRow, p: PartRow, a: { id: string; attempt_no: number }, code: string) {
    await tx.query(
      `UPDATE face_analysis_attempts SET status = 'FAILED', error_code = $2, nonce_used_at = COALESCE(nonce_used_at, now()) WHERE id = $1`,
      [a.id, code],
    );
    if (a.attempt_no >= SCAN.maxAttempts) {
      await tx.query(`UPDATE battle_participants SET scan_status = 'FAILED' WHERE id = $1`, [p.id]);
      await this.terminate(tx, b, 'NO_VALID_SCAN', (code as ErrorCode) ?? null);
    } else {
      await tx.query(`UPDATE battle_participants SET scan_status = 'RETRY' WHERE id = $1`, [p.id]);
    }
  }

  /**
   * Приём агрегированного Feature Vector. Score считает сервер; клиентский Score/Elo не принимаются.
   * Вектор не сохраняется: в attempt пишутся только quality summary и digest.
   */
  async submitVector(userId: string, input: any): Promise<{ accepted: boolean; code?: string; message?: string; dto: BattleDto }> {
    const battleId = typeof input?.battleId === 'string' ? input.battleId : '';
    const nonce = typeof input?.challengeNonce === 'string' ? input.challengeNonce : '';
    if (!/^[0-9a-f-]{36}$/i.test(battleId)) throw bad('VALIDATION', 'battleId обязателен');
    if (input?.participantId && input.participantId !== userId) {
      await this.securityEvent(userId, battleId, 'PARTICIPANT_MISMATCH');
      throw forbidden('NOT_PARTICIPANT', 'participantId не совпадает с сессией');
    }
    let rejection: { code: string; message: string } | null = null;
    let securityCode: string | null = null;
    let goFinalize = false;
    const { dto } = await this.mutate(battleId, async (tx, b, parts) => {
      const p = parts.find((x) => x.user_id === userId);
      if (!p) {
        securityCode = 'NOT_PARTICIPANT';
        throw forbidden('NOT_PARTICIPANT', 'Вы не участник этого батла');
      }
      const scanning = b.status === 'SCANNING' || (b.status === 'RECONNECTING' && b.resume_status === 'SCANNING');
      if (!scanning) {
        rejection = { code: 'INVALID_STATE', message: 'Батл не в фазе сканирования' };
        return;
      }
      const a = (
        await tx.query<{ id: string; attempt_no: number; participant_id: string; nonce_used_at: Date | null; nonce_expires_at: Date; status: string }>(
          'SELECT * FROM face_analysis_attempts WHERE challenge_nonce_hash = $1 FOR UPDATE',
          [sha256(nonce)],
        )
      ).rows[0];
      if (!a || a.participant_id !== p.id || a.nonce_used_at) {
        securityCode = 'NONCE_REPLAY';
        rejection = { code: 'NONCE_REPLAY', message: 'Nonce недействителен или уже использован' };
        return;
      }
      if (a.nonce_expires_at.getTime() <= this.now()) {
        rejection = { code: 'NONCE_EXPIRED', message: 'Срок действия nonce истёк' };
        await this.failAttempt(tx, b, p, a, 'NONCE_EXPIRED');
        return;
      }
      await tx.query('UPDATE face_analysis_attempts SET nonce_used_at = $2 WHERE id = $1', [a.id, this.date()]);
      const check = validateFeatureVector(input, this.scoring, {
        supportedGeometryVersions: [GEOMETRY_VERSION],
        supportedQualityVersions: [QUALITY_VERSION],
        supportedModelHashes: this.opts.acceptedModelHashes,
        now: this.date(),
      });
      if (!check.ok || check.vector.battleId !== b.id) {
        const code = !check.ok ? (check.code === 'INVALID_SCHEMA' ? 'VALIDATION' : check.code) : 'VALIDATION';
        rejection = { code, message: !check.ok ? `Feature Vector отклонён: ${check.reason}` : 'battleId не совпадает' };
        if (code === 'INVALID_SCORE_INPUT') securityCode = 'INVALID_SCORE_INPUT';
        await this.failAttempt(tx, b, p, a, code);
        return;
      }
      const vec = check.vector;
      const { score } = this.scoring.score(vec.metrics);
      const digest = sha256(JSON.stringify(Object.keys(vec.metrics).sort().map((k) => [k, (vec.metrics as any)[k]])));
      await tx.query(
        `UPDATE face_analysis_attempts SET status = 'VALID', quality_summary = $2, feature_digest = $3,
            geometry_version = $4, quality_version = $5, scoring_version = $6, model_hash = $7 WHERE id = $1`,
        [
          a.id,
          JSON.stringify({ validFrameCount: vec.validFrameCount, qualityFlags: vec.qualityFlags, clientIntegrity: vec.clientIntegrity }),
          digest,
          vec.geometryVersion,
          vec.qualityVersion,
          this.scoring.version,
          vec.modelHash,
        ],
      );
      await tx.query(
        `UPDATE battle_participants SET scan_status = 'VALID', final_score = $2, selected_attempt_id = $3 WHERE id = $1`,
        [p.id, score, a.id],
      );
      const other = parts.find((x) => x.id !== p.id)!;
      if (other.scan_status === 'VALID') {
        // Оба вектора валидны (даже если видеосвязь прервалась) → RESULTS_PROCESSING
        await this.setStatus(tx, b.id, 'EVALUATING', { reconnect_deadline: null, resume_status: null });
        goFinalize = true;
      }
    });
    if (securityCode) await this.securityEvent(userId, battleId, securityCode);
    if (goFinalize) {
      const finalDto = await this.finalize(battleId);
      return { accepted: true, dto: finalDto };
    }
    const rej = rejection as { code: string; message: string } | null;
    return rej ? { accepted: false, ...rej, dto } : { accepted: true, dto };
  }

  /**
   * Идемпотентное завершение: одна транзакция — результат battle + 2 RatingEvent + новые рейтинги.
   * Terminal-state guard + UNIQUE(battle_id,user_id) защищают от двойного начисления.
   */
  async finalize(battleId: string): Promise<BattleDto> {
    try {
      return (
        await this.mutate(battleId, async (tx, b, parts) => {
          if (b.status !== 'EVALUATING') return; // уже завершён или не готов
          const A = parts.find((p) => p.role === 'challenger')!;
          const B = parts.find((p) => p.role === 'opponent')!;
          if (A.final_score == null || B.final_score == null) {
            await this.terminate(tx, b, 'NO_VALID_SCAN', null);
            return;
          }
          const { outcome, sA: sa } = decideOutcome(A.final_score, B.final_score);
          const winnerId = outcome === 'A_WIN' ? A.user_id : outcome === 'B_WIN' ? B.user_id : null;

          let eligible = this.eloEnabled;
          if (eligible) {
            const recent = await tx.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM battles
                WHERE rating_eligible AND status = 'COMPLETED' AND completed_at > $3
                  AND ((challenger_id = $1 AND opponent_id = $2) OR (challenger_id = $2 AND opponent_id = $1))`,
              [A.user_id, B.user_id, this.date(-24 * 3600_000)],
            );
            eligible = recent.rows[0].n < ELO_V1.maxRatedRematchesPer24h;
          }

          if (!eligible) {
            await this.setStatus(tx, b.id, 'COMPLETED_UNRANKED', {
              outcome,
              winner_id: winnerId,
              rating_eligible: false,
              completed_at: this.date(),
            });
            return;
          }

          const users = (
            await tx.query<{ id: string; elo_rating: number; rated_battles_count: number }>(
              'SELECT id, elo_rating, rated_battles_count FROM users WHERE id = ANY($1) ORDER BY id FOR UPDATE',
              [[A.user_id, B.user_id]],
            )
          ).rows;
          const ua = users.find((u) => u.id === A.user_id)!;
          const ub = users.find((u) => u.id === B.user_id)!;
          const elo = computeElo({
            ratingA: ua.elo_rating,
            ratingB: ub.elo_rating,
            ratedBattlesA: ua.rated_battles_count,
            ratedBattlesB: ub.rated_battles_count,
            outcome,
          });
          const { deltaA, deltaB, k: K } = elo;
          const resA = sa === 1 ? 'WIN' : sa === 0 ? 'LOSS' : 'DRAW';
          const resB = sa === 1 ? 'LOSS' : sa === 0 ? 'WIN' : 'DRAW';
          for (const [u, d, r] of [
            [ua, deltaA, resA],
            [ub, deltaB, resB],
          ] as const) {
            await tx.query(
              `INSERT INTO rating_events (battle_id, user_id, rating_before, rating_after, delta, result, k_factor, rating_rules_version)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
              [b.id, u.id, u.elo_rating, u.elo_rating + d, d, r, K, RATING_RULES_VERSION],
            );
            await tx.query(
              `UPDATE users SET elo_rating = elo_rating + $2, rated_battles_count = rated_battles_count + 1,
                  wins = wins + $3, losses = losses + $4, draws = draws + $5 WHERE id = $1`,
              [u.id, d, r === 'WIN' ? 1 : 0, r === 'LOSS' ? 1 : 0, r === 'DRAW' ? 1 : 0],
            );
          }
          await this.setStatus(tx, b.id, 'COMPLETED', {
            outcome,
            winner_id: winnerId,
            rating_eligible: true,
            completed_at: this.date(),
          });
        })
      ).dto;
    } catch (e) {
      // Ошибка без retry → FAILED_PROCESSING / NO_RATING (Diagrams 07B)
      console.error('finalize failed', battleId, e);
      return (
        await this.mutate(battleId, async (tx, b) => {
          if (b.status === 'EVALUATING') await this.terminate(tx, b, 'FAILED_PROCESSING', null);
        })
      ).dto;
    }
  }

  // ---------- timers (Implementation Decisions §5) ----------

  /** Детерминированная обработка просроченных дедлайнов. Вызывается периодически. */
  async sweep(): Promise<number> {
    const now = this.date();
    const due = await this.db.query<{ id: string }>(
      `SELECT DISTINCT b.id FROM battles b LEFT JOIN battle_participants p ON p.battle_id = b.id
        WHERE b.status NOT IN ('DECLINED','EXPIRED','COMPLETED','COMPLETED_UNRANKED','CONNECT_FAILED','CAMERA_ERROR','NO_VALID_SCAN','ABORTED','FAILED_PROCESSING')
          AND ( (b.status = 'PENDING' AND b.invite_expires_at <= $1)
             OR (b.status <> 'EVALUATING' AND b.max_deadline <= $1)
             OR (b.status = 'CONNECTING' AND (b.camera_deadline <= $1 OR b.connect_deadline <= $1))
             OR (b.status = 'RECONNECTING' AND b.reconnect_deadline <= $1)
             OR (b.status IN ('SCANNING','RECONNECTING') AND p.scan_status <> 'VALID' AND p.analysis_deadline <= $1)
             OR (b.status = 'EVALUATING'))`,
      [now],
    );
    for (const { id } of due.rows) {
      try {
        const { result } = await this.mutate(id, async (tx, b, parts) => {
          const t = this.now();
          const past = (d: Date | null) => d != null && d.getTime() <= t;
          if (isTerminal(b.status)) return false;
          if (b.status === 'EVALUATING') return true; // повторный finalize после сбоя процесса
          if (b.status === 'PENDING') {
            if (past(b.invite_expires_at)) await this.terminate(tx, b, 'EXPIRED', null);
          } else if (past(b.max_deadline)) {
            await this.terminate(tx, b, 'ABORTED', 'MAX_DURATION');
          } else if (b.status === 'CONNECTING' && past(b.camera_deadline)) {
            await this.terminate(tx, b, 'CAMERA_ERROR', 'CAMERA_TIMEOUT');
          } else if (b.status === 'CONNECTING' && past(b.connect_deadline)) {
            await this.terminate(tx, b, 'CONNECT_FAILED', 'CONNECT_FAILED');
          } else if (b.status === 'RECONNECTING' && past(b.reconnect_deadline)) {
            await this.terminate(tx, b, 'ABORTED', 'RECONNECT_TIMEOUT');
          } else if (parts.some((p) => p.scan_status !== 'VALID' && past(p.analysis_deadline))) {
            await this.terminate(tx, b, 'NO_VALID_SCAN', 'INSUFFICIENT_FRAMES');
          }
          return false;
        });
        if (result) await this.finalize(id);
      } catch (e) {
        if (!(e instanceof AppError)) console.error('sweep error', id, e);
      }
    }
    return due.rowCount ?? 0;
  }

  /** Для сокетов: участник ли пользователь (кэшировать не нужно для MVP). */
  async participants(battleId: string): Promise<string[]> {
    const r = await this.db.query<{ user_id: string }>('SELECT user_id FROM battle_participants WHERE battle_id = $1', [battleId]);
    return r.rows.map((x) => x.user_id);
  }

  async status(battleId: string): Promise<BattleStatus | null> {
    const r = await this.db.query<{ status: BattleStatus }>('SELECT status FROM battles WHERE id = $1', [battleId]);
    return r.rows[0]?.status ?? null;
  }
}
