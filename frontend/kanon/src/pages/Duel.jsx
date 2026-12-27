import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Camera from "../components/Camera.jsx";
import ScoringNote from "../components/ScoringNote.jsx";
import Video from "../components/Video.jsx";
import { openCamera, stopStream } from "../battle/camera.js";
import { isLive } from "../battle/texts.js";
import { getOpponent } from "../hooks/useDuels.js";

// Страница перед дуэлью: проверить камеру и найти соперника. Сама дуэль проходит в DuelRoom.jsx.
export default function Duel({ user, duels, config, openDialog }) {
  const [stream, setStream] = useState(null); // видео с камеры
  const [error, setError] = useState("");

  // При уходе со страницы выключаем камеру
  useEffect(() => () => stopStream(stream), [stream]);

  async function toggleCamera() {
    if (stream) {
      setStream(null);
      return;
    }
    try {
      setStream(await openCamera({ audio: false }));
      setError("");
    } catch (cameraError) {
      setError(cameraError.message);
    }
  }

  const liveDuel = duels.find(isLive);

  let title = "Готово к дуэли";
  let text = "Выберите соперника и отправьте приглашение. Когда его примут, дуэль откроется сама.";
  if (!user) {
    title = "Нужен вход";
    text = "Войдите, чтобы приглашать соперников. Камеру можно проверить и без входа.";
  } else if (liveDuel) {
    title = "Дуэль уже идёт";
    text = `Соперник: ${getOpponent(liveDuel, user.id).username}. Вернитесь, пока не вышло время.`;
  }

  return (
    <section className="page container">
      <h1>Дуэль</h1>
      <p className="gray">
        Две камеры, скан 4 секунды при 10 кадрах в секунду, нужно минимум 24 валидных кадра из 40.
      </p>

      <div className="cameras">
        <Camera name="Вы" video={stream && <Video stream={stream} mirror />} />
        <Camera name="Соперник" />
      </div>

      <div className="duel-status" role="status">
        <b>{title}</b>
        <span>{text}</span>
      </div>
      {error && <div className="error" role="alert">{error}</div>}

      <div className="buttons duel-buttons">
        <button className="button" onClick={toggleCamera}>{stream ? "Выключить камеру" : "Проверить камеру"}</button>
        {!user && <button className="button blue" onClick={() => openDialog("login")}>Войти</button>}
        {liveDuel && <Link className="button blue" to={`/duel/${liveDuel.id}`}>Вернуться в дуэль</Link>}
        {user && !liveDuel && <Link className="button blue" to="/leaders">Найти соперника</Link>}
      </div>

      <ScoringNote config={config} />
    </section>
  );
}
