// Русские подписи к статусам и ошибкам сервера
import { ERROR_MESSAGES_RU, TERMINAL_STATUSES } from "@mogg/shared";

const STATUS_TEXT = {
  PENDING: "Ждёт ответа",
  ACCEPTED: "Принято",
  DECLINED: "Отклонено",
  EXPIRED: "Время вышло",
  CONNECTING: "Подключение",
  ACTIVE: "Видеосвязь",
  RECONNECTING: "Переподключение",
  SCANNING: "Скан",
  EVALUATING: "Подсчёт",
  COMPLETED: "Завершена",
  COMPLETED_UNRANKED: "Завершена без рейтинга",
  CONNECT_FAILED: "Нет связи",
  CAMERA_ERROR: "Ошибка камеры",
  NO_VALID_SCAN: "Скан не засчитан",
  ABORTED: "Прервана",
  FAILED_PROCESSING: "Ошибка обработки",
};

// Подсказки сканера, которых нет среди кодов сервера
const HINT_TEXT = {
  FACE_TOO_FAR: "Лицо слишком далеко. Придвиньтесь к камере, примерно на 45 см.",
  FACE_TOO_CLOSE: "Лицо слишком близко. Немного отодвиньтесь от камеры.",
  LANDMARKS_INVALID: "Лицо не помещается в кадр. Сядьте по центру.",
  BLINK: "Глаза закрыты. Смотрите в камеру и старайтесь не моргать.",
  JAW_OPEN: "Закройте рот и расслабьте лицо.",
  PAGE_HIDDEN: "Окно дуэли закрыто другим окном. Откройте его, чтобы скан продолжился.",
};

export const statusText = (status) => STATUS_TEXT[status] ?? status;
export const errorText = (code) => HINT_TEXT[code] ?? ERROR_MESSAGES_RU[code] ?? "Скан не удался.";

// Дуэль закончилась (неважно, чем)
export const isOver = (duel) => TERMINAL_STATUSES.has(duel.status);
// Дуэль закончилась подсчётом очков
export const isScored = (duel) => duel.status === "COMPLETED" || duel.status === "COMPLETED_UNRANKED";
// Дуэль идёт прямо сейчас: в неё можно вернуться
export const isLive = (duel) => duel.status !== "PENDING" && !isOver(duel);
