import { Router } from 'express';
import { z } from 'zod';
import type { ReviewDto } from '@mogg/shared';
import type { Db } from '../../db/pool.js';
import { requireAuth } from '../auth/session.js';
import { AppError } from '../../errors.js';

const reviewSchema = z.object({
  stars: z.number().int().min(1).max(5),
  text: z.string().trim().min(10, 'Напишите хотя бы 10 символов.').max(300, 'Отзыв не длиннее 300 символов.'),
});

const SELECT = `SELECT u.username, r.stars, r.body, r.updated_at FROM reviews r JOIN users u ON u.id = r.user_id`;
const toDto = (r: any): ReviewDto => ({
  username: r.username,
  stars: r.stars,
  text: r.body,
  updatedAt: new Date(r.updated_at).toISOString(),
});

export function reviewRoutes(db: Db) {
  const r = Router();

  r.get('/reviews', async (_req, res) => {
    const rows = (await db.query(`${SELECT} ORDER BY r.updated_at DESC LIMIT 20`)).rows;
    res.json({ items: rows.map(toDto) });
  });

  // Один отзыв на участника: повторная отправка заменяет прежний
  r.put('/reviews/me', requireAuth, async (req, res) => {
    const body = reviewSchema.safeParse(req.body);
    if (!body.success) throw new AppError(400, 'VALIDATION', body.error.issues.map((i) => i.message).join(' '));
    await db.query(
      `INSERT INTO reviews (user_id, stars, body) VALUES ($1,$2,$3)
       ON CONFLICT (user_id) DO UPDATE SET stars = $2, body = $3, updated_at = now()`,
      [req.user!.id, body.data.stars, body.data.text],
    );
    res.json({ review: toDto((await db.query(`${SELECT} WHERE r.user_id = $1`, [req.user!.id])).rows[0]) });
  });

  return r;
}
