import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import { ERROR_CODES, type ClientToServerEvents, type ServerToClientEvents, type BattleDto } from '@mogg/shared';
import { userFromCookieHeader, type AuthUser } from '../modules/auth/session.js';
import type { BattleService, Notifier } from '../modules/battles/service.js';
import { AppError } from '../errors.js';
import { isDbUnavailable } from '../db/pool.js';

type IO = Server<ClientToServerEvents, ServerToClientEvents>;
type S = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, { user: AuthUser; battles: Set<string> }>;

const userRoom = (id: string) => `user:${id}`;
const battleUserRoom = (battleId: string, userId: string) => `battle:${battleId}:${userId}`;
const uuid = z.string().uuid();
const errCode = z.enum(ERROR_CODES);

export function createIo(http: HttpServer, corsOrigin: string): IO {
  return new Server<ClientToServerEvents, ServerToClientEvents>(http, {
    cors: { origin: corsOrigin, credentials: true },
    maxHttpBufferSize: 64 * 1024, // signaling/feature vector — маленькие сообщения
  });
}

/** Сколько участников сейчас на сайте (несколько вкладок одного человека считаются один раз). */
export function onlineCount(io: IO): number {
  let n = 0;
  for (const room of io.sockets.adapter.rooms.keys()) if (room.startsWith('user:')) n += 1;
  return n;
}

export function socketNotifier(io: IO): Notifier {
  return {
    battleUpdated(dto: BattleDto) {
      for (const p of dto.participants) io.to(userRoom(p.userId)).emit('battle:update', dto);
    },
    inviteCreated(dto: BattleDto) {
      const opp = dto.participants.find((p) => p.role === 'opponent');
      if (opp) io.to(userRoom(opp.userId)).emit('invite:new', dto);
    },
  };
}

function toAck(e: unknown) {
  if (e instanceof AppError) return { ok: false as const, code: e.code, message: e.message };
  if (isDbUnavailable(e)) return { ok: false as const, code: 'DB_UNAVAILABLE', message: 'База данных временно недоступна' };
  console.error(e);
  return { ok: false as const, code: 'INTERNAL', message: 'Внутренняя ошибка' };
}

export function attachSocketHandlers(io: IO, svc: BattleService) {
  // Аутентификация по httpOnly cookie сессии (NFR-07: авторизация на каждом событии)
  io.use((socket, next) => {
    const user = userFromCookieHeader(socket.handshake.headers.cookie);
    if (!user) return next(new Error('UNAUTHORIZED'));
    socket.data.user = user;
    socket.data.battles = new Set();
    next();
  });

  io.on('connection', (raw) => {
    const socket = raw as S;
    const user = socket.data.user;
    socket.join(userRoom(user.id));

    const dbg = process.env.DEBUG_EVENTS === '1';
    socket.onAny((ev, m) => {
      if (dbg && ev !== 'rtc:signal') console.log(new Date().toISOString().slice(17, 23), user.username, socket.id.slice(0, 4), ev, JSON.stringify(m).slice(0, 80));
    });
    if (dbg) socket.on('disconnect', (r) => console.log(new Date().toISOString().slice(17, 23), user.username, socket.id.slice(0, 4), 'DISCONNECT', r));
    const handle = <T>(fn: () => Promise<T>, ack?: (r: any) => void) => {
      fn()
        .then((data) => ack?.({ ok: true, data }))
        .catch((e) => ack?.(toAck(e)));
    };
    const bid = (m: any) => {
      const p = uuid.safeParse(m?.battleId);
      if (!p.success) throw new AppError(400, 'VALIDATION', 'battleId обязателен');
      return p.data;
    };

    socket.on('battle:join', (m, ack) =>
      handle(async () => {
        const id = bid(m);
        const dto = await svc.join(user.id, id);
        socket.data.battles.add(id);
        await socket.join(battleUserRoom(id, user.id));
        return dto;
      }, ack),
    );

    socket.on('battle:camera-ready', (m, ack) => handle(() => svc.cameraReady(user.id, bid(m)).then(() => undefined), ack));
    socket.on('battle:camera-error', (m, ack) =>
      handle(() => svc.cameraError(user.id, bid(m), errCode.catch('CAMERA_PERMISSION_DENIED').parse(m?.code)).then(() => undefined), ack),
    );
    socket.on('battle:peer-state', (m, ack) =>
      handle(() => svc.peerState(user.id, bid(m), z.enum(['connected', 'disconnected']).parse(m?.state)).then(() => undefined), ack),
    );
    socket.on('battle:leave', (m, ack) => handle(() => svc.leave(user.id, bid(m)).then(() => undefined), ack));

    socket.on('scan:request-nonce', (m, ack) => handle(() => svc.requestNonce(user.id, bid(m)), ack));
    socket.on('scan:failed', (m, ack) =>
      handle(() => svc.scanFailed(user.id, bid(m), errCode.catch('INSUFFICIENT_FRAMES').parse(m?.code)).then(() => undefined), ack),
    );
    socket.on('scan:submit', (m, ack) =>
      handle(async () => {
        const r = await svc.submitVector(user.id, m);
        if (!r.accepted) throw new AppError(400, r.code!, r.message!);
        return undefined;
      }, ack),
    );

    // Sequence step 7: signaling relay только между участниками батла, без media через API
    socket.on('rtc:signal', (m, ack) =>
      handle(async () => {
        const id = bid(m);
        if (!socket.data.battles.has(id)) throw new AppError(403, 'NOT_PARTICIPANT', 'Сначала войдите в комнату');
        const data = m?.data;
        const ok =
          data &&
          ((data.type === 'offer' || data.type === 'answer') && typeof data.sdp === 'string' && data.sdp.length < 20_000) ||
          (data?.type === 'ice' && typeof data.candidate === 'object');
        if (!ok) throw new AppError(400, 'VALIDATION', 'Некорректное signaling-сообщение');
        const st = await svc.status(id);
        if (!st || !['CONNECTING', 'ACTIVE', 'RECONNECTING', 'SCANNING', 'EVALUATING'].includes(st))
          throw new AppError(409, 'INVALID_STATE', 'Signaling недоступен в текущем состоянии');
        const other = (await svc.participants(id)).find((u) => u !== user.id);
        if (other) io.to(battleUserRoom(id, other)).emit('rtc:signal', { battleId: id, from: user.id, data });
      }, ack),
    );

    socket.on('disconnect', () => {
      // Если у пользователя не осталось сокетов в комнате батла → reconnect grace 20 с
      for (const id of socket.data.battles) {
        const room = io.sockets.adapter.rooms.get(battleUserRoom(id, user.id));
        if (!room || room.size === 0) svc.peerState(user.id, id, 'disconnected').catch(() => {});
      }
    });
  });
}
