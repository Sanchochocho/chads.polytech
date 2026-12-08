import type { RequestHandler } from 'express';
import { frontendOrigins } from '../config/env.js';
import { AppError } from './errors.js';

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
export const originGuard: RequestHandler = (req, _res, next) => {
  const origin = req.headers.origin;
  if (!safeMethods.has(req.method) && origin && !frontendOrigins.includes(origin)) {
    next(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Запрос с этого источника запрещён'));
    return;
  }
  next();
};

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.authUser) {
    next(new AppError(401, 'UNAUTHORIZED', 'Войдите в аккаунт, чтобы продолжить'));
    return;
  }
  next();
};
