import type { PublicUser } from '@mogg/shared';
import type { Db, Tx } from '../../db/pool.js';

type Q = Db | Tx;

// Детерминированный порядок лидерборда (Scoring Spec §8): rating DESC, rated_wins DESC, created_at ASC, user_id ASC
export const LEADERBOARD_ORDER = 'u.elo_rating DESC, u.wins DESC, u.created_at ASC, u.id ASC';

const SELECT_PUBLIC = `
  WITH ranked AS (
    SELECT u.*, ROW_NUMBER() OVER (ORDER BY ${LEADERBOARD_ORDER}) AS rank FROM users u
  )
  SELECT r.*, av.storage_key, av.preview_key, av.model_height, av.eye_height,
    (SELECT count(*) FROM battle_participants bp JOIN battles b ON b.id = bp.battle_id
       WHERE bp.user_id = r.id AND b.status IN ('COMPLETED','COMPLETED_UNRANKED'))::int AS battles_count
  FROM ranked r
  -- 3D-витрина: только опубликованная модель, включённая владельцем, и только при месте в топ-10
  LEFT JOIN LATERAL (
    SELECT storage_key, preview_key, model_height, eye_height FROM avatars_3d a
     WHERE a.user_id = r.id AND r.rank <= 10 AND a.status = 'PUBLISHED' AND a.public_avatar_enabled AND a.storage_key IS NOT NULL
     ORDER BY a.version DESC LIMIT 1
  ) av ON TRUE`;

export function toPublicUser(r: any): PublicUser {
  return {
    id: r.id,
    username: r.username,
    group: r.show_group ? r.group_name : null,
    eloRating: r.elo_rating,
    ratedBattlesCount: r.rated_battles_count,
    wins: r.wins,
    losses: r.losses,
    draws: r.draws,
    battlesCount: r.battles_count ?? 0,
    rank: r.rank != null ? Number(r.rank) : null,
    avatar: r.storage_key
      ? { modelUrl: r.storage_key, photoUrl: r.preview_key, height: r.model_height, eyeHeight: r.eye_height }
      : null,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

export async function getPublicUser(db: Q, id: string): Promise<PublicUser | null> {
  const r = await db.query(`${SELECT_PUBLIC} WHERE r.id = $1`, [id]);
  return r.rows[0] ? toPublicUser(r.rows[0]) : null;
}

export async function getPublicUserByUsername(db: Q, username: string): Promise<PublicUser | null> {
  const r = await db.query(`${SELECT_PUBLIC} WHERE lower(r.username) = lower($1)`, [username]);
  return r.rows[0] ? toPublicUser(r.rows[0]) : null;
}

export async function leaderboardPage(db: Q, limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    db.query(`${SELECT_PUBLIC} ORDER BY r.rank LIMIT $1 OFFSET $2`, [limit, offset]),
    db.query<{ n: number }>('SELECT count(*)::int AS n FROM users'),
  ]);
  return { items: rows.rows.map(toPublicUser), total: total.rows[0].n };
}

export async function searchUsers(db: Q, q: string, limit: number) {
  const escaped = q.replace(/[\\%_]/g, (m) => '\\' + m);
  const r = await db.query(`${SELECT_PUBLIC} WHERE r.username ILIKE $1 ESCAPE '\\'
    OR (r.show_group AND r.group_name ILIKE $1 ESCAPE '\\') ORDER BY r.rank LIMIT $2`, [`%${escaped}%`, limit]);
  return r.rows.map(toPublicUser);
}
