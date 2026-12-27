import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../../db/pool.js';
import { requireAuth } from '../auth/session.js';
import { AppError, notFound } from '../../errors.js';
import { getPublicUser, getPublicUserByUsername, searchUsers, leaderboardPage } from './repo.js';

const uuid = z.string().uuid();

export function userRoutes(db: Db) {
  const r = Router();

  // FR-08: поиск по никнейму и открытой группе, только для авторизованных, ограниченный список
  r.get('/users/search', requireAuth, async (req, res) => {
    const q = z.string().trim().min(1).max(64).safeParse(req.query.q);
    if (!q.success) throw new AppError(400, 'VALIDATION', 'Введите часть никнейма или группы');
    res.json({ items: await searchUsers(db, q.data, 20) });
  });

  // FR-04: публичный профиль (доступен и гостю)
  r.get('/users/by-username/:username', async (req, res) => {
    const u = await getPublicUserByUsername(db, String(req.params.username));
    if (!u) throw notFound('Пользователь не найден');
    res.json({ user: u });
  });

  r.get('/users/:id', async (req, res) => {
    const id = uuid.safeParse(req.params.id);
    if (!id.success) throw notFound('Пользователь не найден');
    const u = await getPublicUser(db, id.data);
    if (!u) throw notFound('Пользователь не найден');
    res.json({ user: u });
  });

  // FR-05: редактировать можно только разрешённые поля; рейтинг/статистику считает сервер
  r.patch('/users/me', requireAuth, async (req, res) => {
    const body = z
      .object({ group: z.string().trim().max(64).nullable().optional(), showGroup: z.boolean().optional() })
      .strict()
      .safeParse(req.body);
    if (!body.success) throw new AppError(400, 'VALIDATION', 'Можно менять только группу и её видимость');
    const { group, showGroup } = body.data;
    await db.query(
      `UPDATE users SET group_name = CASE WHEN $2 THEN $3 ELSE group_name END,
                        show_group = COALESCE($4, show_group) WHERE id = $1`,
      [req.user!.id, group !== undefined, group || null, showGroup ?? null],
    );
    res.json({ user: await getPublicUser(db, req.user!.id) });
  });

  // FR-06/NFR-02: публичный постраничный лидерборд
  r.get('/leaderboard', async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const page = await leaderboardPage(db, limit, offset);
    res.json({ ...page, limit, offset });
  });

  return r;
}
