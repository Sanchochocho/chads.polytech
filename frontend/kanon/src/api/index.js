// Все запросы сайта к серверу. Новая функция сервера добавляется сюда одной строкой,
// а страницы вызывают её и ничего не знают про адреса.
import { request } from "./client.js";

export { ApiError } from "./client.js";

// Ответ сервера превращаем в участника, с которым работают страницы
export function toPlayer(user) {
  return {
    id: user.id,
    place: user.rank,
    nick: user.username,
    elo: user.eloRating,
    wins: user.wins,
    losses: user.losses,
    draws: user.draws,
    duels: user.battlesCount, // все завершённые дуэли, даже без рейтинга
    group: user.group,
    photo: user.avatar?.photoUrl ?? null,
    model: user.avatar?.modelUrl ?? null,
    height: user.avatar?.height ?? 1.75, // рост модели в метрах
    eyes: user.avatar?.eyeHeight ?? 1.64, // высота глаз
  };
}

// ---------- аккаунт ----------

export async function getMe() {
  const data = await request("/auth/me");
  return { ...toPlayer(data.user), email: data.email, group: data.group, showGroup: data.showGroup };
}
export const login = (email, password) => request("/auth/login", { method: "POST", body: { email, password } });
export const register = (form) => request("/auth/register", { method: "POST", body: form });
export const logout = () => request("/auth/logout", { method: "POST" });
export const saveProfile = (changes) => request("/users/me", { method: "PATCH", body: changes });

// ---------- участники ----------

export async function getPlayers(offset = 0, limit = 50) {
  const data = await request(`/leaderboard?limit=${limit}&offset=${offset}`);
  return { players: data.items.map(toPlayer), total: data.total };
}
export async function getPlayer(nick) {
  const data = await request("/users/by-username/" + encodeURIComponent(nick));
  return toPlayer(data.user);
}
export async function searchPlayers(text) {
  const data = await request("/users/search?q=" + encodeURIComponent(text));
  return data.items.map(toPlayer);
}

// ---------- главная ----------

export const getConfig = () => request("/config");
export const getStats = () => request("/stats");
export const getReviews = async () => (await request("/reviews")).items;
export const saveReview = (stars, text) => request("/reviews/me", { method: "PUT", body: { stars, text } });

// ---------- дуэли ----------

export const getDuels = async () => (await request("/battles")).items;
export const inviteToDuel = async (opponentId) =>
  (await request("/battles", { method: "POST", body: { opponentId } })).battle;
// action: "accept" - принять, "decline" - отклонить, "cancel" - отменить своё приглашение
export const answerDuel = async (id, action) => (await request(`/battles/${id}/${action}`, { method: "POST" })).battle;
export const getIceServers = async (id) => (await request(`/battles/${id}/ice-config`)).iceServers;
