import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import Camera from "../components/Camera.jsx";
import ScoringNote from "../components/ScoringNote.jsx";
import Video from "../components/Video.jsx";
import { rememberScannerChoice, wantsMockScanner } from "../battle/scanner.js";
import { errorText, isScored, statusText } from "../battle/texts.js";
import { useDuelRoom } from "../battle/useDuelRoom.js";
import { secondsLeft, useNow } from "../hooks/useNow.js";
import { reducedMotion } from "../settings3d.js";

export default function DuelRoom({ user, loading, config, openDialog }) {
  const { id } = useParams(); // номер дуэли из адреса: /duel/...
  const [params] = useSearchParams();
  rememberScannerChoice(params.get("scanner"));

  if (!user && !loading) {
    return (
      <section className="page container">
        <h1>Дуэль</h1>
        <p>Войдите, чтобы открыть свою дуэль.</p>
        <button className="button blue" onClick={() => openDialog("login")}>Войти</button>
      </section>
    );
  }
  if (!user || !config) return <section className="page container"><h1>Дуэль</h1></section>;

  // key: для другой дуэли создаётся новая комната с чистым состоянием
  return <Room key={id} duelId={id} user={user} config={config} />;
}

function Room({ duelId, user, config }) {
  const useMock = config.devMockScanner && wantsMockScanner();
  const room = useDuelRoom({ duelId, userId: user.id, useMock });
  const { duel, me, opponent, scan } = room;
  const now = useNow(500) + room.clockShift; // сроки дуэли считаем по часам сервера
  const scored = duel !== null && isScored(duel);
  const reveal = useReveal(duel, scored);

  if (!duel) {
    return (
      <section className="page container">
        <h1>Дуэль</h1>
        <p>{room.error || "Подключаемся…"}</p>
        {room.error && <Link className="button" to="/profile">К приглашениям</Link>}
      </section>
    );
  }

  // Результат участника для рамки камеры
  function getResult(participant) {
    if (!scored || reveal < 1) return "";
    if (duel.outcome === "DRAW") return "draw";
    return duel.winnerId === participant.userId ? "win" : "lose";
  }
  const getScore = (participant) => (scored ? Math.round(participant.finalScore * reveal) : null);

  const { title, text, details } = getStatus({ ...room, now, reveal });
  const progress = scan.phase === "scanning" ? scan.frames / 40 : ["sending", "done"].includes(scan.phase) || scored ? 1 : 0;

  return (
    <section className="page container">
      <h1>Дуэль</h1>
      <p className="gray">{me.username} против {opponent.username}</p>
      {useMock && <p className="error">Режим разработки: вместо скана лица работает заглушка со случайными числами.</p>}

      <div className="cameras">
        <Camera
          name="Вы"
          video={room.localStream && <Video stream={room.localStream} videoRef={room.localVideo} mirror />}
          scanning={scan.phase === "scanning" && room.live}
          guide={scan.phase === "placing" || scan.phase === "countdown"}
          score={getScore(me)}
          result={getResult(me)}
        />
        <Camera
          name={"Соперник: " + opponent.username}
          video={room.remoteStream && <Video stream={room.remoteStream} />}
          scanning={opponent.scanStatus === "SCANNING" && room.live}
          score={getScore(opponent)}
          result={getResult(opponent)}
        />
      </div>

      <div className="duel-status" role="status">
        <b>{title}</b>
        <span>{text}</span>
        <span className="gray">{details}</span>
      </div>

      <div className="progress">
        <i style={{ width: progress * 100 + "%" }}></i>
      </div>

      <div className="buttons duel-buttons">
        {room.canRetry && <button className="button blue" onClick={room.retryScan}>Повторить скан</button>}
        {room.live && <button className="button" onClick={room.leave}>Покинуть дуэль</button>}
        {!room.live && (
          <>
            <Link className="button blue" to="/leaders">Найти соперника</Link>
            <Link className="button" to={`/profile/${opponent.username}`}>Профиль соперника</Link>
          </>
        )}
      </div>

      {scored && reveal === 1 && scan.parts && <ScoreParts parts={scan.parts} />}
      {scored && (
        <p className="gray">
          Ничья при разнице до 2 очков включительно. Версии: {duel.versions.geometry}, {duel.versions.quality},{" "}
          {duel.versions.scoring}, {duel.versions.rating}.
        </p>
      )}
      <ScoringNote config={config} />
    </section>
  );
}

