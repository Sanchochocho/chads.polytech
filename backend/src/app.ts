import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createRequire } from 'node:module';
import { rateLimit } from 'express-rate-limit';
import { frontendOrigins } from './config/env.js';
import { authenticate } from './middleware/authenticate.js';
import { originGuard } from './middleware/security.js';
import { errorHandler } from './middleware/errors.js';
import authRoutes from './modules/auth/routes.js';
import userRoutes from './modules/users/routes.js';
import battleRoutes from './modules/battles/routes.js';
import leaderboardRoutes from './modules/leaderboard/routes.js';

// pino-http exposes a CommonJS callable export. Load it through createRequire
// to avoid the NodeNext/TypeScript namespace-import typing mismatch.
const require = createRequire(import.meta.url);
const pinoHttp = require('pino-http') as (options: {
  redact: string[];
  level: 'debug' | 'info';
}) => express.RequestHandler;

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', process.env.NODE_ENV === 'production' ? 1 : false);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: frontendOrigins, credentials: true, methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'] }));
  app.use(pinoHttp({ redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers[set-cookie]'], level: process.env.NODE_ENV === 'development' ? 'debug' : 'info' }));
  app.use(express.json({ limit: '6mb', strict: true }));
  app.use(originGuard);
  app.use(authenticate);

  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'mogg-battle-api', time: new Date().toISOString() }));

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Слишком много попыток. Попробуйте позже.' } } });
  const searchLimiter = rateLimit({ windowMs: 60 * 1000, limit: 50, standardHeaders: 'draft-8', legacyHeaders: false });
  const actionLimiter = rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false });
  const frameLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 4, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: { code: 'FRAME_RATE_LIMITED', message: 'Слишком много попыток AI-оценки. Попробуйте позже.' } } });
  app.use('/api/v1/auth/register', authLimiter);
  app.use('/api/v1/auth/login', authLimiter);
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/users/search', searchLimiter);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/battles/invitations', (req, res, next) => req.method === 'POST' ? actionLimiter(req, res, next) : next());
  app.use('/api/v1/battles/:id/frames', frameLimiter);
  app.use('/api/v1/battles', battleRoutes);
  app.use('/api/v1/leaderboard', leaderboardRoutes);

  app.use((_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Маршрут не найден' } }));
  app.use(errorHandler);
  return app;
}
