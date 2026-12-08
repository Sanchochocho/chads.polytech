import { io, type Socket } from 'socket.io-client';
let socket: Socket | null = null;
export function connectSocket() {
  if (!socket) socket = io(import.meta.env.VITE_SOCKET_URL || 'http://localhost:3000', { withCredentials: true, transports: ['websocket', 'polling'] });
  if (!socket.connected) socket.connect();
  return socket;
}
export function getSocket() { return socket; }
export function disconnectSocket() { socket?.disconnect(); socket = null; }
