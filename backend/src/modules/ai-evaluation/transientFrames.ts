import type { ParticipantFrames } from './provider.js';

// Frames live only in process memory. Never log or persist these buffers.
const frameStore = new Map<string, Map<string, Buffer[]>>();
const processingBattles = new Set<string>();
const frameTimers = new Map<string, ReturnType<typeof setTimeout>>();
const FRAME_TTL_MS = 60_000;

export function saveFrames(battleId: string, userId: string, frames: Buffer[]) {
  const participants = frameStore.get(battleId) ?? new Map<string, Buffer[]>();
  participants.set(userId, frames);
  frameStore.set(battleId, participants);
  const oldTimer = frameTimers.get(battleId);
  if (oldTimer) clearTimeout(oldTimer);
  const timer = setTimeout(() => clearFrames(battleId), FRAME_TTL_MS);
  timer.unref?.();
  frameTimers.set(battleId, timer);
}
export function getFrames(battleId: string): ParticipantFrames[] {
  const participants = frameStore.get(battleId);
  if (!participants) return [];
  return [...participants.entries()].map(([userId, frames]) => ({ userId, frames }));
}
export function hasBothFrameSets(battleId: string, participantIds: string[]) {
  const participants = frameStore.get(battleId);
  return !!participants && participantIds.every((id) => participants.has(id));
}
export function markProcessing(battleId: string) {
  if (processingBattles.has(battleId)) return false;
  processingBattles.add(battleId);
  return true;
}
export function isProcessing(battleId: string) { return processingBattles.has(battleId); }
export function clearFrames(battleId: string) {
  const timer = frameTimers.get(battleId);
  if (timer) clearTimeout(timer);
  frameTimers.delete(battleId);
  const participants = frameStore.get(battleId);
  participants?.clear();
  frameStore.delete(battleId);
  processingBattles.delete(battleId);
}
