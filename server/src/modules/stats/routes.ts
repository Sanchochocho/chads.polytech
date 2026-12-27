import { Router } from 'express';
import type { SiteStats } from '@mogg/shared';
import type { Db } from '../../db/pool.js';

/** Общие цифры для главной страницы. Сами батлы приватные, наружу уходит только их количество. */
export function statsRoutes(db: Db, onlineCount: () => number) {
  const r = Router();
  r.get('/stats', async (_req, res) => {
    const row = (
      await db.query<{ players: number; battles: number; best: number }>(
        `SELECT (SELECT count(*)::int FROM users) AS players,
                (SELECT count(*)::int FROM battles WHERE status IN ('COMPLETED','COMPLETED_UNRANKED')) AS battles,
                (SELECT COALESCE(max(elo_rating), 0)::int FROM users) AS best`,
      )
    ).rows[0];
    const stats: SiteStats = { players: row.players, battles: row.battles, bestElo: row.best, online: onlineCount() };
    res.json(stats);
  });
  return r;
}
