import { ArtifactScoringEngine, MOCK_SCORING_ARTIFACT, type ScoringArtifact } from '@mogg/face-engine';

/**
 * Scoring Engine сервера: неизменяемый scoring artifact из @mogg/face-engine.
 * До калибровки utility curves используется MOCK_SCORING_ARTIFACT (mode='mock'):
 * результат показывается, но Elo не меняется (Scoring Spec §10, Math Model §10.2).
 */
export type ServerScoringEngine = ArtifactScoringEngine;

export function createScoringEngine(artifact: ScoringArtifact = MOCK_SCORING_ARTIFACT): ServerScoringEngine {
  return new ArtifactScoringEngine(artifact);
}
