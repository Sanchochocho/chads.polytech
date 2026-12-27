import { ArtifactScoringEngine, PRELIMINARY_SCORING_ARTIFACT, type ScoringArtifact } from '@mogg/face-engine';

/**
 * Scoring Engine сервера: неизменяемый scoring artifact из @mogg/face-engine.
 * До калибровки utility curves работают предварительные шкалы (mode='preliminary'):
 * результат показывается, но Elo не меняется (Scoring Spec §10, Math Model §10.2).
 */
export type ServerScoringEngine = ArtifactScoringEngine;

export function createScoringEngine(artifact: ScoringArtifact = PRELIMINARY_SCORING_ARTIFACT): ServerScoringEngine {
  return new ArtifactScoringEngine(artifact);
}
