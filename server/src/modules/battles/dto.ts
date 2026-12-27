import { TERMINAL_STATUSES, type BattleDto, type BattleStatus } from '@mogg/shared';
import type { Db } from '../../db/pool.js';

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

export async function loadBattleDtos(db: Db, ids: string[]): Promise<BattleDto[]> {
  if (!ids.length) return [];
  const battles = (await db.query('SELECT * FROM battles WHERE id = ANY($1)', [ids])).rows;
  const parts = (
    await db.query(
      `SELECT bp.*, u.username,
              (SELECT count(*)::int FROM face_analysis_attempts fa WHERE fa.participant_id = bp.id) AS attempts,
              re.delta, re.rating_before, re.rating_after
         FROM battle_participants bp
         JOIN users u ON u.id = bp.user_id
         LEFT JOIN rating_events re ON re.battle_id = bp.battle_id AND re.user_id = bp.user_id
        WHERE bp.battle_id = ANY($1)
        ORDER BY bp.role`,
      [ids],
    )
  ).rows;
  const byId = new Map(battles.map((b) => [b.id, b]));
  return ids
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((b) => {
      const terminal = TERMINAL_STATUSES.has(b.status as BattleStatus);
      return {
        id: b.id,
        serverTime: new Date().toISOString(),
        status: b.status,
        outcome: b.outcome,
        winnerId: b.winner_id,
        errorCode: b.error_code,
        ratingEligible: b.rating_eligible,
        scoringMode: b.scoring_mode,
        versions: {
          geometry: b.geometry_version,
          quality: b.quality_version,
          scoring: b.scoring_version,
          rating: b.rating_rules_version,
        },
        rtcEpoch: b.rtc_epoch,
        deadlines: {
          invite: iso(b.invite_expires_at),
          camera: iso(b.camera_deadline),
          connect: iso(b.connect_deadline),
          reconnect: iso(b.reconnect_deadline),
          max: iso(b.max_deadline),
        },
        inviteExpiresAt: iso(b.invite_expires_at)!,
        acceptedAt: iso(b.accepted_at),
        startedAt: iso(b.started_at),
        completedAt: iso(b.completed_at),
        createdAt: iso(b.created_at)!,
        participants: parts
          .filter((p) => p.battle_id === b.id)
          .map((p) => ({
            userId: p.user_id,
            username: p.username,
            role: p.role,
            connectionStatus: p.connection_status,
            scanStatus: p.scan_status,
            attempts: p.attempts,
            // Score соперника не раскрывается до завершения батла
            finalScore: terminal ? p.final_score : null,
            ratingDelta: p.delta ?? null,
            ratingBefore: p.rating_before ?? null,
            ratingAfter: p.rating_after ?? null,
          })),
      } as BattleDto;
    });
}

export async function loadBattleDto(db: Db, id: string): Promise<BattleDto | null> {
  return (await loadBattleDtos(db, [id]))[0] ?? null;
}
