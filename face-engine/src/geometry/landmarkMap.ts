/**
 * Landmark mapping geometry-v1.0 (Face Geometry Spec §4). Индексы топологии MediaPipe Face Mesh.
 * «Правый/левый» — стороны СУБЪЕКТА на невидеркальном кадре.
 */
export const LM = {
  FACE_RIGHT: 234,
  FACE_LEFT: 454,
  FOREHEAD_TOP: 10,
  CHIN: 152,
  SUBNASAL: 2,
  NOSE_TIP: 1,
  NOSE_BRIDGE: 168,
  R_EYE_OUTER: 33,
  R_EYE_INNER: 133,
  L_EYE_OUTER: 263,
  L_EYE_INNER: 362,
  R_EYE_UPPER: 159,
  R_EYE_LOWER: 145,
  R_EYE_UPPER2: 158,
  R_EYE_LOWER2: 144,
  L_EYE_UPPER: 386,
  L_EYE_LOWER: 374,
  L_EYE_UPPER2: 385,
  L_EYE_LOWER2: 380,
  JAW_RIGHT: 172,
  JAW_LEFT: 397,
  MOUTH_RIGHT: 61,
  MOUTH_LEFT: 291,
  BROW_RIGHT: 70,
  BROW_LEFT: 300,
} as const;

/** Якоря центральной оси (least-squares line). */
export const MIDLINE_ANCHORS = [LM.NOSE_BRIDGE, LM.NOSE_TIP, LM.SUBNASAL, LM.CHIN] as const;

export interface SymmetryPair { right: number; left: number; neutralOnly?: boolean }
/** Пары симметрии (§4, «Пары для симметрии»). 61/291 — только при нейтральной мимике. */
export const SYMMETRY_PAIRS: readonly SymmetryPair[] = [
  { right: 33, left: 263 },
  { right: 133, left: 362 },
  { right: 159, left: 386 },
  { right: 145, left: 374 },
  { right: 70, left: 300 },
  { right: 234, left: 454 },
  { right: 172, left: 397 },
  { right: 61, left: 291, neutralOnly: true },
];

/** Все ID, используемые geometry-v1.0 (для проверки валидности кадра и overlay-теста). */
export const MAPPED_LANDMARK_IDS: readonly number[] = Array.from(new Set<number>(Object.values(LM))).sort((a, b) => a - b);
