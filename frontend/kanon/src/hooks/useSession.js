import { useEffect, useState } from "react";
import * as api from "../api/index.js";
import { closeSocket } from "../api/socket.js";

// Кто вошёл на сайт. Вход хранит сервер (cookie на 7 дней), поэтому обновление страницы его не сбрасывает.
export function useSession() {
  const [user, setUser] = useState(null); // null - никто не вошёл
  const [loading, setLoading] = useState(true); // ещё не знаем, вошёл ли человек
  const [config, setConfig] = useState(null); // настройки сервера: версии, режим оценки
  const [offline, setOffline] = useState(false); // сервер не отвечает

  async function refresh() {
    try {
      setUser(await api.getMe());
    } catch (error) {
      if (error.status !== 401) throw error;
      setUser(null); // 401 - не вошёл, это не ошибка
    }
  }

  // При открытии сайта. Если сервер ещё запускается, пробуем снова каждые 2 секунды.
  useEffect(() => {
    let timer;
    let closed = false;
    async function start() {
      try {
        const newConfig = await api.getConfig();
        await refresh();
        if (closed) return;
        setConfig(newConfig);
        setOffline(false);
        setLoading(false);
      } catch {
        if (closed) return;
        setOffline(true);
        timer = setTimeout(start, 2000);
      }
    }
    start();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, []);

  async function login(email, password) {
    await api.login(email, password);
    closeSocket(); // старое соединение могло быть открыто под другим именем
    await refresh();
  }

  async function register(form) {
    await api.register(form);
    closeSocket();
    await refresh();
  }

  async function logout() {
    await api.logout();
    closeSocket();
    setUser(null);
  }

  return { user, loading, config, offline, refresh, login, register, logout };
}
