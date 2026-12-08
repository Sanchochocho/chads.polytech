import { Router } from 'express';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { requireAuth } from '../auth/session.js';
import { AppError } from '../../errors.js';
import type { BattleService } from './service.js';
import type { Config } from '../../config.js';

const uuid = z.string().uuid();
const idParam = (v: unknown) => {
  const p = uuid.safeParse(v);
  if (!p.success) throw new AppError(404, 'NOT_FOUND', 'Батл не найден');
  return p.data;
};

export function battleRoutes(svc: BattleService, cfg: Config) {
  const r = Router();
  r.use(requireAuth);

  // Sequence step 1–2: POST /battles создаёт Battle(PENDING)
  r.post('/battles', async (req, res) => {
    const body = z.object({ opponentId: uuid }).safeParse(req.body);
    if (!body.success) throw new AppError(400, 'VALIDATION', 'opponentId обязателен');
    res.status(201).json({ battle: await svc.createInvite(req.user!.id, body.data.opponentId) });
  });

  r.get('/battles', async (req, res) => {
    const box = z.enum(['incoming', 'outgoing', 'all']).catch('all').parse(req.query.box);
    res.json({ items: await svc.list(req.user!.id, box) });
  });

  r.get('/battles/:id', async (req, res) => {
    res.json({ battle: await svc.get(req.user!.id, idParam(req.params.id)) });
  });

  r.post('/battles/:id/accept', async (req, res) => {
    res.json({ battle: await svc.accept(req.user!.id, idParam(req.params.id)) });
  });
  r.post('/battles/:id/decline', async (req, res) => {
    res.json({ battle: await svc.decline(req.user!.id, idParam(req.params.id)) });
  });
  r.post('/battles/:id/cancel', async (req, res) => {
    res.json({ battle: await svc.cancel(req.user!.id, idParam(req.params.id)) });
  });

  // Sequence step 6: room / ICE config. TURN — короткоживущие credentials (coturn REST API, HMAC-SHA1).
  r.get('/battles/:id/ice-config', async (req, res) => {
    const battle = await svc.get(req.user!.id, idParam(req.params.id));
    const iceServers: RTCIceServer[] = cfg.stunUrls.length ? [{ urls: cfg.stunUrls }] : [];
    if (cfg.turn.urls.length && cfg.turn.secret) {
      const username = `${Math.floor(Date.now() / 1000) + cfg.turn.ttlSec}:${req.user!.id}`;
      const credential = createHmac('sha1', cfg.turn.secret).update(username).digest('base64');
      iceServers.push({ urls: cfg.turn.urls, username, credential });
    }
    res.json({ battleId: battle.id, iceServers, ttlSec: cfg.turn.ttlSec });
  });

  return r;
}
