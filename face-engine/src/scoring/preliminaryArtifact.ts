import type { ScoringArtifact } from './artifact.js';
import { GEOMETRY_VERSION } from '../versions.js';

/**
 * Рабочие шкалы Face Score до калибровки (mode: 'preliminary').
 *
 * Откуда числа (подробно: README, «Шкалы score-v1.1-preliminary»):
 *  - Середина и ширина шкал: медиана и разброс G01–G08 на 907 фотографиях Open Images (одно лицо, взгляд прямо),
 *    пересчитанные на расстояние веб-камеры (~48 см), потому что вблизи лицо на снимке выглядит уже.
 *  - G01, G02, G04, G07: лучше всего значения, близкие к средним (Pallett et al., 2010; для G04 также arXiv 2602.13368).
 *  - G03: глаза крупнее среднего получают больше (PMC10643417). G05: наклон внешнего уголка вверх получает больше
 *    (Bashour & Geist, 2007). Слишком большие значения снова теряют баллы.
 *  - G06, G08: чем меньше асимметрия, тем больше баллов.
 *
 * Направления взяты из исследований, но форма кривых выбрана вручную: на оценках людей они НЕ проверены.
 * Веса и состав компонентов: строго Scoring Spec §3. Любое изменение чисел = новая scoringVersion.
 */
export const PRELIMINARY_SCORING_ARTIFACT: ScoringArtifact = Object.freeze({
  scoringVersion: 'score-v1.1-preliminary',
  geometryVersion: GEOMETRY_VERSION,
  mode: 'preliminary',
  weights: { proportion: 0.2, eyes: 0.25, canthal: 0.15, jaw: 0.2, symmetry: 0.2 },
  componentWeights: { P: [0.5, 0.5], E: [0.5, 0.5], C: [0.7, 0.3] },
  utilityCurves: {
    G01: { knots: [[0.63, 20], [0.74, 95], [0.78, 95], [0.89, 20]] },
    G02: { knots: [[0.34, 20], [0.402, 95], [0.424, 95], [0.486, 20]] },
    G03: { knots: [[0.17, 20], [0.207, 70], [0.228, 95], [0.254, 70]] },
    G04: { knots: [[0.395, 20], [0.462, 95], [0.486, 95], [0.553, 20]] },
    G05: { knots: [[-4, 20], [2.9, 70], [6, 95], [11, 55]] },
    G06: { knots: [[0.6, 95], [1.6, 70], [5, 20]] },
    G07: { knots: [[0.762, 20], [0.821, 95], [0.843, 95], [0.902, 20]] },
    G08: { knots: [[0.012, 95], [0.022, 72], [0.06, 20]] },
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
  /** Медиана и межквартильный размах измеренной выборки (для расстояния веб-камеры). */
  normalization: {
    G01: { median: 0.7612, iqr: 0.0566 },
    G02: { median: 0.4133, iqr: 0.0312 },
    G03: { median: 0.2076, iqr: 0.0178 },
    G04: { median: 0.4744, iqr: 0.0339 },
    G05: { median: 2.8687, iqr: 2.9792 },
    G06: { median: 0.8935, iqr: 1.115 },
    G07: { median: 0.8323, iqr: 0.0302 },
    G08: { median: 0.0144, iqr: 0.0116 },
  },
  calibrationDatasetId: null,
  validationMetrics: null,
  notes: 'Preliminary. Population-centred curves, not validated on human preferences. Not for public ranked mode.',
} as ScoringArtifact);