// Из чего сложились мои очки (каждая часть от 0 до 100). Видны только мне и только до обновления страницы.
function ScoreParts({ parts }) {
  const list = [
    ["Пропорции лица", parts.P],
    ["Глаза", parts.E],
    ["Наклон глаз", parts.C],
    ["Челюсть", parts.J],
    ["Симметрия", parts.S],
  ];
  return (
    <dl className="score-parts" aria-label="Из чего сложились ваши очки">
      {list.map(([name, value]) => (
        <div key={name}>
          <dt className="gray">{name}</dt>
          <dd>{Math.round(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

// Очки растут от 0 до итоговых за 1,5 секунды. Возвращает число от 0 до 1.
// Если открыли уже завершённую дуэль, сразу 1.
function useReveal(duel, scored) {
  const [sawLive, setSawLive] = useState(false);
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (duel && !scored) setSawLive(true);
  }, [duel, scored]);

  useEffect(() => {
    if (!scored || !sawLive) return;
    const start = performance.now();
    const timer = setInterval(() => {
      const part = Math.min(1, (performance.now() - start) / 1500);
      setValue(1 - (1 - part) ** 2); // сначала быстро, в конце медленно
      if (part === 1) clearInterval(timer);
    }, 50);
    return () => clearInterval(timer);
  }, [scored, sawLive]);

  return sawLive && !reducedMotion ? value : 1;
}

// Что написать под камерами: заголовок, пояснение и серые подробности
function getStatus({ duel, me, opponent, live, scan, cameraError, localStream, canRetry, now, reveal }) {
  const title = statusText(duel.status);

  if (isScored(duel)) {
    if (reveal < 1) return { title: "Результат", text: "Сервер посчитал Face Score…" };
    let text = "Вы победили.";
    if (duel.outcome === "DRAW") text = "Ничья.";
    else if (duel.winnerId !== me.userId) text = `Победил соперник: ${opponent.username}.`;
    return { title, text: `${text} Face Score: ${me.finalScore} и ${opponent.finalScore}.`, details: getEloText(duel, me) };
  }

  if (!live) {
    if (duel.status === "PENDING") return { title, text: "Соперник ещё не ответил на приглашение." };
    const reason = duel.errorCode ? errorText(duel.errorCode) : "";
    const wasStarted = !["DECLINED", "EXPIRED"].includes(duel.status);
    return { title, text: cameraError || reason, details: wasStarted ? "Elo не изменился: это не считается поражением." : "" };
  }

  if (duel.status === "RECONNECTING") {
    return { title, text: `Связь прервалась. Восстанавливаем, осталось ${secondsLeft(duel.deadlines.reconnect, now)} с.` };
  }

  if (duel.status === "CONNECTING") {
    if (!localStream) {
      const left = secondsLeft(duel.deadlines.camera, now);
      return { title, text: "Разрешите доступ к камере в браузере.", details: left !== null ? `Осталось ${left} с` : "" };
    }
    const left = secondsLeft(duel.deadlines.connect ?? duel.deadlines.camera, now);
    const opponentReady = ["CAMERA_READY", "PEER_CONNECTED"].includes(opponent.connectionStatus);
    return {
      title,
      text: opponentReady ? "Обе камеры готовы, устанавливаем видеосвязь." : "Ждём, пока соперник включит камеру.",
      details: left !== null ? `Осталось ${left} с` : "",
    };
  }

  if (canRetry) {
    return { title: "Нужен повтор", text: scan.code ? errorText(scan.code) : scan.text };
  }

  switch (scan.phase) {
    case "countdown":
      return { title, text: `Смотрите прямо в камеру. Скан через ${scan.number}…` };
    case "loading":
      return { title, text: "Загружаем модель для скана…" };
    case "placing":
      return {
        title: scan.retryReason ? "Вторая попытка" : title,
        text: scan.hint ? errorText(scan.hint) : "Отлично, замрите. Сейчас начнётся скан.",
        details: scan.retryReason
          ? `Первая не засчитана: ${errorText(scan.retryReason)}`
          : "Скан начнётся сам, когда лицо окажется в овале.",
      };
    case "scanning":
      return {
        title,
        text: scan.hint ? errorText(scan.hint) : "Идёт скан лица, не двигайтесь.",
        details: `Кадры ${scan.frames}/40, валидных: ${scan.validFrames}, нужно 24`,
      };
    case "sending":
      return { title, text: "Сервер проверяет измерения…" };
    case "done":
      return { title, text: "Ваш скан принят. Ждём соперника." };
    case "failed":
      return { title, text: scan.code ? errorText(scan.code) : scan.text };
    default:
      return { title, text: "Видеосвязь установлена." };
  }
}

function getEloText(duel, me) {
  if (me.ratingDelta !== null) {
    const sign = me.ratingDelta > 0 ? "+" : "";
    return `Elo: ${me.ratingBefore} → ${me.ratingAfter} (${sign}${me.ratingDelta})`;
  }
  if (duel.scoringMode !== "calibrated") return "Elo не изменился: шкалы оценки ещё не проверены на оценках людей.";
  return "Elo не изменился: с этим соперником уже было 3 рейтинговые дуэли за сутки.";
}
