// Общие контракты Mogg Battle (frontend <-> backend).
// Источники: Face Geometry Spec v1 §8–9, Implementation Decisions v1 §5, §9,
// Users Interfaces Requirements v1.1 FR-20, FR-25, Math Model v1 §8.2–8.3.

import { GEOMETRY_VERSION, PRELIMINARY_SCORING_ARTIFACT, QUALITY_VERSION, RATING_RULES_VERSION, type ScoringMode } from '@mogg/face-engine';

/** Версии артефактов — единый источник в @mogg/face-engine (Implementation Decisions §9). */
export const VERSIONS = {
  geometry: GEOMETRY_VERSION,
  quality: QUALITY_VERSION,
  scoring: PRELIMINARY_SCORING_ARTIFACT.scoringVersion,
  rating: RATING_RULES_VERSION,
  avatar: 'glb-v1.0',
} as const;

/** Тайм-ауты v1.0 (Implementation Decisions §5, Math Model §8.3), в миллисекундах. */
export const TIMEOUTS = {
  invitationTtlMs: 60_000,
  cameraReadinessMs: 30_000,
  initialConnectMs: 25_000,
  reconnectGraceMs: 20_000,
  maxBattleMs: 120_000,
  nonceTtlMs: 120_000,
  /** Общий лимит анализа на участника (Implementation Decisions §4). */
  analysisLimitMs: 20_000,
} as const;

export const SCAN = {
  fps: 10,
  durationMs: 4_000,
  maxFrames: 40,
  minValidFrames: 24,
  maxAttempts: 2,
} as const;

// ---- Battle state machine (Diagrams 07A/07B, FR-20, Math Model §8.2) ----

export const BATTLE_STATUSES = [
  'PENDING',
  'ACCEPTED',
  'DECLINED',
  'EXPIRED',
  'CONNECTING',
  'ACTIVE',
  'RECONNECTING',
  'SCANNING',
  'EVALUATING',
  'COMPLETED',
  'COMPLETED_UNRANKED',
  'CONNECT_FAILED',
  'CAMERA_ERROR',
  'NO_VALID_SCAN',
  'ABORTED',
  'FAILED_PROCESSING',
] as const;
export type BattleStatus = (typeof BATTLE_STATUSES)[number];

export const TERMINAL_STATUSES: ReadonlySet<BattleStatus> = new Set<BattleStatus>([
  'DECLINED',
  'EXPIRED',
  'COMPLETED',
  'COMPLETED_UNRANKED',
  'CONNECT_FAILED',
  'CAMERA_ERROR',
  'NO_VALID_SCAN',
  'ABORTED',
  'FAILED_PROCESSING',
]);

export type BattleOutcome = 'A_WIN' | 'B_WIN' | 'DRAW' | 'NO_RATING';
export type ParticipantResult = 'WIN' | 'LOSS' | 'DRAW';

