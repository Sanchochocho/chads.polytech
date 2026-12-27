/** Версии артефактов (Implementation Decisions §9). Любое изменение формул/порогов = новая версия. */
/** geom-v1.1: из G08 (симметрия) убран поворот головы, см. compensateYaw() в geometry/metrics.ts. */
export const GEOMETRY_VERSION = 'geom-v1.1';
/** quality-v1.1: окно высоты лица 40–60% кадра (решение владельца 08.12.2026, вместо ≥30% в v1.0). */
export const QUALITY_VERSION = 'quality-v1.1';
export const RATING_RULES_VERSION = 'elo-v1.0';

/** Зафиксированный model asset Face Landmarker (float16, v1). Проверяется по SHA-256 при загрузке. */
export const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
export const FACE_MODEL_SHA256 = 'sha256:64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff';

/** Версия @mediapipe/tasks-vision зафиксирована в package.json/package-lock.json (exact). */
export const TASKS_VISION_VERSION = '1.3.0';
