import { createHmac, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { prisma } from '../../config/prisma.js';
import { env, secureCookie } from '../../config/env.js';

export const SESSION_COOKIE = 'mb_session';
export const hashToken = (token: string) => createHmac('sha256', env.SESSION_SECRET).update(token).digest('hex');

export function getCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const item = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : null;
}

export function setSessionCookie(res: Response, token: string) {
  const maxAge = env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: secureCookie,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
    maxAge,
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: env.COOKIE_SAME_SITE, secure: secureCookie, path: '/' });
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const session = await prisma.session.create({ data: { tokenHash: hashToken(token), userId, expiresAt } });
  return { token, sessionId: session.id };
}

export async function resolveSession(token: string | null) {
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { id: true, username: true, email: true, isAdultConfirmed: true } } },
  });
  if (!session) return null;
  if (session.expiresAt <= new Date()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  return { sessionId: session.id, user: session.user };
}

export async function sessionFromRequest(req: Request) {
  return resolveSession(getCookieValue(req.headers.cookie, SESSION_COOKIE));
}