/** Детерминированные коды ошибок (FR-25, Face Geometry Spec §9). */
export const ERROR_CODES = [
  'CAMERA_PERMISSION_DENIED',
  'NO_FACE',
  'MULTIPLE_FACES',
  'POSE_OUT_OF_RANGE',
  'LOW_LIGHT_OR_BLUR',
  'INSUFFICIENT_FRAMES',
  'QUALITY_UNSTABLE',
  'VERSION_MISMATCH',
  'NONCE_REPLAY',
  'CONNECT_FAILED',
  'RECONNECT_TIMEOUT',
  'INVALID_GLB',
  // Дополнительные технические коды прототипа:
  'CAMERA_TIMEOUT',
  'NONCE_EXPIRED',
  'INVALID_SCORE_INPUT',
  'NOT_PARTICIPANT',
  'INVALID_STATE',
  'MAX_DURATION',
  'PARTICIPANT_LEFT',
  'TIMESTAMP_OUT_OF_WINDOW',
  'NO_VALID_SCAN',
  'MODEL_INTEGRITY_FAILED',
  'VALIDATION',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const ERROR_MESSAGES_RU: Record<ErrorCode, string> = {
  CAMERA_PERMISSION_DENIED: 'Браузер не дал доступ к камере. Разрешите камеру в настройках сайта и обновите страницу.',
  NO_FACE: 'Лицо не найдено. Переместитесь в центр кадра.',
  MULTIPLE_FACES: 'В кадре больше одного лица. Оставьте в кадре только себя.',
  POSE_OUT_OF_RANGE: 'Голова повёрнута или наклонена. Смотрите прямо в камеру.',
  LOW_LIGHT_OR_BLUR: 'Недостаточное качество кадра. Повернитесь к источнику света.',
  INSUFFICIENT_FRAMES: 'Слишком мало валидных кадров (нужно не менее 24 из 40). Повторите скан.',
  QUALITY_UNSTABLE: 'Измерения нестабильны. Не двигайтесь во время скана.',
  VERSION_MISMATCH: 'Версия клиента не поддерживается сервером. Обновите страницу.',
  NONCE_REPLAY: 'Повторная отправка результата отклонена.',
  CONNECT_FAILED: 'Не удалось установить видеосвязь за 25 секунд.',
  RECONNECT_TIMEOUT: 'Соединение не восстановилось за 20 секунд.',
  INVALID_GLB: 'Файл модели не прошёл проверку.',
  CAMERA_TIMEOUT: 'Камера не была готова за 30 секунд.',
  NONCE_EXPIRED: 'Срок действия скана истёк. Повторите скан.',
  INVALID_SCORE_INPUT: 'Метрики вне допустимого диапазона.',
  NOT_PARTICIPANT: 'Вы не участник этого батла.',
  INVALID_STATE: 'Действие недоступно в текущем состоянии батла.',
  MAX_DURATION: 'Превышена максимальная длительность батла (120 секунд).',
  PARTICIPANT_LEFT: 'Участник покинул батл.',
  TIMESTAMP_OUT_OF_WINDOW: 'Время скана вне допустимого окна. Проверьте часы устройства.',
  NO_VALID_SCAN: 'Попытки скана исчерпаны: валидный результат не получен.',
  MODEL_INTEGRITY_FAILED: 'Файл модели Face Landmarker не прошёл проверку checksum.',
  VALIDATION: 'Данные скана не прошли проверку сервера.',
};

/** modelHash dev-заглушки сканера. Сервер принимает его только вне production (DEV_ALLOW_MOCK_SCANNER). */
export const DEV_MOCK_SCANNER_HASH = 'sha256:dev-mock-scanner-not-for-production';

// ---- Feature Vector (Face Geometry Spec §8) ----

export const METRIC_IDS = ['G01', 'G02', 'G03', 'G04', 'G05', 'G06', 'G07', 'G08'] as const;
export type MetricId = (typeof METRIC_IDS)[number];
export type Metrics = Record<MetricId, number>;

export interface FeatureVector {
  battleId: string;
  /** Не источник идентичности: сервер берёт пользователя из сессии и отклоняет несовпадение. */
  participantId?: string;
  challengeNonce: string;
  capturedAt: string;
  geometryVersion: string;
  modelHash: string;
  qualityVersion: string;
  validFrameCount: number;
  metrics: Metrics;
  qualityFlags: string[];
  clientIntegrity: 'UNVERIFIED_CLIENT';
}

/** Интерфейс клиентского сканера; реализацию на MediaPipe даёт пакет face-engine. */
export interface ScanProgress {
  attempt: number;
  framesProcessed: number;
  validFrames: number;
  lastRejectReason?: ErrorCode;
}
export type ScanResult = { ok: true; vector: FeatureVector } | { ok: false; code: ErrorCode };
export interface FaceScanner {
  readonly name: string;
  readonly isMock: boolean;
  scan(
    video: HTMLVideoElement,
    ctx: { battleId: string; challengeNonce: string; attempt: number },
    onProgress?: (p: ScanProgress) => void,
  ): Promise<ScanResult>;
}

// ---- API DTOs ----

/** Опубликованная 3D-модель участника топ-10. Высоты в метрах. */
export interface AvatarDto {
  modelUrl: string;
  photoUrl: string | null;
  height: number | null;
  eyeHeight: number | null;
}

export interface ReviewDto {
  username: string;
  stars: number;
  text: string;
  updatedAt: string;
}

export interface SiteStats {
  players: number;
  battles: number;
  bestElo: number;
  online: number;
}

export interface PublicUser {
  id: string;
  username: string;
  group: string | null;
  eloRating: number;
  ratedBattlesCount: number;
  wins: number;
  losses: number;
  draws: number;
  battlesCount: number;
  rank: number | null;
  avatar: AvatarDto | null;
  createdAt: string;
}

export interface BattleParticipantDto {
  userId: string;
  username: string;
  role: 'challenger' | 'opponent';
  connectionStatus: string;
  scanStatus: string;
  attempts: number;
  finalScore: number | null;
  ratingDelta: number | null;
  ratingBefore: number | null;
  ratingAfter: number | null;
}

export interface BattleDto {
  id: string;
  /** Время сервера: часы на компьютере участника могут спешить или отставать. */
  serverTime: string;
  status: BattleStatus;
  outcome: BattleOutcome | null;
  winnerId: string | null;
  errorCode: ErrorCode | null;
  ratingEligible: boolean;
  scoringMode: ScoringMode;
  versions: { geometry: string; quality: string; scoring: string; rating: string };
  /** Увеличивается при каждой (пере)готовности камеры участника: сигнал инициатору пересоздать offer. */
  rtcEpoch: number;
  deadlines: { invite: string | null; camera: string | null; connect: string | null; reconnect: string | null; max: string | null };
  inviteExpiresAt: string;
  acceptedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  participants: BattleParticipantDto[];
}

// ---- Socket.IO events ----

export interface ServerToClientEvents {
  'invite:new': (battle: BattleDto) => void;
  'battle:update': (battle: BattleDto) => void;
  'rtc:signal': (msg: { battleId: string; from: string; data: RtcSignal }) => void;
  'scan:nonce': (msg: { battleId: string; challengeNonce: string; attempt: number; expiresAt: string }) => void;
  'error:event': (msg: { code: ErrorCode | string; message: string }) => void;
}

export type RtcSignal =
  | { type: 'offer'; sdp: string }
  | { type: 'answer'; sdp: string }
  | { type: 'ice'; candidate: RTCIceCandidateInit };

export type Ack<T = unknown> = (res: { ok: true; data?: T } | { ok: false; code: string; message: string }) => void;

export interface ClientToServerEvents {
  'battle:join': (msg: { battleId: string }, ack: Ack<BattleDto>) => void;
  'battle:camera-ready': (msg: { battleId: string }, ack: Ack) => void;
  'battle:camera-error': (msg: { battleId: string; code: ErrorCode }, ack: Ack) => void;
  'battle:peer-state': (msg: { battleId: string; state: 'connected' | 'disconnected' }, ack: Ack) => void;
  'battle:leave': (msg: { battleId: string }, ack: Ack) => void;
  'scan:request-nonce': (msg: { battleId: string }, ack: Ack<{ challengeNonce: string; attempt: number; expiresAt: string }>) => void;
  'scan:failed': (msg: { battleId: string; code: ErrorCode; attempt: number }, ack: Ack) => void;
  'scan:submit': (msg: FeatureVector, ack: Ack) => void;
  'rtc:signal': (msg: { battleId: string; data: RtcSignal }, ack?: Ack) => void;
}
