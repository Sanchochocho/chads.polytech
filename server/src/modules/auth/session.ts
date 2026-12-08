import jwt from 'jsonwebtoken';
import { parseCookie } from 'cookie';
import type { Request, Response, NextFunction } from 'express';
import { config } from '../../config.js';
import { AppError } from '../../errors.js';

export const SESSION_COOKIE = 'mogg_session';

export interface AuthUser { id: string; username: string }

export function signSession(u: AuthUser): string {
  return jwt.sign({ sub: u.id, username: u.username }, config.jwtSecret, { expiresIn: config.sessionTtlSec, algorithm: 'HS256' });
}

export function verifySession(token: string | undefined): AuthUser | null {
  if (!token) return null;
  try {
    const p = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }) as jwt.JwtPayload;
    if (typeof p.sub !== 'string') return null;
    return { id: p.sub, username: String(p.username) };
  } catch {
    return null;
  }
}

export function userFromCookieHeader(header: string | undefined): AuthUser | null {
  if (!header) return null;
  return verifySession(parseCookie(header)[SESSION_COOKIE]);
}

export function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: config.sessionTtlSec * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

declare module 'express-serve-static-core' {
  interface Request { user?: AuthUser }
}

export function attachUser(req: Request, _res: Response, next: NextFunction) {
  req.user = verifySession(req.cookies?.[SESSION_COOKIE]) ?? undefined;
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new AppError(401, 'UNAUTHORIZED', 'Требуется вход'));
  next();
}
