// Один запрос к серверу. Все адреса начинаются с /api, вход хранится в cookie.

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status; // 0 - сервер не ответил
    this.code = code;
  }
}

export async function request(path, { method = "GET", body } = {}) {
  let response;
  try {
    response = await fetch("/api" + path, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "OFFLINE", "Сервер не отвечает. Проверьте, что он запущен.");
  }

  const data = await response.json().catch(() => null);
  if (response.ok && data) return data;
  if (response.status === 429) throw new ApiError(429, "TOO_MANY", "Слишком много попыток. Подождите 15 минут.");
  // без кода ошибки отвечает не наш сервер, а прокси Vite: значит, сервер выключен
  if (!data?.code) throw new ApiError(0, "OFFLINE", "Сервер не отвечает. Проверьте, что он запущен.");
  throw new ApiError(response.status, data.code, data.message);
}
