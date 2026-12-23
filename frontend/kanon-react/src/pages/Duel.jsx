import { useEffect, useRef, useState } from "react";
import Camera from "../components/Camera.jsx";

// Пауза: await wait(1000) ждёт одну секунду
function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

// Случайная оценка одного признака лица, от 48 до 95
function randomPoint() {
  return 48 + Math.random() * 47;
}

// Face Score из пяти признаков. Пока оценка случайная, позже её будет считать сервер.
function randomScore() {
  const score =
    randomPoint() * 0.2 + randomPoint() * 0.25 + randomPoint() * 0.15 + randomPoint() * 0.2 + randomPoint() * 0.2;
  return Math.round(score);
}

export default function Duel({ players }) {
  const [status, setStatus] = useState("READY");
  const [text, setText] = useState("Нажмите «Сравнить», чтобы запустить скан.");
  const [opponent, setOpponent] = useState("Соперник");
  const [busy, setBusy] = useState(false); // идёт ли дуэль
  const [frame, setFrame] = useState(0); // номер кадра от 0 до 40
  const [frameText, setFrameText] = useState("");
  const [scores, setScores] = useState([null, null]); // очки: [мои, соперника]
  const [results, setResults] = useState(["", ""]); // исход: "win", "lose" или "draw"
  const [failed, setFailed] = useState(false); // была ли уже неудачная попытка
  const [stream, setStream] = useState(null); // видео с камеры

  const video = useRef(null);
  const scanning = status === "SCANNING";

  // Показываем видео с камеры, а при уходе со страницы выключаем камеру
  useEffect(() => {
    if (!stream) return;
    video.current.srcObject = stream;
    return () => stream.getTracks().forEach((track) => track.stop());
  }, [stream]);

  function show(newStatus, newText) {
    setStatus(newStatus);
    setText(newText);
  }

  async function turnOnCamera() {
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({ video: true });
      setStream(newStream);
      show("READY", "Камера включена. Можно запускать скан.");
    } catch (error) {
      show(
        error.name === "NotAllowedError" ? "CAMERA_PERMISSION_DENIED" : "CAMERA_ERROR",
        "Нет доступа к камере. Разрешите её в браузере или запустите демо-скан без камеры."
      );
    }
  }

  async function startDuel() {
    if (players.length === 0) {
      show("NO_OPPONENT", "Пока нет соперников. Попробуйте позже.");
      return;
    }

    // 1. Готовимся и выбираем случайного соперника из топ-10
    setBusy(true);
    setFrame(0);
    setScores([null, null]);
    setResults(["", ""]);
    const top10 = players.slice(0, 10);
    const randomPlayer = top10[Math.floor(Math.random() * top10.length)];
    setOpponent("Соперник: " + randomPlayer.nick);
    show("CONNECTING", "Подключаемся к сопернику…");
    await wait(700);

    // 2. Скан: 40 кадров по 0,1 секунды. Очки растут от 0 до итоговых.
    show("SCANNING", "Идёт скан лица: 4 секунды, 10 кадров в секунду.");
    const myScore = randomScore();
    const opponentScore = randomScore();
    let myFrames = 0; // сколько кадров получилось у меня
    let opponentFrames = 0; // и у соперника

    for (let i = 1; i <= 40; i++) {
      await wait(100);
      if (Math.random() < 0.82) myFrames++;
      if (Math.random() < 0.82) opponentFrames++;

      const progress = 1 - (1 - i / 40) ** 2; // сначала быстро, в конце медленно
      setFrame(i);
      setFrameText(`Кадры ${i}/40, валидных: ${myFrames} и ${opponentFrames}`);
      setScores([Math.round(myScore * progress), Math.round(opponentScore * progress)]);
    }
    setFrameText("");

    // 3. Если хороших кадров мало, скан не засчитан. Повторить можно один раз.
    if (myFrames < 24 || opponentFrames < 24) {
      setScores([null, null]);
      setBusy(false);
      if (failed) {
        setFailed(false);
        show("NO_VALID_SCAN", "Скан не засчитан после второй попытки. Elo не изменён.");
      } else {
        setFailed(true);
        show(
          "INSUFFICIENT_FRAMES",
          "Валидных кадров меньше 24 из 40. Проверьте свет и положение головы и повторите скан (доступен 1 повтор)."
        );
      }
      return;
    }

    // 4. Сравниваем очки. Разница 2 и меньше - ничья.
    setFailed(false);
    show("EVALUATING", "Сервер пересчитывает Face Score…");
    await wait(800);

    const difference = myScore - opponentScore;
    if (Math.abs(difference) <= 2) {
      setResults(["draw", "draw"]);
      show("COMPLETED", "Дуэль завершена: ничья.");
    } else if (difference > 0) {
      setResults(["win", "lose"]);
      show("COMPLETED", "Дуэль завершена: вы победили.");
    } else {
      setResults(["lose", "win"]);
      show("COMPLETED", "Дуэль завершена: победил соперник.");
    }
    setBusy(false);
  }

  return (
    <section className="page container">
      <h1>Лобби</h1>
      <p className="gray">
        Две камеры, скан 4 секунды при 10 кадрах в секунду, нужно минимум 24 валидных кадра из 40.
      </p>

      <div className="cameras">
        <Camera
          name="Вы"
          video={stream && <video ref={video} autoPlay muted playsInline />}
          scanning={scanning}
          score={scores[0]}
          result={results[0]}
        />
        <Camera name={opponent} scanning={scanning} score={scores[1]} result={results[1]} />
      </div>

      <div className="duel-status" role="status">
        <b>{status}</b>
        <span>{text}</span>
        <span className="gray">{frameText}</span>
      </div>

      <div className="progress">
        <i style={{ width: (frame / 40) * 100 + "%" }}></i>
      </div>

      <div className="buttons duel-buttons">
        <button className="button" onClick={turnOnCamera}>Включить камеру</button>
        <button className="button white" onClick={startDuel} disabled={busy}>Сравнить</button>
      </div>

      <p className="gray">
        Это учебный прототип: на сайте работает mock-оценка. По документам рейтинговый режим включается только после
        калибровки utility curves, поэтому результат не меняет Elo. Face Score — игровая оценка, а не оценка человека.
      </p>
    </section>
  );
}
