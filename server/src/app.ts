import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer } from 'node:http';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Config } from './config.js';
import { isDbUnavailable, type Db } from './db/pool.js';
import { AppError } from './errors.js';
import { attachUser } from './modules/auth/session.js';
import { authRoutes } from './modules/auth/routes.js';
import { userRoutes } from './modules/users/routes.js';
import { battleRoutes } from './modules/battles/routes.js';
import { reviewRoutes } from './modules/reviews/routes.js';
import { statsRoutes } from './modules/stats/routes.js';
import { BattleService } from './modules/battles/service.js';
import { createScoringEngine, type ServerScoringEngine } from './modules/scoring/engine.js';
import { attachSocketHandlers, createIo, onlineCount, socketNotifier } from './realtime/socket.js';

export function createApp(cfg: Config, db: Db, opts: { scoring?: ServerScoringEngine; rateLimit?: boolean; now?: () => number } = {}) {
  const app = express();
  const http = createServer(app);
  const io = createIo(http, cfg.corsOrigin);
  const scoring = opts.scoring ?? createScoringEngine();
  const svc = new BattleService(db, scoring, socketNotifier(io), {
    devApplyEloWithMockScoring: cfg.devApplyEloWithMockScoring,
    acceptedModelHashes: cfg.acceptedModelHashes,
    now: opts.now,
  });

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());
  app.use(attachUser);

  app.get('/api/health', async (_req, res) => {
    await db.query('SELECT 1');
    res.json({ ok: true });
  });
  app.get('/api/config', (_req, res) =>
    res.json({
      versions: { ...cfg.versions, scoring: scoring.version },
      scoringMode: scoring.mode,
      eloEnabled: svc.eloEnabled,
      devMockScanner: cfg.devAllowMockScanner,
    }),
  );
  app.use('/api/auth', authRoutes(db, { rateLimit: opts.rateLimit ?? true }));
  app.use('/api', userRoutes(db));
  app.use('/api', reviewRoutes(db));
  app.use('/api', statsRoutes(db, () => onlineCount(io)));
  // battleRoutes требует входа для всех путей ниже, поэтому подключается последним
  app.use('/api', battleRoutes(svc, cfg));

  app.use((_req, _res, next) => next(new AppError(404, 'NOT_FOUND', 'Не найдено')));
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) return res.status(err.status).json({ code: err.code, message: err.message });
    if ((err as any)?.type === 'entity.parse.failed') return res.status(400).json({ code: 'VALIDATION', message: 'Некорректный JSON' });
    if (isDbUnavailable(err)) return res.status(503).json({ code: 'DB_UNAVAILABLE', message: 'База данных временно недоступна. Попробуйте через минуту.' });
    console.error(err);
    res.status(500).json({ code: 'INTERNAL', message: 'Внутренняя ошибка' });
  });

  attachSocketHandlers(io, svc);

  let timer: NodeJS.Timeout | null = null;
  return {
    app,
    http,
    io,
    svc,
    startSweeper(intervalMs = cfg.sweepIntervalMs) {
      let running = false;
      timer = setInterval(async () => {
        if (running) return;
        running = true;
        try {
          await svc.sweep();
        } catch (e) {
          // База могла пропасть на время: следующий проход попробует снова
          if (!isDbUnavailable(e)) console.error('sweep error', e);
        } finally {
          running = false;
        }
      }, intervalMs);
    },
    async close() {
      if (timer) clearInterval(timer);
      io.close();
      await new Promise<void>((r) => http.close(() => r()));
    },
  };
}
