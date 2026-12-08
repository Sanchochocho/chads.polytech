import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@mogg/shared';

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
let socket: AppSocket | null = null;

export function getSocket(): AppSocket {
  if (!socket) socket = io({ withCredentials: true, transports: ['websocket', 'polling'] });
  return socket;
}

export function closeSocket() {
  socket?.close();
  socket = null;
}

/** emit с ack, превращённый в Promise. */
export function call<T = unknown>(event: keyof ClientToServerEvents, payload: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    (getSocket() as any).timeout(10_000).emit(event, payload, (err: unknown, res: any) => {
      if (err) return reject(new Error('Сервер не ответил'));
      if (res?.ok) resolve(res.data as T);
      else reject(Object.assign(new Error(res?.message ?? 'Ошибка'), { code: res?.code }));
    });
  });
}
