import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { env, frontendOrigins } from '../../config/env.js';
import { clearFrames } from '../ai-evaluation/transientFrames.js';
import { AppError } from '../../middleware/errors.js';
import { getCookieValue, resolveSession, SESSION_COOKIE } from '../auth/session.js';

let ioInstance: Server | null = null;
const awayTimers = new Map<string, ReturnType<typeof setTimeout>>();
const readyParticipants = new Map<string, Set<string>>();
const roomPrefix = 'battle:';

export function getIO() {
  if (!ioInstance) throw new Error('Socket.IO has not been initialized');
  return ioInstance;
}
export function emitToUser(userId: string, event: string, payload: unknown) {
  if (ioInstance) ioInstance.to(`user:${userId}`).emit(event, payload);
}

async function participantBattle(battleId: string, userId: string) {
  const battle = await prisma.battle.findUnique({ where: { id: battleId }, select: { id: true, challengerId: true, opponentId: true, status: true, invitationExpiresAt: true } });
  if (!battle) throw new AppError(404, 'BATTLE_NOT_FOUND', 'Батл не найден');
  if (battle.challengerId !== userId && battle.opponentId !== userId) throw new AppError(403, 'BATTLE_FORBIDDEN', 'Вы не являетесь участником этого батла');
  return battle;
}

function emitSocketError(socket: Socket, error: unknown) {
  const safe = error instanceof AppError ? { code: error.code, message: error.message } : { code: 'REALTIME_ERROR', message: 'Не удалось выполнить realtime-действие' };
  socket.emit('app:error', safe);
}

async function updateToCancelled(battleId: string, userId: string) {
  const battle = await prisma.battle.findUnique({ where: { id: battleId }, select: { id: true, status: true, challengerId: true, opponentId: true } });
  if (!battle || !['WAITING', 'ACTIVE'].includes(battle.status)) return;
  const updated = await prisma.battle.updateMany({ where: { id: battleId, status: { in: ['WAITING', 'ACTIVE'] } }, data: { status: 'CANCELLED', aiEnabled: false, completedAt: new Date() } });
  if (updated.count) {
    clearFrames(battleId);
    getIO().to(`${roomPrefix}${battleId}`).emit('battle:state_changed', { battleId, status: 'CANCELLED', reason: 'RECONNECT_TIMEOUT', absentUserId: userId });
  }
}

