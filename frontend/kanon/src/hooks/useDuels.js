import { useEffect, useRef, useState } from "react";
import * as api from "../api/index.js";
import { getSocket } from "../api/socket.js";

// Мои дуэли и приглашения. Сервер сам присылает изменения, обновлять страницу не нужно.
// onStarted(duel) вызывается, когда соперник принял моё приглашение.
export function useDuels(user, onStarted) {
  const [duels, setDuels] = useState([]); // от новых к старым
  const [newInvite, setNewInvite] = useState(null); // приглашение для всплывающего окна
  const opened = useRef(new Set()); // дуэли, в которые уже перешли
  const onStartedRef = useRef(onStarted);
  onStartedRef.current = onStarted;

  const userId = user?.id;

  function save(duel) {
    setDuels((list) =>
      [duel, ...list.filter((item) => item.id !== duel.id)].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    );
    // на приглашение ответили или его время вышло: окно больше не нужно
    if (duel.status !== "PENDING") setNewInvite((invite) => (invite?.id === duel.id ? null : invite));
  }

  useEffect(() => {
    if (!userId) return;
    const socket = getSocket();
    let closed = false; // вышли или сменили аккаунт, пока ждали ответ

    // Загружаем список при каждом подключении: пока связи не было, что-то могло измениться
    function load() {
      api.getDuels().then((list) => {
        if (closed) return;
        setDuels(list);
        // приглашение могло прийти, пока страница открывалась
        const missed = list.find(
          (duel) =>
            duel.status === "PENDING" &&
            Date.parse(duel.inviteExpiresAt) > Date.now() &&
            duel.participants.some((item) => item.userId === userId && item.role === "opponent")
        );
        if (missed) setNewInvite(missed);
      }, () => {});
    }
    function handleUpdate(duel) {
      save(duel);
      const iInvited = duel.participants.some((item) => item.userId === userId && item.role === "challenger");
      if (iInvited && duel.status === "CONNECTING" && !opened.current.has(duel.id)) {
        opened.current.add(duel.id);
        onStartedRef.current(duel);
      }
    }

    socket.on("connect", load);
    socket.on("battle:update", handleUpdate);
    socket.on("invite:new", setNewInvite);
    load();
    return () => {
      closed = true;
      socket.off("connect", load);
      socket.off("battle:update", handleUpdate);
      socket.off("invite:new", setNewInvite);
      setDuels([]);
      setNewInvite(null);
    };
  }, [userId]);

  async function invite(player) {
    save(await api.inviteToDuel(player.id));
  }

  // action: "accept", "decline" или "cancel". Возвращает дуэль после ответа.
  async function answer(duel, action) {
    const updated = await api.answerDuel(duel.id, action);
    save(updated);
    return updated;
  }

  return { duels, newInvite, hideInvite: () => setNewInvite(null), invite, answer };
}

// Соперник в дуэли
export function getOpponent(duel, userId) {
  return duel.participants.find((item) => item.userId !== userId);
}
