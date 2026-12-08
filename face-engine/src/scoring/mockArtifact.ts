import type { ScoringArtifact } from './artifact.js';
import { GEOMETRY_VERSION } from '../versions.js';

/**
 * MOCK / DEVELOPMENT scoring artifact.
 *
 * ВНИМАНИЕ: utility curves ниже НЕ откалиброваны и не являются «идеальными пропорциями».
 * Это временные кривые только для разработки и демонстрации арифметики Score
 * (Scoring Spec §10 «Если калибровки нет», Math Model §10.2 п.6). В режиме mock Elo не меняется.
 *
 * Как выбраны mock-кривые (допущение A1):
 *  - опорные точки ref для G01–G05, G07 = значения тех же метрик на canonical face model MediaPipe
 *    (усреднённая модель топологии, а не эталон красоты) при проекции с 45 см, округлённые; кривая — треугольник 20→80→20;
 *  - для ошибок G06 (асимметрия наклона) и G08 (симметрия) — убывающая прямая 90→20.
 */
export const MOCK_SCORING_ARTIFACT: ScoringArtifact = Object.freeze({
  scoringVersion: 'score-v1.0-mock',
  geometryVersion: GEOMETRY_VERSION,
  mode: 'mock',
  weights: { proportion: 0.2, eyes: 0.25, canthal: 0.15, jaw: 0.2, symmetry: 0.2 },
  componentWeights: { P: [0.5, 0.5], E: [0.5, 0.5], C: [0.7, 0.3] },
  utilityCurves: {
    G01: { knots: [[0.6, 20], [0.74, 80], [0.88, 20]] },
    G02: { knots: [[0.33, 20], [0.41, 80], [0.49, 20]] },
    G03: { knots: [[0.13, 20], [0.19, 80], [0.25, 20]] },
    G04: { knots: [[0.39, 20], [0.47, 80], [0.55, 20]] },
    G05: { knots: [[-6, 20], [1, 80], [8, 20]] },
    G06: { knots: [[0, 90], [6, 20]] },
    G07: { knots: [[0.67, 20], [0.81, 80], [0.95, 20]] },
    G08: { knots: [[0, 90], [0.06, 20]] },
  },
  inputRanges: {
    G01: [0.4, 1.4],
    G02: [0.15, 0.65],
    G03: [0.08, 0.4],
    G04: [0.2, 0.75],
    G05: [-25, 25],
    G06: [0, 25],
    G07: [0.4, 1.1],
    G08: [0, 0.3],
  },
  calibrationDatasetId: null,
  validationMetrics: null,
  notes: 'DEVELOPMENT ONLY. Not calibrated. Must not be used for public ranked mode.',
} as ScoringArtifact);
