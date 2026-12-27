// Постоянное соединение с сервером: приглашения, ход дуэли и настройка видеосвязи приходят сразу.
import { io } from "socket.io-client";

let socket = null;

export function getSocket() {
  if (!socket) socket = io({ transports: ["websocket", "polling"] });
  return socket;
}

export function closeSocket() {
  socket?.close();
  socket = null;
}

// Отправить событие и дождаться ответа сервера
export function send(event, data) {
  return new Promise((resolve, reject) => {
    getSocket()
      .timeout(10000)
      .emit(event, data, (error, answer) => {
        if (error) reject(new Error("Сервер не ответил"));
        else if (answer?.ok) resolve(answer.data);
        else reject(Object.assign(new Error(answer?.message ?? "Ошибка"), { code: answer?.code }));
      });
  });
}
