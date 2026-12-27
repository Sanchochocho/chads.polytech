import { useEffect, useRef, useState } from "react";
import { ERROR_CODES, SCAN, TIMEOUTS } from "@mogg/shared";
import { ArtifactScoringEngine, PRELIMINARY_SCORING_ARTIFACT } from "@mogg/face-engine";
import { getIceServers } from "../api/index.js";
import { getSocket, send } from "../api/socket.js";
import { PeerSession } from "./peer.js";
import { createScanner } from "./scanner.js";
import { openCamera, stopStream } from "./camera.js";
import { isLive } from "./texts.js";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const PLACING_MS = 40000; // сколько ждём, пока человек сядет правильно
const SCAN_RESERVE_MS = 25000; // столько от общих 120 секунд дуэли оставляем на сам скан и повтор

// Из чего сложились очки. Сервер их не хранит и не присылает, поэтому считаем у себя по той же формуле.
function getParts(duel, metrics) {
  if (duel.versions.scoring !== PRELIMINARY_SCORING_ARTIFACT.scoringVersion) return null;
  return new ArtifactScoringEngine(PRELIMINARY_SCORING_ARTIFACT).score(metrics).components;
}

// Весь ход дуэли: вход в комнату → камера → видеосвязь → скан → результат.
// Состояние дуэли хранит сервер, здесь мы только сообщаем ему о событиях и показываем его ответы.
//
// scan.phase: "idle" - ждём связь, "countdown" - отсчёт, "loading" - грузится модель,
//             "placing" - ждём, пока лицо встанет правильно, "scanning" - идёт скан,
//             "sending" - отправляем измерения, "done" - скан принят, "failed" - не получилось
export function useDuelRoom({ duelId, userId, useMock }) {
  const [duel, setDuel] = useState(null);
  const [error, setError] = useState(""); // в комнату не пустили
  const [cameraError, setCameraError] = useState("");
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [iceServers, setIceServers] = useState(null);
  const [scan, setScan] = useState({ phase: "idle" });

  const localVideo = useRef(null); // <video> со своей камерой, его кадры читает сканер
  const stream = useRef(null);
  const peer = useRef(null);
  const scanner = useRef(null); // Promise со сканером
  const scanBusy = useRef(false);
  const lastEpoch = useRef(-1); // для какой готовности камер уже создана видеосвязь
  const waitingSignals = useRef([]); // сообщения соперника, которые пришли раньше, чем готова наша видеосвязь
  const clockShift = useRef(0); // на сколько часы сервера отличаются от часов этого компьютера
  const duelRef = useRef(null);
  duelRef.current = duel;

  const me = duel?.participants.find((item) => item.userId === userId);
  const opponent = duel?.participants.find((item) => item.userId !== userId);
  const live = duel !== null && isLive(duel);
  const tell = (event, data = {}) => send(event, { battleId: duelId, ...data });

  // 1. Входим в комнату. После обрыва интернета входим снова.
  useEffect(() => {
    const socket = getSocket();
    const save = (updated) => {
      clockShift.current = Date.parse(updated.serverTime) - Date.now();
      setDuel(updated);
    };
    const handleUpdate = (updated) => updated.id === duelId && save(updated);
    const handleSignal = (message) => {
      if (message.battleId !== duelId) return;
      if (peer.current) peer.current.handleSignal(message.data).catch(console.error);
      else waitingSignals.current.push(message.data);
    };
    async function join() {
      try {
        const joined = await tell("battle:join");
        save(joined);
        setError("");
        if (!isLive(joined)) return;
        if (peer.current?.state === "connected") await tell("battle:peer-state", { state: "connected" });
        else if (stream.current) await tell("battle:camera-ready");
      } catch (joinError) {
        setError(joinError.message);
      }
    }
    socket.on("battle:update", handleUpdate);
    socket.on("rtc:signal", handleSignal);
    socket.on("connect", join);
    if (socket.connected) join();
    return () => {
      socket.off("battle:update", handleUpdate);
      socket.off("rtc:signal", handleSignal);
      socket.off("connect", join);
    };
  }, [duelId]);

  // 2. Пока дуэль идёт, держим камеру включённой. Закончилась или ушли со страницы - всё выключаем.
  useEffect(() => {
    if (!live) return;
    let closed = false;

    async function start() {
      try {
        const opened = await openCamera({ audio: true });
        if (closed) return stopStream(opened);
        stream.current = opened;
        setLocalStream(opened);
        opened.getVideoTracks()[0].onended = () => {
          setCameraError("Камера отключилась. Проверьте кабель и другие программы, которые её используют.");
          tell("battle:camera-error", { code: "CAMERA_TIMEOUT" }).catch(() => {});
        };
        await tell("battle:camera-ready");
      } catch (openError) {
        if (closed) return;
        if (stream.current) return console.error(openError); // камера есть, но сервер не ответил: join повторит
        setCameraError(openError.message);
        tell("battle:camera-error", { code: openError.code }).catch(() => {});
      }
    }
    start();
    getIceServers(duelId).then(setIceServers, () => setIceServers([]));
    // Сканер готовим заранее, пока устанавливается связь
    scanner.current = createScanner(useMock);
    scanner.current.catch(() => {}); // ошибку покажет runScan

    return () => {
      closed = true;
      peer.current?.close();
      peer.current = null;
      waitingSignals.current = [];
      stopStream(stream.current);
      stream.current = null;
      setLocalStream(null);
      setRemoteStream(null);
      scanner.current?.then((ready) => ready.close?.(), () => {});
      scanner.current = null;
      if (duelRef.current && isLive(duelRef.current)) {
        tell("battle:peer-state", { state: "disconnected" }).catch(() => {});
      }
    };
  }, [live, duelId]);

  // 3. Видеосвязь. Объект создают оба, а начинает разговор тот, кто пригласил.
  useEffect(() => {
    if (!live || !localStream || !iceServers || peer.current) return;
    const session = new PeerSession({
      iceServers,
      localStream,
      send: (data) => tell("rtc:signal", { data }).catch(() => {}),
      onRemoteStream: setRemoteStream,
      onState: (state) => {
        if (state === "connected") tell("battle:peer-state", { state: "connected" }).catch(() => {});
        if (state === "disconnected" || state === "failed") {
          tell("battle:peer-state", { state: "disconnected" }).catch(() => {});
        }
        if (state === "failed" && me.role === "challenger") {
          const { generation } = session;
          setTimeout(() => {
            const same = peer.current === session && session.generation === generation;
            if (same && session.state !== "connected") session.start().catch(console.error);
          }, 1000);
        }
      },
    });
    peer.current = session;
    for (const data of waitingSignals.current.splice(0)) session.handleSignal(data).catch(console.error);
  }, [live, localStream, iceServers]);

  // Связь не появилась сама (потерялось сообщение, сменилась сеть): пригласивший пробует ещё раз каждые 6 секунд
  const needsPeer = live && ["CONNECTING", "RECONNECTING"].includes(duel.status) && me.role === "challenger";
  useEffect(() => {
    if (!needsPeer) return;
    const timer = setInterval(() => {
      const other = duelRef.current.participants.find((item) => item.userId !== userId);
      if (!peer.current || !["CAMERA_READY", "PEER_CONNECTED", "DISCONNECTED"].includes(other.connectionStatus)) return;
      if (Date.now() - peer.current.startedAt > 5000) peer.current.start().catch(console.error);
    }, 6000);
    return () => clearInterval(timer);
  }, [needsPeer]);

  useEffect(() => {
    if (!live || !peer.current || duel.status === "EVALUATING") return;

    // Связь есть, а сервер считает иначе (событие опоздало): подтверждаем
    if (peer.current.state === "connected" && me.connectionStatus !== "PEER_CONNECTED") {
      tell("battle:peer-state", { state: "connected" }).catch(() => {});
    }

    // Соперник включил камеру (или обновил страницу и включил её заново): устанавливаем связь
    const opponentReady = ["CAMERA_READY", "PEER_CONNECTED"].includes(opponent.connectionStatus);
    if (me.role !== "challenger" || !opponentReady || duel.rtcEpoch === lastEpoch.current) return;
    lastEpoch.current = duel.rtcEpoch;
    peer.current.start().catch(console.error);
  }, [duel, localStream, iceServers]);

  // 4. Скан: 40 кадров за 4 секунды. На сервер уходят только измерения, а очки считает он сам.
  async function runScan() {
    if (scanBusy.current || !scanner.current) return;
    scanBusy.current = true;
    const loading = scanner.current;
    // Дуэль закончилась или ушли со страницы
    const cancelled = () => scanner.current === null || !isLive(duelRef.current);
    let nonceTaken = false;
    let attempt = 0;
    try {
      setScan({ phase: "loading" });
      let ready;
      try {
        ready = await loadScanner(loading, cancelled);
      } catch (loadError) {
        if (cancelled()) return;
        const code = loadError?.code === "MODEL_INTEGRITY_FAILED" ? "MODEL_INTEGRITY_FAILED" : "NO_VALID_SCAN";
        setScan({ phase: "failed", text: "Не удалось загрузить модель для скана. Проверьте интернет." });
        // Без модели скан невозможен: тратим обе попытки, чтобы соперник не ждал
        for (let i = 0; i < SCAN.maxAttempts; i++) {
          await tell("scan:request-nonce");
          await tell("scan:failed", { code, attempt: i + 1 });
        }
        return;
      }

      // Сервер даёт 20 секунд на обе попытки. Если страницу обновили посреди скана, часть уже прошла.
      let analysisEnd = meNow().scanStatus === "NOT_STARTED" ? null : Date.now() + 10000;
      let retryReason = null;

      while (!cancelled()) {
        // Ждём, пока лицо встанет правильно: это не тратит попытку
        setScan({ phase: "placing", retryReason });
        const maxDeadline = Date.parse(duelRef.current.deadlines.max) - clockShift.current;
        const timeoutMs = analysisEnd
          ? analysisEnd - Date.now() - SCAN.durationMs - 2000
          : Math.min(PLACING_MS, maxDeadline - Date.now() - SCAN_RESERVE_MS);
        await ready.waitUntilReady?.(localVideo.current, {
          timeoutMs: Math.max(1000, timeoutMs),
          isCancelled: cancelled,
          onHint: (hint) => setScan({ phase: "placing", hint, retryReason }),
        });
        // Видеосвязь прервалась: скан начнётся, когда она вернётся
        while (!cancelled() && !["ACTIVE", "SCANNING"].includes(duelRef.current.status)) await wait(200);
        if (cancelled()) return;

        const answer = await tell("scan:request-nonce");
        nonceTaken = true;
        attempt = answer.attempt;
        analysisEnd ??= Date.now() + TIMEOUTS.analysisLimitMs;
        setScan({ phase: "scanning", attempt, frames: 0, validFrames: 0 });
        const result = await ready.scan(
          localVideo.current,
          { battleId: duelId, challengeNonce: answer.challengeNonce },
          (progress) =>
            setScan({
              phase: "scanning",
              attempt,
              frames: progress.candidates,
              validFrames: progress.validFrames,
              hint: progress.hint,
            })
        );
        if (cancelled()) return;

        if (result.ok) {
          setScan({ phase: "sending" });
          const capturedAt = new Date(Date.now() + clockShift.current).toISOString();
          const rejected = await submit({ ...result.vector, capturedAt });
          nonceTaken = false;
          if (!rejected) {
            setScan({ phase: "done", parts: getParts(duelRef.current, result.vector.metrics) });
            return;
          }
          retryReason = rejected;
        } else {
          // Серверу сообщаем код из общего списка, а человеку показываем точную причину
          const known = result.code === "NO_VALID_SCAN" && ERROR_CODES.includes(result.hint);
          const code = known ? result.hint : result.code;
          await tell("scan:failed", { code, attempt });
          nonceTaken = false;
          retryReason = result.hint ?? result.code;
        }
        if (attempt >= SCAN.maxAttempts) {
          setScan({ phase: "failed", code: retryReason });
          return;
        }
      }
    } catch (scanError) {
      if (cancelled()) return;
      console.error(scanError);
      setScan({ phase: "failed", text: "Скан прервался." });
      // Иначе сервер считал бы, что скан ещё идёт
      if (nonceTaken) await tell("scan:failed", { code: "INSUFFICIENT_FRAMES", attempt }).catch(() => {});
    } finally {
      scanBusy.current = false;
    }
  }

  const meNow = () => duelRef.current.participants.find((item) => item.userId === userId);

  // Модель скачивается из интернета, поэтому при сбое пробуем ещё дважды
  async function loadScanner(loading, cancelled) {
    for (let i = 0; ; i++) {
      try {
        return await loading;
      } catch (error) {
        if (i === 2 || error?.code === "MODEL_INTEGRITY_FAILED" || cancelled()) throw error;
        await wait(1500);
        if (cancelled()) throw error;
        loading = createScanner(useMock);
        loading.catch(() => {});
        scanner.current = loading;
      }
    }
  }

  // Отправляет измерения. Возвращает код ошибки, если сервер их отклонил, или null.
  async function submit(vector) {
    for (let i = 0; ; i++) {
      try {
        await send("scan:submit", vector);
        return null;
      } catch (error) {
        if (error.code === "NONCE_REPLAY" && i > 0) return null; // первая отправка всё-таки дошла
        if (error.code && error.code !== "DB_UNAVAILABLE") return error.code;
        if (i === 2) throw error;
        await wait(500);
      }
    }
  }

  // Скан начинается сам после отсчёта 3, 2, 1. Если страницу обновили посреди скана, он тоже продолжится.
  const shouldStart =
    live &&
    localStream !== null &&
    ["ACTIVE", "SCANNING"].includes(duel.status) &&
    ["NOT_STARTED", "SCANNING", "RETRY"].includes(me.scanStatus);
  useEffect(() => {
    if (!shouldStart || scanBusy.current) return;
    let number = 3;
    setScan({ phase: "countdown", number });
    const timer = setInterval(() => {
      number -= 1;
      if (number > 0) return setScan({ phase: "countdown", number });
      clearInterval(timer);
      runScan();
    }, 1000);
    return () => {
      clearInterval(timer);
      // связь прервалась во время отсчёта: начнём его заново
      setScan((current) => (current.phase === "countdown" ? { phase: "idle" } : current));
    };
  }, [shouldStart]);

  return {
    duel,
    me,
    opponent,
    live,
    error,
    cameraError,
    localStream,
    remoteStream,
    localVideo,
    scan,
    clockShift: clockShift.current,
    canRetry: shouldStart && scan.phase === "failed", // обычно повтор идёт сам, кнопка нужна после сбоя
    retryScan: runScan,
    leave: () => tell("battle:leave").catch(() => {}),
  };
}
