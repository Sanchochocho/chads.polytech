import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Avatar, Button, LoadingScreen } from '../components/ui';
import {
  ArrowLeft, Camera, Check, CheckCircle2, Clock3, LoaderCircle,
  Mic, MicOff, ShieldCheck, Swords, Video, VideoOff, XCircle,
} from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { api, errorMessage } from '../lib/api';
import { connectSocket } from '../lib/socket';

type Battle = {
  id: string;
  status: string;
  role: 'challenger' | 'opponent';
  is_challenger: boolean;
  ai_enabled: boolean;
  my_consent: boolean;
  opponent_consent: boolean;
  consent_version: string | null;
  me: { id: string; username: string; avatar_url: string | null; rating: number; is_adult_confirmed: boolean };
  opponent: { id: string; username: string; avatar_url: string | null; rating: number; is_adult_confirmed: boolean };
  invitation_expires_at: string;
  started_at: string | null;
  completed_at: string | null;
  result_type: string | null;
  score_difference: number | null;
  scores: Array<{ user_id: string; score: number; notes: string | null }>;
  rating_changes: Array<{ user_id: string; old_rating: number; new_rating: number; delta: number }>;
  frame_submissions?: { my_submitted: boolean; opponent_submitted: boolean };
};
type BattleResponse = { battle: Battle; ice_servers: RTCIceServer[] };
type AiStep = 'idle' | 'capturing' | 'uploading' | 'waiting' | 'evaluating' | 'done';

const statusLabels: Record<string, string> = {
  ACCEPTED: 'Комната открыта', WAITING: 'Ожидаем второго участника', ACTIVE: 'Видеобатл идёт',
  EVALUATING: 'AI обрабатывает кадры', COMPLETED: 'Батл завершён', FAILED: 'Оценка не выполнена', CANCELLED: 'Батл отменён',
};