export function initializeRealtime(server: HttpServer) {
  const io = new Server(server, {
    cors: { origin: frontendOrigins, credentials: true },
    maxHttpBufferSize: 150_000,
    pingInterval: 25_000,
    pingTimeout: 20_000,
  });
  ioInstance = io;

  io.use(async (socket, next) => {
    try {
      const token = getCookieValue(socket.handshake.headers.cookie, SESSION_COOKIE);
      const session = await resolveSession(token);
      if (!session) { next(new Error('UNAUTHORIZED')); return; }
      socket.data.userId = session.user.id;
      socket.data.sessionId = session.sessionId;
      next();
    } catch {
      next(new Error('AUTHENTICATION_FAILED'));
    }
  });

  io.on('connection', (socket) => {
    const userId = String(socket.data.userId);
    socket.join(`user:${userId}`);

    socket.on('battle:join', async (raw: unknown) => {
      try {
        const { battleId } = z.object({ battleId: z.string().uuid() }).parse(raw);
        const battle = await participantBattle(battleId, userId);
        if (!['ACCEPTED', 'WAITING', 'ACTIVE', 'EVALUATING', 'COMPLETED', 'FAILED'].includes(battle.status)) {
          throw new AppError(409, 'BATTLE_NOT_READY', 'Батл ещё не принят или уже отменён');
        }
        const timerKey = `${battleId}:${userId}`;
        const timer = awayTimers.get(timerKey);
        if (timer) clearTimeout(timer);
        awayTimers.delete(timerKey);
        const room = `${roomPrefix}${battleId}`;
        await socket.join(room);
        if (battle.status === 'ACCEPTED') {
          await prisma.battle.updateMany({ where: { id: battleId, status: 'ACCEPTED' }, data: { status: 'WAITING' } });
        }
        const roomSockets = await io.in(room).fetchSockets();
        const participantIds = [...new Set(roomSockets.map((item) => String(item.data.userId)))];
        const latest = await prisma.battle.findUnique({ where: { id: battleId }, select: { status: true, challengerId: true, opponentId: true } });
        if (participantIds.includes(latest!.challengerId) && participantIds.includes(latest!.opponentId) && ['WAITING', 'ACCEPTED'].includes(latest!.status)) {
          await prisma.battle.update({ where: { id: battleId }, data: { status: 'ACTIVE', startedAt: new Date() } });
          io.to(room).emit('battle:state_changed', { battleId, status: 'ACTIVE' });
        } else if (latest?.status === 'WAITING' || latest?.status === 'ACCEPTED') {
          io.to(room).emit('battle:state_changed', { battleId, status: 'WAITING' });
        }
        io.to(room).emit('battle:participant_joined', { battleId, userId, participantCount: participantIds.length });
        const readyUserIds = [...(readyParticipants.get(battleId) ?? new Set<string>())];
        socket.emit('battle:joined', { battleId, participantCount: participantIds.length, readyUserIds });
      } catch (error) { emitSocketError(socket, error); }
    });

    socket.on('battle:ready', async (raw: unknown) => {
      try {
        const { battleId } = z.object({ battleId: z.string().uuid() }).parse(raw);
        await participantBattle(battleId, userId);
        const room = `${roomPrefix}${battleId}`;
        if (!socket.rooms.has(room)) throw new AppError(403, 'NOT_IN_ROOM', 'Сначала войдите в комнату батла');
        const ready = readyParticipants.get(battleId) ?? new Set<string>();
        ready.add(userId);
        readyParticipants.set(battleId, ready);
        io.to(room).emit('battle:ready', { battleId, userId, readyUserIds: [...ready] });
      } catch (error) { emitSocketError(socket, error); }
    });

    socket.on('battle:leave', async (raw: unknown) => {
      try {
        const { battleId } = z.object({ battleId: z.string().uuid() }).parse(raw);
        const battle = await participantBattle(battleId, userId);
        const room = `${roomPrefix}${battleId}`;
        await socket.leave(room);
        const remaining = await io.in(room).fetchSockets();
        const sameUserStillConnected = remaining.some((item) => String(item.data.userId) === userId);
        if (!sameUserStillConnected) {
          const ready = readyParticipants.get(battleId);
          ready?.delete(userId);
          if (ready?.size === 0) readyParticipants.delete(battleId);
          socket.to(room).emit('battle:participant_left', { battleId, userId });
        }
        if (!sameUserStillConnected && ['WAITING', 'ACTIVE'].includes(battle.status)) {
          const timerKey = `${battleId}:${userId}`;
          const previous = awayTimers.get(timerKey);
          if (previous) clearTimeout(previous);
          const timer = setTimeout(() => { awayTimers.delete(timerKey); void updateToCancelled(battleId, userId).catch(() => undefined); }, 60_000);
          awayTimers.set(timerKey, timer);
        }
      } catch (error) { emitSocketError(socket, error); }
    });

    for (const eventName of ['webrtc:offer', 'webrtc:answer', 'webrtc:ice-candidate'] as const) {
      socket.on(eventName, async (raw: unknown) => {
        try {
          const eventSchema = z.object({ battleId: z.string().uuid(), payload: z.unknown() });
          const { battleId, payload } = eventSchema.parse(raw);
          await participantBattle(battleId, userId);
          if (JSON.stringify(payload).length > 120_000) throw new AppError(413, 'SIGNAL_TOO_LARGE', 'Сигнальное сообщение слишком большое');
          const room = `${roomPrefix}${battleId}`;
          if (!socket.rooms.has(room)) throw new AppError(403, 'NOT_IN_ROOM', 'Сначала войдите в комнату батла');
          socket.to(room).emit(eventName, { battleId, fromUserId: userId, payload });
        } catch (error) { emitSocketError(socket, error); }
      });
    }

    socket.on('disconnecting', async () => {
      const roomsAtDisconnect = [...socket.rooms].filter((room) => room.startsWith(roomPrefix));
      for (const room of roomsAtDisconnect) {
        const battleId = room.slice(roomPrefix.length);
        // Wait until Socket.IO has removed this socket from the room before checking remaining presence.
        setTimeout(async () => {
          const remaining = await io.in(room).fetchSockets().catch(() => []);
          const hasThisUser = remaining.some((item) => String(item.data.userId) === userId);
          if (hasThisUser) return;
          const ready = readyParticipants.get(battleId);
          ready?.delete(userId);
          if (ready?.size === 0) readyParticipants.delete(battleId);
          io.to(room).emit('battle:participant_left', { battleId, userId });
          const timerKey = `${battleId}:${userId}`;
          const previous = awayTimers.get(timerKey);
          if (previous) clearTimeout(previous);
          const timer = setTimeout(() => { awayTimers.delete(timerKey); void updateToCancelled(battleId, userId).catch(() => undefined); }, 60_000);
          awayTimers.set(timerKey, timer);
        }, 100);
      }
    });
  });

  return io;
}

export function getIceServers() {
  const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [{ urls: env.STUN_URL }];
  if (env.TURN_URL) iceServers.push({ urls: env.TURN_URL, username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL });
  return iceServers;
}
