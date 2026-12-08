import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ERROR_CODES,
  ERROR_MESSAGES_RU,
  SCAN,
  TERMINAL_STATUSES,
  type BattleDto,
  type ErrorCode,
  type RtcSignal,
} from '@mogg/shared';
import { api } from '../api';
import { useAuth } from '../auth';
import { call, getSocket } from '../socket';
import { PeerSession } from '../battle/peer';
import { createMediaPipeScanner, DevMockScanner, type FaceScanner, type ScanProgress } from '../battle/scanners';
import { STATUS_RU } from './Invitations';

type Scanner = FaceScanner & { init(): Promise<void>; reset(id: string): void };
type ScanUi =
  | { phase: 'idle' }
  | { phase: 'countdown'; n: number }
  | { phase: 'loading-model' }
  | { phase: 'scanning'; progress?: ScanProgress }
  | { phase: 'submitting' }
  | { phase: 'done' }
  | { phase: 'failed'; code: string; hint?: string; retryAllowed: boolean };

const LIVE = ['CONNECTING', 'ACTIVE', 'RECONNECTING', 'SCANNING', 'EVALUATING'];
const msg = (code: string) => ERROR_MESSAGES_RU[code as ErrorCode] ?? code;

function useNow(ms = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function BattleRoomPage() {
  const { id: battleId } = useParams() as { id: string };
  const [params] = useSearchParams();
  const { user, config } = useAuth();
  const nav = useNavigate();
  const now = useNow();

  const [battle, setBattle] = useState<BattleDto | null>(null);
  const [fatal, setFatal] = useState('');
  const [cam, setCam] = useState<'requesting' | 'ready' | 'error'>('requesting');
  const [camError, setCamError] = useState('');
  const [peerState, setPeerState] = useState<string>('none');
  const [hasRemote, setHasRemote] = useState(false);
  const [scan, setScan] = useState<ScanUi>({ phase: 'idle' });
  const [iceServers, setIceServers] = useState<RTCIceServer[] | null>(null);

  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const peerRef = useRef<PeerSession | null>(null);
  const lastEpoch = useRef<number>(-1);
  const scannerRef = useRef<{ scanner: Scanner; ready: Promise<void> } | null>(null);
  const scanBusy = useRef(false);
  const battleRef = useRef<BattleDto | null>(null);
  battleRef.current = battle;

  // DEV: ?scanner=mock (запоминается в localStorage, ?scanner=real — выключить). Сервер принимает только вне production.
  const scannerParam = params.get('scanner');
  if (scannerParam === 'mock') localStorage.setItem('mogg.devScanner', 'mock');
  if (scannerParam === 'real') localStorage.removeItem('mogg.devScanner');
  const useMock = localStorage.getItem('mogg.devScanner') === 'mock' && !!config?.devMockScanner;
  const me = battle?.participants.find((p) => p.userId === user?.id);
  const other = battle?.participants.find((p) => p.userId !== user?.id);
  const isChallenger = me?.role === 'challenger';

  // ---- 1. Комната: вход, события, повторный вход после переподключения сокета ----
  useEffect(() => {
    const s = getSocket();
    const onUpdate = (b: BattleDto) => b.id === battleId && setBattle(b);
    const onSignal = (m: { battleId: string; data: RtcSignal }) => {
      if (m.battleId === battleId) peerRef.current?.handleSignal(m.data).catch((e) => console.error('signal', e));
    };
    const join = async () => {
      try {
        const b = await call<BattleDto>('battle:join', { battleId });
        setBattle(b);
        if (peerRef.current?.state === 'connected') await call('battle:peer-state', { battleId, state: 'connected' });
        else if (streamRef.current) await call('battle:camera-ready', { battleId });
      } catch (e: any) {
        setFatal(e.message);
      }
    };
    s.on('battle:update', onUpdate);
    s.on('rtc:signal', onSignal);
    s.on('connect', join);
    if (s.connected) join();
    return () => {
      s.off('battle:update', onUpdate);
      s.off('rtc:signal', onSignal);
      s.off('connect', join);
    };
  }, [battleId]);

  const live = !!battle && LIVE.includes(battle.status);

  // ---- 2. Камера (30 с на готовность) и ICE-конфигурация ----
  useEffect(() => {
    if (!live || streamRef.current) return;
    let cancelled = false;
    (async () => {
      try {
        const constraints: MediaStreamConstraints = { video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true };
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
        } catch (e: any) {
          if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') throw e;
          stream = await navigator.mediaDevices.getUserMedia({ ...constraints, audio: false });
        }
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        const s = stream.getVideoTracks()[0]?.getSettings();
        if (s?.width && s.height && (s.width < 640 || s.height < 480) && (s.width < 480 || s.height < 640))
          setCamError('Разрешение камеры ниже минимального 640×480: анализ может не пройти Quality Gate.');
        streamRef.current = stream;
        if (localVideo.current) localVideo.current.srcObject = stream;
        setCam('ready');
        await call('battle:camera-ready', { battleId });
      } catch (e: any) {
        if (cancelled) return;
        setCam('error');
        const denied = e?.name === 'NotAllowedError' || e?.name === 'SecurityError';
        setCamError(denied ? msg('CAMERA_PERMISSION_DENIED') : `Камера недоступна: ${e?.message ?? e}`);
        call('battle:camera-error', { battleId, code: denied ? 'CAMERA_PERMISSION_DENIED' : 'CAMERA_TIMEOUT' }).catch(() => {});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [live, battleId]);

  useEffect(() => {
    if (!live || iceServers) return;
    api(`/battles/${battleId}/ice-config`).then((r) => setIceServers(r.iceServers)).catch(() => setIceServers([]));
  }, [live, battleId]);

  // Сканер готовим заранее, параллельно с подключением (загрузка модели и проверка checksum)
  useEffect(() => {
    if (!live || scannerRef.current || !config) return;
    if (useMock) {
      const s = new DevMockScanner(params.get('mockFail') === '1');
      scannerRef.current = { scanner: s, ready: Promise.resolve() };
    } else {
      const ready = createMediaPipeScanner().then(async (s) => {
        scannerRef.current!.scanner = s;
        await s.init();
      });
      ready.catch(() => {});
      scannerRef.current = { scanner: null as unknown as Scanner, ready };
    }
  }, [live, config, useMock]);

  // ---- 3. WebRTC: инициатор — challenger, пересоздаёт offer при новом rtcEpoch ----
  const ensurePeer = useCallback(() => {
    if (peerRef.current || !streamRef.current || !iceServers) return peerRef.current;
    peerRef.current = new PeerSession({
      iceServers,
      localStream: streamRef.current,
      send: (data) => call('rtc:signal', { battleId, data }).catch(() => {}),
      onRemoteStream: (rs) => {
        if (remoteVideo.current) remoteVideo.current.srcObject = rs;
        setHasRemote(!!rs);
      },
      onState: (st) => {
        setPeerState(st);
        if (st === 'connected') call('battle:peer-state', { battleId, state: 'connected' }).catch(() => {});
        if (st === 'disconnected' || st === 'failed') {
          call('battle:peer-state', { battleId, state: 'disconnected' }).catch(() => {});
          // Инициатор пробует восстановить соединение в пределах reconnect grace
          const peer = peerRef.current;
          const gen = peer?.generation;
          if (st === 'failed' && battleRef.current?.participants.find((p) => p.userId === user?.id)?.role === 'challenger')
            setTimeout(() => {
              if (peerRef.current === peer && peer != null && peer.generation === gen && peer.state !== 'connected') peer.startAsOfferer().catch(() => {});
            }, 1000);
        }
      },
    });
    return peerRef.current;
  }, [iceServers, battleId, user?.id]);

  useEffect(() => {
    if (!battle || !me || !other || cam !== 'ready' || !iceServers) return;
    const peer = ensurePeer();
    if (!peer || !isChallenger) return;
    const otherReady = ['CAMERA_READY', 'PEER_CONNECTED'].includes(other.connectionStatus);
    if (!otherReady || !['CONNECTING', 'RECONNECTING', 'ACTIVE', 'SCANNING'].includes(battle.status)) return;
    if (battle.rtcEpoch === lastEpoch.current) return;
    lastEpoch.current = battle.rtcEpoch;
    peer.startAsOfferer().catch((e) => console.error('offer', e));
  }, [battle, cam, iceServers, ensurePeer]);

  // Самовосстановление: соединение живо, а сервер считает иначе (запоздавшее событие) → подтверждаем
  useEffect(() => {
    if (!battle || !me || !['CONNECTING', 'RECONNECTING', 'ACTIVE', 'SCANNING'].includes(battle.status)) return;
    if (peerRef.current?.state === 'connected' && me.connectionStatus !== 'PEER_CONNECTED')
      call('battle:peer-state', { battleId, state: 'connected' }).catch(() => {});
  }, [battle]);

  // ---- 4. Сканирование: 4 с × 10 FPS, одна повторная попытка ----
  const runScan = useCallback(async () => {
    if (scanBusy.current || !localVideo.current || !scannerRef.current) return;
    scanBusy.current = true;
    try {
      setScan({ phase: 'loading-model' });
      try {
        await scannerRef.current.ready;
      } catch (e: any) {
        const code = e?.code === 'MODEL_INTEGRITY_FAILED' ? 'MODEL_INTEGRITY_FAILED' : 'NO_VALID_SCAN';
        await call('scan:request-nonce', { battleId }).catch(() => {});
        await call('scan:failed', { battleId, code, attempt: 2 }).catch(() => {});
        setScan({ phase: 'failed', code, hint: `Не удалось загрузить модель: ${e?.message ?? e}`, retryAllowed: false });
        return;
      }
      const n = await call<{ challengeNonce: string; attempt: number }>('scan:request-nonce', { battleId });
      setScan({ phase: 'scanning' });
      const r = await scannerRef.current.scanner.scan(
        localVideo.current,
        { battleId, challengeNonce: n.challengeNonce },
        (p) => setScan({ phase: 'scanning', progress: p }),
      );
      if (r.ok) {
        setScan({ phase: 'submitting' });
        try {
          await call('scan:submit', r.vector);
          setScan({ phase: 'done' });
        } catch (e: any) {
          setScan({ phase: 'failed', code: e.code ?? 'VALIDATION', hint: e.message, retryAllowed: n.attempt < SCAN.maxAttempts });
        }
      } else {
        // Для итогового NO_VALID_SCAN передаём основную причину отбраковки (hint), если это известный код
        const reason = r.code === 'NO_VALID_SCAN' && r.hint && (ERROR_CODES as readonly string[]).includes(r.hint) ? r.hint : r.code;
        await call('scan:failed', { battleId, code: reason, attempt: n.attempt }).catch(() => {});
        setScan({ phase: 'failed', code: r.code, hint: r.hint, retryAllowed: r.retryAllowed && n.attempt < SCAN.maxAttempts });
      }
    } catch (e: any) {
      setScan({ phase: 'failed', code: e.code ?? 'INVALID_STATE', hint: e.message, retryAllowed: false });
    } finally {
      scanBusy.current = false;
    }
  }, [battleId]);

  // Первый скан стартует автоматически; переход ACTIVE→SCANNING (из-за соперника) не сбрасывает отсчёт
  const shouldAutoStart = !!battle && !!me && ['ACTIVE', 'SCANNING'].includes(battle.status) && me.scanStatus === 'NOT_STARTED';
  useEffect(() => {
    if (!shouldAutoStart || scanBusy.current || scan.phase !== 'idle') return;
    // Короткий отсчёт перед первым сканом, чтобы участник посмотрел в камеру
    let n = 3;
    setScan({ phase: 'countdown', n });
    const t = setInterval(() => {
      n -= 1;
      if (n > 0) setScan({ phase: 'countdown', n });
      else {
        clearInterval(t);
        runScan();
      }
    }, 1000);
    return () => {
      clearInterval(t);
      // Отсчёт прерван (например, RECONNECTING) — начнём заново, когда фаза скана вернётся
      setScan((s) => (s.phase === 'countdown' ? { phase: 'idle' } : s));
    };
  }, [shouldAutoStart]);

  // ---- 5. Завершение: освобождаем камеру и переходим к результату ----
  useEffect(() => {
    if (battle && TERMINAL_STATUSES.has(battle.status)) {
      if (battle.status === 'DECLINED' || battle.status === 'EXPIRED') nav('/invitations', { replace: true });
      else nav(`/battles/${battleId}/result`, { replace: true });
    }
  }, [battle?.status]);

  useEffect(
    () => () => {
      peerRef.current?.close();
      peerRef.current = null;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      const b = battleRef.current;
      if (b && LIVE.includes(b.status)) call('battle:peer-state', { battleId, state: 'disconnected' }).catch(() => {});
    },
    [battleId],
  );

  const leave = async () => {
    await call('battle:leave', { battleId }).catch(() => {});
  };

  if (fatal) return <p className="error" role="alert">{fatal}</p>;
  if (!battle || !me || !other) return <p className="muted">Подключение к комнате…</p>;

  const left = (iso: string | null) => (iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)) : null);
  const dl = battle.deadlines;
  const connText: Record<string, string> = {
    INVITED: 'ещё не вошёл в комнату', JOINED: 'в комнате, включает камеру', CAMERA_READY: 'камера готова',
    PEER_CONNECTED: 'видеосвязь установлена', DISCONNECTED: 'соединение потеряно',
  };
  const scanText: Record<string, string> = {
    NOT_STARTED: 'не начат', SCANNING: 'сканирует', RETRY: 'повторяет скан', VALID: 'скан принят', FAILED: 'скан не удался',
  };

  return (
    <>
      <div className="row">
        <h1 style={{ margin: 0 }}>Батл: {me.username} vs {other.username}</h1>
        <span className={`badge ${battle.status}`}>{STATUS_RU[battle.status]}</span>
        <div className="spacer" />
        <button className="btn danger" onClick={leave}>Покинуть батл</button>
      </div>
      {useMock && <p className="banner warn">DEV: заглушка сканера — лицо не анализируется, метрики синтетические.</p>}

      <div className="videos" style={{ marginTop: 16 }}>
        <div className="video-box">
          {/* CSS-зеркало только для превью; сканер получает исходный невидеркальный кадр */}
          <video ref={localVideo} className="mirror" autoPlay playsInline muted />
          {cam !== 'ready' && <div className="placeholder">{cam === 'requesting' ? 'Разрешите доступ к камере в браузере…' : camError}</div>}
          <span className="label">Вы</span>
        </div>
        <div className="video-box">
          <video ref={remoteVideo} autoPlay playsInline />
          {!hasRemote && <div className="placeholder">Ожидаем видео соперника…</div>}
          <span className="label">{other.username}</span>
        </div>
      </div>

      <div className="card grid" style={{ marginTop: 16 }} aria-live="polite">
        <div className="status-line">
          Камера: <b>{cam === 'ready' ? 'готова' : cam === 'requesting' ? 'ожидание разрешения' : 'ошибка'}</b>
          {battle.status === 'CONNECTING' && dl.camera && cam !== 'ready' && <> · осталось {left(dl.camera)} с</>}
          {' · '}WebRTC: <b>{peerState === 'none' ? 'ожидание' : peerState}</b>
          {battle.status === 'CONNECTING' && dl.connect && <> · подключение, осталось {left(dl.connect)} с</>}
        </div>
        <div className="status-line">
          Соперник: <b>{connText[other.connectionStatus] ?? other.connectionStatus}</b>, скан: <b>{scanText[other.scanStatus] ?? other.scanStatus}</b>
        </div>
        {battle.status === 'RECONNECTING' && (
          <div className="error">Соединение потеряно. Восстанавливаем… осталось {left(dl.reconnect)} с</div>
        )}
        {camError && cam === 'ready' && <div className="hint">{camError}</div>}

        <div>
          <h2 style={{ marginTop: 8 }}>Геометрический анализ</h2>
          {scan.phase === 'idle' && <p className="muted">Скан начнётся после установления видеосвязи.</p>}
          {scan.phase === 'countdown' && <p>Смотрите прямо в камеру, лицо целиком в кадре. Скан через <b>{scan.n}</b>…</p>}
          {scan.phase === 'loading-model' && <p className="muted">Загрузка модели Face Landmarker…</p>}
          {scan.phase === 'scanning' && (
            <>
              <p>
                Сканирование 4 с, 10 кадров/с · попытка {scan.progress?.attempt ?? me.attempts}/{SCAN.maxAttempts} · кадров{' '}
                {scan.progress?.candidates ?? 0}/{SCAN.maxFrames} · валидных <b>{scan.progress?.validFrames ?? 0}</b> (нужно ≥ {SCAN.minValidFrames})
              </p>
              <div className="progress"><div style={{ width: `${((scan.progress?.candidates ?? 0) / SCAN.maxFrames) * 100}%` }} /></div>
              {scan.progress?.hint && <p className="hint">Подсказка: {msg(scan.progress.hint)}</p>}
            </>
          )}
          {scan.phase === 'submitting' && <p className="muted">Отправляем агрегированные метрики на проверку…</p>}
          {scan.phase === 'done' && <p className="ok">Скан принят сервером. Ждём результат соперника…</p>}
          {scan.phase === 'failed' && (
            <>
              <p className="error">{msg(scan.code)} {scan.hint && scan.hint !== scan.code && <span className="hint">({msg(scan.hint)})</span>}</p>
              {scan.retryAllowed && me.scanStatus === 'RETRY' && (
                <button className="btn primary" onClick={runScan}>Повторить скан (последняя попытка)</button>
              )}
            </>
          )}
          <p className="hint">
            Видео не записывается и не отправляется на сервер. На сервер уходят только агрегированные геометрические
            метрики, Score считает сервер. Максимальная длительность батла — 120 с (осталось {left(dl.max) ?? '—'} с).
          </p>
        </div>
      </div>
    </>
  );
}
