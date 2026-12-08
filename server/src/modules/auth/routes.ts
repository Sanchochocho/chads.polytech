import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import type { Db } from '../../db/pool.js';
import { hashPassword, verifyPassword } from './password.js';
import { clearSessionCookie, setSessionCookie, signSession, requireAuth } from './session.js';
import { AppError, bad, conflict } from '../../errors.js';
import { getPublicUser } from '../users/repo.js';

// FR-01/FR-02: никнейм 3–24 символа [A-Za-z0-9_], email, пароль ≥ 8, группа (необязательно, ≤ 64)
export const registerSchema = z.object({
  username: z.string().trim().regex(/^[A-Za-z0-9_]{3,24}$/, 'Никнейм: 3–24 символа, латиница, цифры и _'),
  email: z.string().trim().toLowerCase().email('Некорректный email').max(254),
  password: z.string().min(8, 'Пароль не короче 8 символов').max(128),
  group: z.string().trim().max(64).optional().transform((v) => (v ? v : null)),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});

export function authRoutes(db: Db, opts: { rateLimit: boolean }) {
  const r = Router();
  const limiter = opts.rateLimit
    ? rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false })
    : (_req: any, _res: any, next: any) => next();

  r.post('/register', limiter, async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'VALIDATION', parsed.error.issues.map((i) => i.message).join('; '));
    const { username, email, password, group } = parsed.data;
    const dup = await db.query<{ email_taken: boolean; username_taken: boolean }>(
      `SELECT bool_or(lower(email) = lower($1)) AS email_taken, bool_or(lower(username) = lower($2)) AS username_taken
         FROM users WHERE lower(email) = lower($1) OR lower(username) = lower($2)`,
      [email, username],
    );
    if (dup.rows[0]?.email_taken) throw conflict('EMAIL_TAKEN', 'Email уже зарегистрирован');
    if (dup.rows[0]?.username_taken) throw conflict('USERNAME_TAKEN', 'Никнейм уже занят');
    const hash = await hashPassword(password);
    let id: string;
    try {
      const ins = await db.query<{ id: string }>(
        'INSERT INTO users (email, username, password_hash, group_name) VALUES ($1,$2,$3,$4) RETURNING id',
        [email, username, hash, group],
      );
      id = ins.rows[0].id;
    } catch (e: any) {
      if (e?.code === '23505') throw conflict('DUPLICATE', 'Email или никнейм уже заняты');
      throw e;
    }
    setSessionCookie(res, signSession({ id, username }));
    res.status(201).json({ user: await getPublicUser(db, id) });
  });

  r.post('/login', limiter, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) throw bad('VALIDATION', 'Введите email и пароль');
    const row = (await db.query('SELECT id, username, password_hash FROM users WHERE lower(email) = $1', [parsed.data.email])).rows[0];
    const ok = row ? await verifyPassword(parsed.data.password, row.password_hash) : false;
    if (!ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Неверный email или пароль');
    setSessionCookie(res, signSession({ id: row.id, username: row.username }));
    res.json({ user: await getPublicUser(db, row.id) });
  });

  r.post('/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  r.get('/me', requireAuth, async (req, res) => {
    const user = await getPublicUser(db, req.user!.id);
    if (!user) {
      clearSessionCookie(res);
      throw new AppError(401, 'UNAUTHORIZED', 'Сессия недействительна');
    }
    const priv = (await db.query('SELECT email, group_name, show_group FROM users WHERE id = $1', [req.user!.id])).rows[0];
    res.json({ user, email: priv.email, group: priv.group_name, showGroup: priv.show_group });
  });

  return r;
}
