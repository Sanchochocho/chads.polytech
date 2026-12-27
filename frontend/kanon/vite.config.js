import { createLogger, defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Сервер проекта. Сайт обращается к нему по адресам /api и /socket.io на своём же порту.
const server = process.env.API_URL ?? "http://localhost:3001";

// Пока сервер запускается, открытая вкладка сайта уже шлёт запросы, и Vite печатает по каждому длинную ошибку.
// Сайт сам подключится, когда сервер ответит, поэтому вместо них одна понятная строка.
const logger = createLogger();
const printError = logger.error;
let warned = false;
logger.error = (message, options) => {
  if (!/proxy (socket )?error/.test(message) || !/ECONNREFUSED|ECONNRESET|ECONNABORTED|EPIPE/.test(message)) {
    return printError(message, options);
  }
  if (!warned) logger.info("Сайт ждёт сервер и подключится сам.");
  warned = true;
};

export default defineConfig({
  customLogger: logger,
  clearScreen: false, // не стирать сообщения сервера в общем окне
  plugins: [react()],
  resolve: {
    // Две копии React или Three.js на одной странице ломают хуки и 3D
    dedupe: ["react", "react-dom", "three"],
  },
  server: {
    port: 5173,
    strictPort: true, // сервер разрешает запросы только с этого порта
    proxy: {
      "/api": server,
      "/socket.io": { target: server, ws: true },
    },
  },
  optimizeDeps: { exclude: ["@mediapipe/tasks-vision"] },
});