export function BattlePage() {
  const { id = '' } = useParams();
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [battle, setBattle] = useState<Battle | null>(null);
  const [iceServers, setIceServers] = useState<RTCIceServer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mediaError, setMediaError] = useState('');
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [startingCamera, setStartingCamera] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [micOff, setMicOff] = useState(false);
  const [connectionState, setConnectionState] = useState('Подключаем комнату…');
  const [readyUsers, setReadyUsers] = useState<string[]>([]);
  const [consentBusy, setConsentBusy] = useState(false);
  const [frameBusy, setFrameBusy] = useState(false);
  const [framesSubmitted, setFramesSubmitted] = useState(false);
  const [capturedFrames, setCapturedFrames] = useState<string[]>([]);
  const [captureProgress, setCaptureProgress] = useState(0);
  const [aiStep, setAiStep] = useState<AiStep>('idle');
  const [exitBusy, setExitBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const battleRef = useRef<Battle | null>(null);
  const socketRef = useRef<ReturnType<typeof connectSocket> | null>(null);
  const readyUsersRef = useRef(new Set<string>());
  const candidateQueueRef = useRef<RTCIceCandidateInit[]>([]);
  const offerCreatedRef = useRef(false);
  const isMountedRef = useRef(true);
  const exitRequestedRef = useRef(false);

  const loadBattle = useCallback(async () => {
    try {
      const response = await api.get<BattleResponse>(`/battles/${id}`);
      if (!isMountedRef.current) return;
      const nextBattle = response.data.battle;
      setBattle(nextBattle);
      battleRef.current = nextBattle;
      setIceServers((current) => current.length ? current : (response.data.ice_servers ?? []));
      if (nextBattle.status === 'EVALUATING') {
        setFramesSubmitted(true);
        setAiStep('evaluating');
      } else {
        setFramesSubmitted(Boolean(nextBattle.frame_submissions?.my_submitted));
        if (nextBattle.frame_submissions?.my_submitted) setAiStep((current) => current === 'idle' ? 'waiting' : current);
      }
      if (nextBattle.status === 'COMPLETED') setAiStep('done');
      if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(nextBattle.status)) {
        navigate(`/battles/${id}/result`, { replace: true });
      }
    } catch (cause) {
      if (isMountedRef.current) setError(errorMessage(cause));
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  }, [id, navigate]);

  useEffect(() => {
    isMountedRef.current = true;
    void loadBattle();
    const interval = window.setInterval(() => void loadBattle(), 2500);
    return () => { isMountedRef.current = false; window.clearInterval(interval); };
  }, [loadBattle]);

  const createPeerConnection = useCallback(() => {
    if (pcRef.current) return pcRef.current;
    const pc = new RTCPeerConnection({
      iceServers: iceServers.length ? iceServers : [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    const stream = localStreamRef.current;
    if (stream) stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    pc.onicecandidate = (event) => {
      if (event.candidate) socketRef.current?.emit('webrtc:ice-candidate', { battleId: id, payload: event.candidate.toJSON() });
    };
    pc.ontrack = (event) => {
      setRemoteStream(event.streams[0] ?? new MediaStream([event.track]));
      setConnectionState('Видеосвязь установлена');
    };
    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      if (state === 'connected') setConnectionState('Видеосвязь установлена');
      else if (state === 'connecting') setConnectionState('Соединяем камеры…');
      else if (state === 'disconnected') setConnectionState('Соединение прервано. Пробуем восстановить…');
      else if (state === 'failed') setConnectionState('Связь не установлена. Возможно, нужен TURN-сервер.');
      else if (state === 'closed') setConnectionState('Соединение закрыто');
    };
    pcRef.current = pc;
    for (const candidate of candidateQueueRef.current.splice(0)) void pc.addIceCandidate(candidate).catch(() => undefined);
    return pc;
  }, [iceServers, id]);

  const maybeOffer = useCallback(async () => {
    const current = battleRef.current;
    if (!current || !current.is_challenger || !localStreamRef.current || offerCreatedRef.current) return;
    if (!readyUsersRef.current.has(current.me.id) || !readyUsersRef.current.has(current.opponent.id)) return;
    offerCreatedRef.current = true;
    try {
      const pc = createPeerConnection();
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socketRef.current?.emit('webrtc:offer', { battleId: id, payload: offer });
      setConnectionState('Запросили видеосвязь у соперника…');
    } catch (cause) {
      offerCreatedRef.current = false;
      setMediaError(errorMessage(cause));
    }
  }, [createPeerConnection, id]);

  useEffect(() => {
    if (!battle || !user) return;
    const socket = connectSocket();
    socketRef.current = socket;

    const onJoined = (payload: { participantCount: number; readyUserIds?: string[] }) => {
      const ready = payload.readyUserIds ?? [];
      readyUsersRef.current = new Set(ready);
      if (localStreamRef.current && user) {
        // Re-announce readiness after reconnect: Socket.IO room membership is not preserved.
        socket.emit('battle:ready', { battleId: id });
        readyUsersRef.current.add(user.id);
      }
      setReadyUsers([...readyUsersRef.current]);
      setConnectionState(payload.participantCount >= 2 ? 'Оба участника в комнате. Включите камеры.' : 'Ожидаем второго участника…');
      window.setTimeout(() => void maybeOffer(), 80);
    };
    const onParticipantJoined = (payload: { participantCount: number }) => {
      if (payload.participantCount >= 2) setConnectionState('Оба участника в комнате. Включите камеры.');
      void maybeOffer();
    };
    const onReady = (payload: { userId: string; readyUserIds?: string[] }) => {
      if (payload.readyUserIds) readyUsersRef.current = new Set(payload.readyUserIds);
      else readyUsersRef.current.add(payload.userId);
      setReadyUsers([...readyUsersRef.current]);
      window.setTimeout(() => void maybeOffer(), 80);
    };
    const onOffer = async (event: { payload: RTCSessionDescriptionInit }) => {
      try {
        const pc = createPeerConnection();
        await pc.setRemoteDescription(new RTCSessionDescription(event.payload));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('webrtc:answer', { battleId: id, payload: answer });
        for (const candidate of candidateQueueRef.current.splice(0)) await pc.addIceCandidate(candidate).catch(() => undefined);
        setConnectionState('Ответили на запрос. Соединяем видео…');
      } catch (cause) { setMediaError(errorMessage(cause)); }
    };
    const onAnswer = async (event: { payload: RTCSessionDescriptionInit }) => {
      try {
        if (pcRef.current && !pcRef.current.remoteDescription) {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(event.payload));
        }
      } catch (cause) { setMediaError(errorMessage(cause)); }
    };
    const onCandidate = async (event: { payload: RTCIceCandidateInit }) => {
      if (pcRef.current?.remoteDescription) {
        void pcRef.current.addIceCandidate(new RTCIceCandidate(event.payload)).catch(() => undefined);
      } else candidateQueueRef.current.push(event.payload);
    };
    const onSocketError = (event: { message?: string }) => setMediaError(event.message || 'Ошибка realtime-соединения');
    const onSocketConnect = () => {
      setMediaError('');
      socket.emit('battle:join', { battleId: id });
      setConnectionState('Восстановили realtime-соединение. Проверяем участников…');
    };
    const onSocketConnectError = () => setMediaError('Не удалось подключиться к realtime-серверу. Повторяем подключение…');
    const onParticipantLeft = () => {
      setConnectionState('Соперник вышел. Комната ожидает его возвращения до 60 секунд.');
      setRemoteStream(null);
      readyUsersRef.current.delete(battle.opponent.id);
      setReadyUsers([...readyUsersRef.current]);
    };
    const onState = (event: { status: string }) => {
      if (event.status === 'CANCELLED' && exitRequestedRef.current) return;
      if (event.status === 'CANCELLED') setNotice('Батл отменён. Рейтинг не изменён.');
      void loadBattle();
    };
    const onFrameProgress = (event: { submittedUserIds?: string[] }) => {
      const ids = event.submittedUserIds ?? [];
      if (ids.includes(battle.me.id)) setFramesSubmitted(true);
      setBattle((current) => current ? { ...current, frame_submissions: { my_submitted: ids.includes(battle.me.id), opponent_submitted: ids.includes(battle.opponent.id) } } : current);
      if (ids.length >= 2) setAiStep('evaluating');
    };
    const onEvaluationStarted = () => setAiStep('evaluating');
    const onResult = () => { setAiStep('done'); void loadBattle(); };

    socket.on('battle:joined', onJoined);
    socket.on('battle:participant_joined', onParticipantJoined);
    socket.on('battle:ready', onReady);
    socket.on('webrtc:offer', onOffer);
    socket.on('webrtc:answer', onAnswer);
    socket.on('webrtc:ice-candidate', onCandidate);
    socket.on('app:error', onSocketError);
    socket.on('connect', onSocketConnect);
    socket.on('connect_error', onSocketConnectError);
    socket.on('battle:participant_left', onParticipantLeft);
    socket.on('battle:state_changed', onState);
    socket.on('battle:frames_progress', onFrameProgress);
    socket.on('battle:evaluation_started', onEvaluationStarted);
    socket.on('battle:result', onResult);
    if (socket.connected) onSocketConnect();

    return () => {
      socket.off('battle:joined', onJoined);
      socket.off('battle:participant_joined', onParticipantJoined);
      socket.off('battle:ready', onReady);
      socket.off('webrtc:offer', onOffer);
      socket.off('webrtc:answer', onAnswer);
      socket.off('webrtc:ice-candidate', onCandidate);
      socket.off('app:error', onSocketError);
      socket.off('connect', onSocketConnect);
      socket.off('connect_error', onSocketConnectError);
      socket.off('battle:participant_left', onParticipantLeft);
      socket.off('battle:state_changed', onState);
      socket.off('battle:frames_progress', onFrameProgress);
      socket.off('battle:evaluation_started', onEvaluationStarted);
      socket.off('battle:result', onResult);
      socket.emit('battle:leave', { battleId: id });
    };
  }, [battle?.id, user?.id, id, createPeerConnection, maybeOffer, loadBattle]);

  useEffect(() => { if (localVideoRef.current) localVideoRef.current.srcObject = localStream; }, [localStream]);
  useEffect(() => { if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream; }, [remoteStream]);
  useEffect(() => () => {
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    pcRef.current?.close();
  }, []);

  async function enableCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError('Браузер не предоставляет доступ к камере. Открой сайт через localhost или HTTPS.');
      return;
    }
    setStartingCamera(true);
    setMediaError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: true,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setCameraOff(false);
      setMicOff(false);
      setConnectionState('Камера включена. Проверяем готовность второго участника…');
      const socket = socketRef.current ?? connectSocket();
      socketRef.current = socket;
      socket.emit('battle:ready', { battleId: id });
      readyUsersRef.current.add(user!.id);
      setReadyUsers([...readyUsersRef.current]);
      window.setTimeout(() => void maybeOffer(), 100);
    } catch (cause) {
      const mediaCause = cause as DOMException;
      setMediaError(mediaCause?.name === 'NotAllowedError'
        ? 'Нет доступа к камере или микрофону. Разреши доступ сайту в настройках браузера.'
        : mediaCause?.name === 'NotFoundError'
          ? 'Камера или микрофон не найдены. Подключи устройство и повтори попытку.'
          : errorMessage(cause));
    } finally {
      setStartingCamera(false);
    }
  }

  function toggleTrack(kind: 'video' | 'audio') {
    const track = localStreamRef.current?.getTracks().find((item) => item.kind === kind);
    if (!track) return;
    track.enabled = !track.enabled;
    if (kind === 'video') setCameraOff(!track.enabled);
    else setMicOff(!track.enabled);
  }

  async function consent(value: boolean) {
    setConsentBusy(true);
    setError('');
    try {
      await api.post(`/battles/${id}/consent`, { consent: value });
      if (!value) {
        setCapturedFrames([]);
        setFramesSubmitted(false);
        setCaptureProgress(0);
        setAiStep('idle');
      }
      setNotice(value ? 'Согласие сохранено. Оценка начнётся только после согласия соперника и отправки кадров обоими участниками.' : 'Согласие отозвано. AI-анализ для матча отключён.');
      await loadBattle();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setConsentBusy(false);
    }
  }

  async function confirmAdult() {
    setConsentBusy(true);
    setError('');
    try {
      await api.post('/users/me/adult-confirmation', { confirmed: true });
      await refresh();
      await loadBattle();
      setNotice('Подтверждение сохранено. Для AI всё равно требуется отдельное согласие обоих участников.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setConsentBusy(false);
    }
  }

  async function submitFrames() {
    const video = localVideoRef.current;
    if (!localStreamRef.current || cameraOff || !video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) {
      setError('Сначала включи камеру и дождись появления собственного изображения.');
      return;
    }
    setFrameBusy(true);
    setError('');
    setNotice('');
    setAiStep('capturing');
    setCaptureProgress(0);
    setCapturedFrames([]);
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Не удалось подготовить изображения с камеры.');
      const frames: string[] = [];
      for (let index = 0; index < 3; index += 1) {
        // Take three separate samples, one second apart, so the user can see the capture progress.
        if (index > 0) await new Promise((resolve) => window.setTimeout(resolve, 900));
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const frame = canvas.toDataURL('image/jpeg', 0.72);
        frames.push(frame);
        setCapturedFrames([...frames]);
        setCaptureProgress(index + 1);
      }
      setAiStep('uploading');
      const response = await api.post<{ submitted: boolean; evaluation_started: boolean; message: string }>(`/battles/${id}/frames`, { frames });
      setFramesSubmitted(true);
      // Drop local base64 previews as soon as the server has accepted the frames.
      // The visible 3/3 progress remains, but the image data is no longer held in React state.
      setCapturedFrames([]);
      setAiStep(response.data.evaluation_started ? 'evaluating' : 'waiting');
      setNotice(response.data.message);
      await loadBattle();
    } catch (cause) {
      setAiStep('idle');
      setCapturedFrames([]);
      setCaptureProgress(0);
      setError(errorMessage(cause));
    } finally {
      setFrameBusy(false);
    }
  }

  async function finishWithoutAI() {
    if (!window.confirm('Завершить батл без AI-оценки? Рейтинг не изменится.')) return;
    setConsentBusy(true);
    setError('');
    try {
      await api.post(`/battles/${id}/complete`);
      await loadBattle();
      navigate(`/battles/${id}/result`);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setConsentBusy(false);
    }
  }

  async function exitBattle() {
    const evaluating = battle?.status === 'EVALUATING';
    const prompt = evaluating
      ? 'Закрыть комнату? AI-анализ продолжится, результат можно будет открыть позже.'
      : 'Выйти из батла и отменить незавершённый матч? Рейтинг не изменится.';
    if (!window.confirm(prompt)) return;
    setExitBusy(true);
    setError('');
    try {
      if (battle && ['PENDING', 'ACCEPTED', 'WAITING', 'ACTIVE'].includes(battle.status)) {
        exitRequestedRef.current = true;
        await api.post(`/battles/${id}/cancel`);
        setNotice('Батл отменён. Рейтинг не изменён.');
        localStreamRef.current?.getTracks().forEach((track) => track.stop());
        localStreamRef.current = null;
        pcRef.current?.close();
        pcRef.current = null;
        navigate('/battles/new', { replace: true });
      } else {
        // Once the provider is evaluating, closing this view must not interrupt the result calculation.
        navigate(battle?.status === 'EVALUATING' ? `/battles/${id}/result` : '/battles/new', { replace: true });
      }
    } catch (cause) {
      exitRequestedRef.current = false;
      setError(errorMessage(cause));
    } finally {
      setExitBusy(false);
    }
  }

  if (loading) return <LoadingScreen />;
  if (!battle) return <div className="content-page">{error && <Alert>{error}</Alert>}<Button variant="secondary" onClick={() => navigate('/battles/new')}><ArrowLeft size={16} /> К приглашениям</Button></div>;

  const bothAdults = battle.me.is_adult_confirmed && battle.opponent.is_adult_confirmed;
  const bothConsent = battle.my_consent && battle.opponent_consent && battle.ai_enabled;
  const frameStage = battle.status === 'EVALUATING' || aiStep === 'evaluating'
    ? 3
    : framesSubmitted || battle.frame_submissions?.my_submitted ? 2 : aiStep === 'capturing' || aiStep === 'uploading' ? 1 : 0;
  const opponentSubmitted = Boolean(battle.frame_submissions?.opponent_submitted);

  return (
    <div className="content-page battle-page battle-workspace">
      <header className="battle-clean-header">
        <div>
          <div className="battle-overline">ПРИВАТНЫЙ МАТЧ · {id.slice(0, 8).toUpperCase()}</div>
          <h1>Видеобатл</h1>
          <p>Два участника, приватная видеосвязь и добровольная оценка по согласию.</p>
        </div>
        <div className="battle-header-actions">
          <div className={`battle-clean-status status-${battle.status.toLowerCase()}`}><span />{statusLabels[battle.status] ?? battle.status}</div>
        </div>
      </header>

      {error && <Alert>{error}</Alert>}
      {mediaError && <Alert>{mediaError}</Alert>}
      {notice && <Alert type="info">{notice}</Alert>}

      <section className="battle-video-grid" aria-label="Видеопотоки участников">
        <article className="battle-video-card">
          <div className="battle-video-frame">
            <video ref={localVideoRef} autoPlay playsInline muted />
            {!localStream && <div className="battle-video-empty"><div className="battle-video-empty-icon"><Camera size={23} /></div><strong>Твоя камера выключена</strong><span>Включи камеру, чтобы начать подключение.</span>{<Button onClick={() => void enableCamera()} loading={startingCamera}><Camera size={16} /> Включить камеру</Button>}</div>}
            {localStream && cameraOff && <div className="battle-camera-paused"><VideoOff size={18} /> Камера выключена</div>}
          </div>
          <div className="battle-video-caption"><Avatar username={battle.me.username} url={battle.me.avatar_url} size="sm" /><div><strong>{battle.me.username} <span>· Вы</span></strong><small>{battle.me.rating} ELO</small></div><span className={localStream ? 'video-pill is-live' : 'video-pill'}>{localStream ? 'КАМЕРА ВКЛЮЧЕНА' : 'ОЖИДАНИЕ'}</span></div>
        </article>

        <div className="battle-vs-mark">VS</div>

        <article className="battle-video-card">
          <div className="battle-video-frame">
            <video ref={remoteVideoRef} autoPlay playsInline />
            {!remoteStream && <div className="battle-video-empty"><div className="battle-video-empty-icon"><Swords size={23} /></div><strong>{battle.opponent.username}</strong><span>{readyUsers.includes(battle.opponent.id) ? 'Камера готова. Устанавливаем соединение…' : 'Ожидаем входа соперника и включения камеры.'}</span></div>}
          </div>
          <div className="battle-video-caption"><Avatar username={battle.opponent.username} url={battle.opponent.avatar_url} size="sm" /><div><strong>{battle.opponent.username}</strong><small>{battle.opponent.rating} ELO</small></div><span className={remoteStream ? 'video-pill is-live' : 'video-pill'}>{remoteStream ? 'ВИДЕО ПОДКЛЮЧЕНО' : 'ОЖИДАНИЕ'}</span></div>
        </article>
      </section>

      <section className="battle-callbar">
        <div className="battle-connection-copy"><span className={remoteStream ? 'connection-indicator is-live' : 'connection-indicator'} /><div><strong>{connectionState}</strong><small>Видеопоток передаётся напрямую между браузерами · запись не ведётся</small></div></div>
        <div className="battle-call-actions">
          {localStream && <>
            <Button variant={micOff ? 'danger' : 'secondary'} onClick={() => toggleTrack('audio')} title={micOff ? 'Включить микрофон' : 'Выключить микрофон'}>{micOff ? <MicOff size={17} /> : <Mic size={17} />}{micOff ? 'Микрофон выкл.' : 'Микрофон'}</Button>
            <Button variant={cameraOff ? 'danger' : 'secondary'} onClick={() => toggleTrack('video')} title={cameraOff ? 'Включить камеру' : 'Выключить камеру'}>{cameraOff ? <VideoOff size={17} /> : <Video size={17} />}{cameraOff ? 'Камера выкл.' : 'Камера'}</Button>
          </>}
        </div>
      </section>

      <section className="battle-ai-card">
        <div className="battle-ai-heading">
          <div className="battle-ai-heading-icon"><ShieldCheck size={20} /></div>
          <div><span className="battle-overline">ДОБРОВОЛЬНО · ТОЛЬКО 18+</span><h2>AI-оценка презентации</h2><p>Система анализирует три отдельных кадра каждого участника. Она не распознаёт личность и не выполняет сканирование лица.</p></div>
          <span className="battle-ai-badge">НЕОБЯЗАТЕЛЬНО</span>
        </div>

        <div className="battle-consent-grid">
          <div className="battle-consent-person"><span className={battle.my_consent ? 'consent-dot consent-yes' : 'consent-dot'} />Ты: <strong>{battle.my_consent ? 'согласие дано' : 'ожидается согласие'}</strong></div>
          <div className="battle-consent-person"><span className={battle.opponent_consent ? 'consent-dot consent-yes' : 'consent-dot'} />Соперник: <strong>{battle.opponent_consent ? 'согласие дано' : 'ожидается согласие'}</strong></div>
        </div>

        {!bothAdults ? (
          <div className="battle-ai-gate"><p>AI-анализ доступен только при подтверждении совершеннолетия обоих участников. Не подтверждай возраст, если тебе ещё нет 18 лет. Это заявление пользователя, а не независимая проверка возраста.</p>
            {!battle.me.is_adult_confirmed && <Button variant="secondary" onClick={() => void confirmAdult()} loading={consentBusy}>Подтвердить, что мне есть 18 лет</Button>}
            {battle.me.is_adult_confirmed && !battle.opponent.is_adult_confirmed && <span>Ожидаем подтверждения возраста соперником.</span>}
          </div>
        ) : (
          <div className="battle-ai-actions">
            {!battle.my_consent && !framesSubmitted && <Button onClick={() => void consent(true)} loading={consentBusy}><Check size={16} /> Я согласен на AI-анализ</Button>}
            {battle.my_consent && !framesSubmitted && battle.status === 'ACTIVE' && <Button variant="secondary" onClick={() => void consent(false)} loading={consentBusy}>Отозвать согласие</Button>}
            {bothConsent && battle.status === 'ACTIVE' && !framesSubmitted && <Button onClick={() => void submitFrames()} loading={frameBusy} disabled={!localStream || cameraOff || framesSubmitted}><Camera size={16} /> {frameBusy ? `Снимаем ${captureProgress}/3` : "Снять 3 кадра и отправить"}</Button>}
            {framesSubmitted && <div className="battle-submitted-label"><CheckCircle2 size={16} /> Твои три кадра отправлены</div>}
            {bothConsent && battle.status === 'ACTIVE' && !framesSubmitted && !localStream && <p className="battle-ai-inline-hint">Сначала включи камеру. Кнопка съёмки станет доступна после появления изображения.</p>}
          </div>
        )}

        <div className="battle-ai-process">
          <div className={`battle-process-step ${bothConsent ? 'is-done' : 'is-current'}`}><span>1</span><div><strong>Согласие</strong><small>Оба участника</small></div></div>
          <div className={`battle-process-step ${frameStage >= 1 ? 'is-done' : bothConsent ? 'is-current' : ''}`}><span>2</span><div><strong>Три кадра</strong><small>{frameBusy && aiStep === 'capturing' ? `Снимок ${captureProgress}/3` : framesSubmitted ? 'Отправлены' : 'С каждой камеры'}</small></div></div>
          <div className={`battle-process-step ${frameStage >= 2 ? 'is-done' : ''}`}><span>3</span><div><strong>Отправка</strong><small>{framesSubmitted ? 'Получены сервером' : 'Ожидает кадров'}</small></div></div>
          <div className={`battle-process-step ${frameStage >= 3 ? 'is-current' : ''}`}><span>{aiStep === 'evaluating' ? <LoaderCircle className="spin" size={15} /> : '4'}</span><div><strong>AI-анализ</strong><small>{aiStep === 'evaluating' || battle.status === 'EVALUATING' ? 'Обрабатываем' : 'После двух отправок'}</small></div></div>
        </div>

        {(frameBusy || captureProgress > 0 || framesSubmitted) && (
          <div className="battle-frame-preview">
            <div className="battle-frame-preview-heading"><strong>Отправка трёх кадров</strong><span>{framesSubmitted ? '3/3 · ГОТОВО' : `${captureProgress}/3`}</span></div>
            <div className="battle-frame-thumbnails">
              {[0, 1, 2].map((index) => (
                <div className="battle-frame-thumb" key={index}>
                  {capturedFrames[index] && !framesSubmitted
                    ? <img src={capturedFrames[index]} alt={`Временный кадр ${index + 1}`} />
                    : <span className={framesSubmitted || captureProgress > index ? 'is-captured' : ''}>{framesSubmitted || captureProgress > index ? <CheckCircle2 size={16} /> : index + 1}</span>}
                  <small>{framesSubmitted ? 'Отправлен' : `Кадр ${index + 1}`}</small>
                </div>
              ))}
            </div>
            {aiStep === 'capturing' && <p>Снимаем кадр {captureProgress} из 3. Между кадрами примерно одна секунда.</p>}
            {aiStep === 'uploading' && <p><LoaderCircle className="spin" size={14} /> Передаём три кадра серверу. Полный видеопоток не отправляется.</p>}
            {framesSubmitted && <p><CheckCircle2 size={14} /> Сервер принял три кадра. Локальные превью очищены из памяти интерфейса.</p>}
          </div>
        )}

        {framesSubmitted && !opponentSubmitted && battle.status === 'ACTIVE' && <div className="battle-ai-waiting"><Clock3 size={16} /><span>Твои кадры получены. Ожидаем, пока соперник отправит свои три кадра.</span></div>}
        {!framesSubmitted && opponentSubmitted && battle.status === 'ACTIVE' && <div className="battle-ai-waiting"><CheckCircle2 size={16} /><span>Соперник уже отправил три кадра. После твоей отправки начнётся общий AI-анализ.</span></div>}
        {battle.status === 'EVALUATING' && <div className="battle-ai-waiting is-evaluating"><LoaderCircle className="spin" size={16} /><span>Оба набора получены. AI сравнивает визуальную презентацию. Не закрывай комнату, если хочешь дождаться результата.</span></div>}
        {battle.status === 'ACTIVE' && !bothConsent && <div className="battle-ai-waiting"><ShieldCheck size={16} /><span>Можно продолжать видеобатл без AI. Если хотя бы один участник не согласен, рейтинг за этот матч не рассчитывается.</span></div>}
      </section>

      {battle.status === 'ACTIVE' && !bothConsent && <div className="battle-finish-row"><Button variant="secondary" onClick={() => void finishWithoutAI()} loading={consentBusy}>Завершить батл без оценки</Button><span>AI-оценка и изменение рейтинга не обязательны.</span></div>}
      <div className="battle-bottom-note"><ShieldCheck size={15} /> Приватная комната · только два участника · без зрителей и без записи видео</div>
    </div>
  );
}
