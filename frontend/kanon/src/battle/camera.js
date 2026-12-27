import { errorText } from "./texts.js";

function cameraError(code, message) {
  return Object.assign(new Error(message), { code });
}

// Включает камеру. Ошибка приходит с готовым русским текстом и кодом для сервера.
export async function openCamera({ audio }) {
  if (!navigator.mediaDevices) {
    throw cameraError("CAMERA_TIMEOUT", "Браузер разрешает камеру только на http://localhost или по HTTPS.");
  }
  const video = { width: { ideal: 1280 }, height: { ideal: 720 } };
  const isDenied = (error) => error.name === "NotAllowedError" || error.name === "SecurityError";
  try {
    try {
      return await navigator.mediaDevices.getUserMedia({ video, audio });
    } catch (error) {
      if (!audio || isDenied(error)) throw error;
      return await navigator.mediaDevices.getUserMedia({ video }); // нет микрофона: связь без звука
    }
  } catch (error) {
    if (isDenied(error)) throw cameraError("CAMERA_PERMISSION_DENIED", errorText("CAMERA_PERMISSION_DENIED"));
    if (error.name === "NotFoundError") throw cameraError("CAMERA_TIMEOUT", "Камера не найдена. Подключите её и обновите страницу.");
    throw cameraError("CAMERA_TIMEOUT", "Камера недоступна. Возможно, её использует другая программа.");
  }
}

export function stopStream(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}
