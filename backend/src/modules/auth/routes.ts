import { Router } from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError, asyncHandler } from '../../middleware/errors.js';
import { requireAuth } from '../../middleware/security.js';
import { clearSessionCookie, createSession, setSessionCookie } from './session.js';

const router = Router();
const registerSchema = z.object({
  username: z.string().trim().min(3).max(24).regex(/^[\p{L}\p{N}_-]+$/u, 'Недопустимые символы в никнейме'),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(128),
  group_name: z.string().trim().min(1).max(80),
});
const loginSchema = z.object({ email: z.string().trim().email().max(254), password: z.string().min(1).max(128) });

function safeUser(user: { id: string; username: string; email: string; groupName: string; avatarUrl: string | null; rating: number; isAdultConfirmed: boolean; createdAt: Date }) {
  return { id: user.id, username: user.username, email: user.email, group_name: user.groupName, avatar_url: user.avatarUrl, rating: user.rating, is_adult_confirmed: user.isAdultConfirmed, created_at: user.createdAt.toISOString() };
}

router.post('/register', asyncHandler(async (req, res) => {
  const body = registerSchema.parse(req.body);
  const email = body.email.toLowerCase();
  const existing = await prisma.user.findFirst({ where: { OR: [{ email }, { username: body.username }] }, select: { id: true } });
  if (existing) throw new AppError(409, 'ACCOUNT_CONFLICT', 'Никнейм или email уже используется');
  const passwordHash = await argon2.hash(body.password, { type: argon2.argon2id });
  const user = await prisma.user.create({
    data: { username: body.username, email, passwordHash, groupName: body.group_name },
    select: { id: true, username: true, email: true, groupName: true, avatarUrl: true, rating: true, isAdultConfirmed: true, createdAt: true },
  });
  const session = await createSession(user.id);
  setSessionCookie(res, session.token);
  res.status(201).json({ user: safeUser(user) });
}));

router.post('/login', asyncHandler(async (req, res) => {
  const body = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
  const matches = user ? await argon2.verify(user.passwordHash, body.password).catch(() => false) : false;
  if (!user || !matches) throw new AppError(401, 'INVALID_CREDENTIALS', 'Неверный email или пароль');
  const session = await createSession(user.id);
  setSessionCookie(res, session.token);
  res.json({ user: safeUser(user) });
}));

router.post('/logout', requireAuth, asyncHandler(async (req, res) => {
  if (req.authSessionId) await prisma.session.delete({ where: { id: req.authSessionId } }).catch(() => undefined);
  clearSessionCookie(res);
  res.json({ ok: true });
}));

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.authUser!.id } });
  if (!user) throw new AppError(401, 'UNAUTHORIZED', 'Сессия больше не действительна');
  res.json({ user: safeUser(user) });
}));

export default router;
