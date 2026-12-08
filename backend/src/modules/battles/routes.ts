import { Router } from 'express';
import sharp from 'sharp';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import { AppError, asyncHandler } from '../../middleware/errors.js';
import { requireAuth } from '../../middleware/security.js';
import { emitToUser, getIO } from '../realtime/socket.js';
import { createAiProvider } from '../ai-evaluation/provider.js';
import { clearFrames, getFrames, hasBothFrameSets, markProcessing, saveFrames } from '../ai-evaluation/transientFrames.js';
import { calculateElo, resolveOutcome } from '../rating/elo.js';

const router = Router();
const activeStates = ['PENDING', 'ACCEPTED', 'WAITING', 'ACTIVE', 'EVALUATING'] as const;
const evaluationProvider = createAiProvider();

async function getParticipantBattle(battleId: string, userId: string) {
  const battle = await prisma.battle.findUnique({
    where: { id: battleId },
    include: { challenger: { select: { id: true, username: true, avatarUrl: true, rating: true, isAdultConfirmed: true } }, opponent: { select: { id: true, username: true, avatarUrl: true, rating: true, isAdultConfirmed: true } }, aiEvaluations: true, ratingEvents: true },
  });
  if (!battle) throw new AppError(404, 'BATTLE_NOT_FOUND', 'Батл не найден');
  if (battle.challengerId !== userId && battle.opponentId !== userId) throw new AppError(403, 'BATTLE_FORBIDDEN', 'Вы не являетесь участником этого батла');
  return battle;
}

function serializeBattle(battle: Awaited<ReturnType<typeof getParticipantBattle>>, viewerId: string) {
  const isChallenger = battle.challengerId === viewerId;
  const myConsent = isChallenger ? battle.challengerAiConsent : battle.opponentAiConsent;
  const opponentConsent = isChallenger ? battle.opponentAiConsent : battle.challengerAiConsent;
  const me = isChallenger ? battle.challenger : battle.opponent;
  const opponent = isChallenger ? battle.opponent : battle.challenger;
  return {
    id: battle.id,
    status: battle.status,
    role: isChallenger ? 'challenger' : 'opponent',
    is_challenger: isChallenger,
    ai_enabled: battle.aiEnabled,
    my_consent: myConsent,
    opponent_consent: opponentConsent,
    consent_version: battle.consentVersion,
    me: { id: me.id, username: me.username, avatar_url: me.avatarUrl, rating: me.rating, is_adult_confirmed: me.isAdultConfirmed },
    opponent: { id: opponent.id, username: opponent.username, avatar_url: opponent.avatarUrl, rating: opponent.rating, is_adult_confirmed: opponent.isAdultConfirmed },
    invitation_expires_at: battle.invitationExpiresAt.toISOString(),
    started_at: battle.startedAt?.toISOString() ?? null,
    completed_at: battle.completedAt?.toISOString() ?? null,
    result_type: battle.resultType,
    score_difference: battle.scoreDifference,
    scores: battle.aiEvaluations.filter((entry) => entry.status === 'SUCCEEDED').map((entry) => ({ user_id: entry.userId, score: entry.score, notes: entry.presentationNotes })),
    rating_changes: battle.ratingEvents.map((entry) => ({ user_id: entry.userId, old_rating: entry.oldRating, new_rating: entry.newRating, delta: entry.delta })),
    frame_submissions: (() => {
      const submitted = new Set(getFrames(battle.id).map((entry) => entry.userId));
      return { my_submitted: submitted.has(viewerId), opponent_submitted: submitted.has(opponent.id) };
    })(),
  };
}

async function saveFailedEvaluation(battleId: string, participantIds: string[], error: unknown) {
  const message = error instanceof Error ? error.message : 'AI evaluation failed';
  await prisma.$transaction(async (tx) => {
    const battle = await tx.battle.findUnique({ where: { id: battleId }, select: { status: true } });
    if (!battle || !['EVALUATING', 'ACTIVE'].includes(battle.status)) return;
    for (const userId of participantIds) {
      await tx.aiEvaluation.upsert({
        where: { battleId_userId: { battleId, userId } },
        create: { battleId, userId, status: 'FAILED', score: null, presentationNotes: null, provider: env.AI_PROVIDER, model: env.AI_MODEL, promptVersion: 'mogg-presentation-v1' },
        update: { status: 'FAILED', score: null, presentationNotes: null, provider: env.AI_PROVIDER, model: env.AI_MODEL, promptVersion: 'mogg-presentation-v1' },
      });
    }
    await tx.battle.update({ where: { id: battleId }, data: { status: 'FAILED', resultType: 'NO_RATING', winnerId: null, scoreDifference: null, completedAt: new Date(), aiEnabled: false } });
  });
  const battle = await prisma.battle.findUnique({ where: { id: battleId }, include: { aiEvaluations: true, ratingEvents: true } });
  if (battle && battle.status === 'FAILED') {
    const result = { battleId, status: 'FAILED', result_type: 'NO_RATING', message: 'AI-оценка недоступна. Рейтинг не изменён.' };
    getIO().to(`battle:${battleId}`).emit('battle:result', result);
    emitToUser(battle.challengerId, 'leaderboard:updated', { reason: 'battle_failed', battleId });
    emitToUser(battle.opponentId, 'leaderboard:updated', { reason: 'battle_failed', battleId });
  }
  // Keep only a safe server-side log message; never log frame contents.
  console.warn(`[AI] Battle ${battleId} evaluation failed: ${message}`);
}

async function finalizeSuccessfulEvaluation(battleId: string, result: Awaited<ReturnType<typeof evaluationProvider.evaluateBattle>>) {
  const participantA = result.results[0];
  const participantB = result.results[1];
  if (!participantA || !participantB || participantA.userId === participantB.userId) throw new Error('AI result participants are invalid');
  const completed = await prisma.$transaction(async (tx) => {
    const battle = await tx.battle.findUnique({ where: { id: battleId }, include: { challenger: true, opponent: true } });
    if (!battle) throw new Error('Battle no longer exists');
    if (battle.status === 'COMPLETED') return { battle, alreadyCompleted: true, changeA: null, changeB: null, resultType: battle.resultType };
    if (battle.status !== 'EVALUATING') throw new Error('Battle is not evaluating any more');
    const aScore = result.results.find((entry) => entry.userId === battle.challengerId);
    const bScore = result.results.find((entry) => entry.userId === battle.opponentId);
    if (!aScore || !bScore) throw new Error('AI result does not include both match participants');
    if ((await tx.ratingEvent.count({ where: { battleId } })) > 0) throw new Error('Rating event already exists for this battle');
    const outcome = resolveOutcome(aScore.score, bScore.score);
    const elo = calculateElo(battle.challenger.rating, battle.opponent.rating, outcome, 32);
    const now = new Date();
    for (const entry of result.results) {
      await tx.aiEvaluation.upsert({
        where: { battleId_userId: { battleId, userId: entry.userId } },
        create: { battleId, userId: entry.userId, score: entry.score, presentationNotes: entry.presentationNotes, provider: result.provider, model: result.model, promptVersion: result.promptVersion, status: 'SUCCEEDED' },
        update: { score: entry.score, presentationNotes: entry.presentationNotes, provider: result.provider, model: result.model, promptVersion: result.promptVersion, status: 'SUCCEEDED' },
      });
    }
    await tx.user.update({ where: { id: battle.challengerId }, data: {
      rating: elo.ratingA, battlesPlayed: { increment: 1 },
      ...(outcome === 'A_WIN' ? { wins: { increment: 1 } } : outcome === 'B_WIN' ? { losses: { increment: 1 } } : { draws: { increment: 1 } }),
    } });
    await tx.user.update({ where: { id: battle.opponentId }, data: {
      rating: elo.ratingB, battlesPlayed: { increment: 1 },
      ...(outcome === 'B_WIN' ? { wins: { increment: 1 } } : outcome === 'A_WIN' ? { losses: { increment: 1 } } : { draws: { increment: 1 } }),
    } });
    await tx.ratingEvent.createMany({ data: [
      { battleId, userId: battle.challengerId, oldRating: battle.challenger.rating, newRating: elo.ratingA, delta: elo.deltaA },
      { battleId, userId: battle.opponentId, oldRating: battle.opponent.rating, newRating: elo.ratingB, delta: elo.deltaB },
    ] });
    const winnerId = outcome === 'A_WIN' ? battle.challengerId : outcome === 'B_WIN' ? battle.opponentId : null;
    const updated = await tx.battle.update({ where: { id: battleId }, data: { status: 'COMPLETED', resultType: outcome === 'DRAW' ? 'DRAW' : 'WIN', winnerId, scoreDifference: Math.abs(aScore.score - bScore.score), completedAt: now, aiEnabled: true } });
    return { battle: updated, alreadyCompleted: false, changeA: { ...elo, rating: elo.ratingA, delta: elo.deltaA }, changeB: { ...elo, rating: elo.ratingB, delta: elo.deltaB }, resultType: outcome };
  });
  if (completed.alreadyCompleted) return;
  const payload = {
    battleId,
    status: 'COMPLETED',
    result_type: completed.resultType === 'DRAW' ? 'DRAW' : 'WIN',
    winner_id: completed.battle.winnerId,
    scores: result.results.map((entry) => ({ user_id: entry.userId, score: entry.score, notes: entry.presentationNotes })),
    rating_changes: [
      { user_id: completed.battle.challengerId, old_rating: completed.changeA!.rating - completed.changeA!.delta, new_rating: completed.changeA!.rating, delta: completed.changeA!.delta },
      { user_id: completed.battle.opponentId, old_rating: completed.changeB!.rating - completed.changeB!.delta, new_rating: completed.changeB!.rating, delta: completed.changeB!.delta },
    ],
  };
  getIO().to(`battle:${battleId}`).emit('battle:result', payload);
  emitToUser(completed.battle.challengerId, 'leaderboard:updated', { reason: 'battle_completed', battleId });
  emitToUser(completed.battle.opponentId, 'leaderboard:updated', { reason: 'battle_completed', battleId });
}

async function runEvaluation(battleId: string) {
  const participants = getFrames(battleId);
  if (participants.length !== 2 || participants.some((entry) => entry.frames.length !== 3)) {
    clearFrames(battleId);
    return;
  }
  try {
    await prisma.battle.updateMany({ where: { id: battleId, status: 'ACTIVE' }, data: { status: 'EVALUATING' } });
    getIO().to(`battle:${battleId}`).emit('battle:evaluation_started', { battleId, status: 'EVALUATING' });
    let result;
    try { result = await evaluationProvider.evaluateBattle({ battleId, participants }); }
    catch (firstError) {
      if (!env.AI_API_KEY) throw firstError;
      await new Promise((resolve) => setTimeout(resolve, 450));
      result = await evaluationProvider.evaluateBattle({ battleId, participants });
    }
    await finalizeSuccessfulEvaluation(battleId, result);
  } catch (error) {
    await saveFailedEvaluation(battleId, participants.map((entry) => entry.userId), error).catch(() => undefined);
  } finally {
    clearFrames(battleId);
  }
}

router.post('/invitations', requireAuth, asyncHandler(async (req, res) => {
  const body = z.object({ opponent_id: z.string().uuid() }).parse(req.body);
  if (body.opponent_id === req.authUser!.id) throw new AppError(400, 'SELF_INVITE', 'Нельзя пригласить самого себя');
  const opponent = await prisma.user.findUnique({ where: { id: body.opponent_id }, select: { id: true, username: true } });
  if (!opponent) throw new AppError(404, 'USER_NOT_FOUND', 'Пользователь не найден');
  const now = new Date();
  await prisma.battle.updateMany({ where: { status: 'PENDING', invitationExpiresAt: { lte: now } }, data: { status: 'EXPIRED' } });
  const existing = await prisma.battle.findFirst({ where: {
    status: { in: [...activeStates] },
    OR: [{ challengerId: req.authUser!.id, opponentId: body.opponent_id }, { challengerId: body.opponent_id, opponentId: req.authUser!.id }],
  } });
  if (existing) throw new AppError(409, 'ACTIVE_INVITATION_EXISTS', 'Между вами уже есть активное приглашение или батл');
  const battle = await prisma.battle.create({ data: { challengerId: req.authUser!.id, opponentId: body.opponent_id, invitationExpiresAt: new Date(now.getTime() + env.INVITATION_TTL_SECONDS * 1000) } });
  const payload = { id: battle.id, battle_id: battle.id, status: battle.status, invitation_expires_at: battle.invitationExpiresAt.toISOString(), challenger: { id: req.authUser!.id, username: req.authUser!.username } };
  emitToUser(body.opponent_id, 'battle:invitation_received', payload);
  res.status(201).json({ battle: payload });
}));

async function getInvitations(userId: string, incoming: boolean) {
  await prisma.battle.updateMany({ where: { status: 'PENDING', invitationExpiresAt: { lte: new Date() } }, data: { status: 'EXPIRED' } });
  const rows = await prisma.battle.findMany({
    where: { status: { in: ['PENDING', 'ACCEPTED', 'WAITING', 'ACTIVE', 'EVALUATING', 'COMPLETED', 'FAILED', 'DECLINED', 'EXPIRED', 'CANCELLED'] }, ...(incoming ? { opponentId: userId } : { challengerId: userId }) },
    orderBy: { createdAt: 'desc' }, take: 30,
    include: { challenger: { select: { id: true, username: true, avatarUrl: true, rating: true } }, opponent: { select: { id: true, username: true, avatarUrl: true, rating: true } } },
  });
  return rows.map((battle) => {
    const participant = incoming ? battle.challenger : battle.opponent;
    return {
      id: battle.id,
      battle_id: battle.id,
      status: battle.status,
      expires_at: battle.invitationExpiresAt.toISOString(),
      created_at: battle.createdAt.toISOString(),
      user: { id: participant.id, username: participant.username, avatar_url: participant.avatarUrl, rating: participant.rating },
    };
  });
}
router.get('/invitations/incoming', requireAuth, asyncHandler(async (req, res) => res.json({ invitations: await getInvitations(req.authUser!.id, true) })));
router.get('/invitations/outgoing', requireAuth, asyncHandler(async (req, res) => res.json({ invitations: await getInvitations(req.authUser!.id, false) })));

router.post('/:id/accept', requireAuth, asyncHandler(async (req, res) => {
  const battleId = z.string().uuid().parse(req.params.id);
  const battle = await prisma.battle.findUnique({ where: { id: battleId } });
  if (!battle) throw new AppError(404, 'BATTLE_NOT_FOUND', 'Приглашение не найдено');
  if (battle.opponentId !== req.authUser!.id) throw new AppError(403, 'NOT_INVITED_USER', 'Только получатель может принять приглашение');
  // The incoming list and global toast can both trigger this action; accepting is idempotent.
  if (['ACCEPTED', 'WAITING', 'ACTIVE', 'EVALUATING'].includes(battle.status)) {
    res.json({ battle: { id: battle.id, status: battle.status } });
    return;
  }
  if (battle.status !== 'PENDING') throw new AppError(409, 'INVITATION_NOT_PENDING', 'Приглашение уже обработано');
  if (battle.invitationExpiresAt <= new Date()) {
    await prisma.battle.updateMany({ where: { id: battle.id, status: 'PENDING' }, data: { status: 'EXPIRED' } });
    throw new AppError(410, 'INVITATION_EXPIRED', 'Срок приглашения истёк');
  }
  const accepted = await prisma.battle.updateMany({ where: { id: battle.id, status: 'PENDING', invitationExpiresAt: { gt: new Date() } }, data: { status: 'ACCEPTED' } });
  const latest = await prisma.battle.findUnique({ where: { id: battle.id } });
  if (!latest) throw new AppError(404, 'BATTLE_NOT_FOUND', 'Приглашение не найдено');
  if (!accepted.count && !['ACCEPTED', 'WAITING', 'ACTIVE', 'EVALUATING'].includes(latest.status)) {
    throw new AppError(409, 'INVITATION_NOT_PENDING', 'Приглашение уже обработано или истекло');
  }
  const payload = { battleId: latest.id, status: latest.status };
  emitToUser(latest.challengerId, 'battle:invitation_updated', payload);
  emitToUser(latest.opponentId, 'battle:invitation_updated', payload);
  res.json({ battle: { id: latest.id, status: latest.status } });
}));

router.post('/:id/decline', requireAuth, asyncHandler(async (req, res) => {
  const battle = await prisma.battle.findUnique({ where: { id: z.string().uuid().parse(req.params.id) } });
  if (!battle) throw new AppError(404, 'BATTLE_NOT_FOUND', 'Приглашение не найдено');
  if (battle.opponentId !== req.authUser!.id) throw new AppError(403, 'NOT_INVITED_USER', 'Только адресат может отклонить приглашение');
  if (battle.status === 'DECLINED') {
    res.json({ battle: { id: battle.id, status: battle.status } });
    return;
  }
  if (battle.status !== 'PENDING') throw new AppError(409, 'INVITATION_NOT_PENDING', 'Приглашение уже обработано');
  const declined = await prisma.battle.updateMany({ where: { id: battle.id, status: 'PENDING' }, data: { status: 'DECLINED', completedAt: new Date() } });
  const latest = await prisma.battle.findUnique({ where: { id: battle.id } });
  if (!latest) throw new AppError(404, 'BATTLE_NOT_FOUND', 'Приглашение не найдено');
  if (!declined.count && latest.status !== 'DECLINED') throw new AppError(409, 'INVITATION_NOT_PENDING', 'Приглашение уже обработано');
  const payload = { battleId: latest.id, status: latest.status };
  emitToUser(latest.challengerId, 'battle:invitation_updated', payload);
  emitToUser(latest.opponentId, 'battle:invitation_updated', payload);
  res.json({ battle: { id: latest.id, status: latest.status } });
}));

router.post('/:id/cancel', requireAuth, asyncHandler(async (req, res) => {
  const battle = await getParticipantBattle(z.string().uuid().parse(req.params.id), req.authUser!.id);
  if (battle.status === 'EVALUATING') {
    // The selected frames have already been sent to the provider. Let the evaluation finish,
    // but allow the participant to leave the room without cancelling the result.
    res.json({ battle: { battleId: battle.id, status: battle.status }, message: 'AI-анализ уже выполняется. Можно закрыть комнату и открыть результат позже.' });
    return;
  }
  if (!['PENDING', 'ACCEPTED', 'WAITING', 'ACTIVE'].includes(battle.status)) {
    if (['CANCELLED', 'DECLINED', 'EXPIRED'].includes(battle.status)) {
      res.json({ battle: { battleId: battle.id, status: battle.status } });
      return;
    }
    throw new AppError(409, 'CANNOT_CANCEL', 'Этот батл уже нельзя отменить');
  }
  const update = await prisma.battle.updateMany({
    where: { id: battle.id, status: { in: ['PENDING', 'ACCEPTED', 'WAITING', 'ACTIVE'] } },
    data: { status: 'CANCELLED', aiEnabled: false, completedAt: new Date() },
  });
  if (!update.count) {
    // Two participants can leave at almost the same time. Treat an already-cancelled
    // battle as success instead of showing a misleading conflict to the second user.
    const latest = await prisma.battle.findUnique({ where: { id: battle.id }, select: { status: true } });
    if (latest?.status === 'CANCELLED') {
      res.json({ battle: { battleId: battle.id, status: 'CANCELLED' } });
      return;
    }
    if (latest?.status === 'EVALUATING') {
      res.json({ battle: { battleId: battle.id, status: 'EVALUATING' }, message: 'AI-анализ уже запущен и продолжится после выхода из комнаты.' });
      return;
    }
    throw new AppError(409, 'CANNOT_CANCEL', 'Состояние батла уже изменилось. Обнови страницу.');
  }
  clearFrames(battle.id);
  const payload = { battleId: battle.id, status: 'CANCELLED' };
  getIO().to(`battle:${battle.id}`).emit('battle:state_changed', payload);
  emitToUser(battle.challengerId, 'battle:invitation_updated', payload);
  emitToUser(battle.opponentId, 'battle:invitation_updated', payload);
  res.json({ battle: payload });
}));

router.get('/:id', requireAuth, asyncHandler(async (req, res) => {
  const battle = await getParticipantBattle(z.string().uuid().parse(req.params.id), req.authUser!.id);
  res.json({ battle: serializeBattle(battle, req.authUser!.id), ice_servers: [{ urls: env.STUN_URL }, ...(env.TURN_URL ? [{ urls: env.TURN_URL, username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL }] : [])] });
}));

router.post('/:id/consent', requireAuth, asyncHandler(async (req, res) => {
  const body = z.object({ consent: z.boolean() }).parse(req.body);
  const battle = await getParticipantBattle(z.string().uuid().parse(req.params.id), req.authUser!.id);
  if (battle.status !== 'ACTIVE') throw new AppError(409, 'BATTLE_NOT_ACTIVE', 'AI-согласие доступно только во время активного батла');
  if (body.consent && !req.authUser!.isAdultConfirmed) throw new AppError(403, 'ADULT_CONFIRMATION_REQUIRED', 'AI-анализ доступен только пользователям с подтверждением 18+');
  const isChallenger = battle.challengerId === req.authUser!.id;
  const data = isChallenger
    ? { challengerAiConsent: body.consent, challengerConsentAt: body.consent ? new Date() : null }
    : { opponentAiConsent: body.consent, opponentConsentAt: body.consent ? new Date() : null };
  const updated = await prisma.battle.update({ where: { id: battle.id }, data: { ...data, aiEnabled: body.consent && (isChallenger ? battle.opponentAiConsent : battle.challengerAiConsent) && battle.challenger.isAdultConfirmed && battle.opponent.isAdultConfirmed, consentVersion: 'ai-consent-v1' } });
  if (!body.consent) clearFrames(battle.id);
  getIO().to(`battle:${battle.id}`).emit('battle:state_changed', { battleId: battle.id, status: updated.status, aiEnabled: updated.aiEnabled });
  res.json({ ai_enabled: updated.aiEnabled, my_consent: body.consent, opponent_consent: isChallenger ? updated.opponentAiConsent : updated.challengerAiConsent });
}));

router.post('/:id/frames', requireAuth, asyncHandler(async (req, res) => {
  const battleId = z.string().uuid().parse(req.params.id);
  const body = z.object({ frames: z.array(z.string().max(1_450_000)).length(3) }).parse(req.body);
  const battle = await getParticipantBattle(battleId, req.authUser!.id);
  if (battle.status !== 'ACTIVE' || !battle.aiEnabled || !battle.challengerAiConsent || !battle.opponentAiConsent || !battle.challenger.isAdultConfirmed || !battle.opponent.isAdultConfirmed) {
    throw new AppError(403, 'AI_NOT_ENABLED', 'Нужны совершеннолетие и отдельное согласие обоих участников');
  }
  const frames: Buffer[] = [];
  for (const dataUrl of body.frames) {
    const match = /^data:image\/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) throw new AppError(400, 'INVALID_FRAME', 'Кадр должен быть изображением JPEG, PNG или WebP в формате data URL');
    const raw = Buffer.from(match[1]!, 'base64');
    if (!raw.length || raw.length > 1_000_000) throw new AppError(413, 'FRAME_TOO_LARGE', 'Размер каждого кадра не должен превышать 1 МБ');
    const normalized = await sharp(raw, { limitInputPixels: 3_000_000 }).rotate().resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 72, mozjpeg: true }).toBuffer();
    frames.push(normalized);
  }
  saveFrames(battle.id, req.authUser!.id, frames);
  const participantIds = [battle.challengerId, battle.opponentId];
  const submittedUserIds = getFrames(battle.id).map((entry) => entry.userId);
  const ready = hasBothFrameSets(battle.id, participantIds);
  const progressPayload = { battleId: battle.id, submittedUserIds, submittedCount: submittedUserIds.length };
  getIO().to(`battle:${battle.id}`).emit('battle:frames_progress', progressPayload);
  res.status(202).json({ submitted: true, evaluation_started: ready, submitted_count: submittedUserIds.length, message: ready ? 'Оба набора кадров получены. Начинается AI-анализ.' : 'Твои три кадра получены. Ожидаем кадры второго участника.' });
  if (ready && markProcessing(battle.id)) void runEvaluation(battle.id);
}));

router.post('/:id/complete', requireAuth, asyncHandler(async (req, res) => {
  const battle = await getParticipantBattle(z.string().uuid().parse(req.params.id), req.authUser!.id);
  if (battle.status === 'COMPLETED' || battle.status === 'FAILED') {
    res.json({ battle: serializeBattle(battle, req.authUser!.id) });
    return;
  }
  if (!['ACTIVE', 'EVALUATING'].includes(battle.status)) throw new AppError(409, 'BATTLE_NOT_ACTIVE', 'Батл не активен');
  if (battle.aiEnabled && battle.challengerAiConsent && battle.opponentAiConsent) {
    res.json({ status: battle.status, message: 'AI включён. Каждый участник должен отправить три кадра через кнопку AI-оценки.' });
    return;
  }
  const updated = await prisma.battle.update({ where: { id: battle.id }, data: { status: 'COMPLETED', resultType: 'NO_RATING', aiEnabled: false, completedAt: new Date(), winnerId: null, scoreDifference: null } });
  clearFrames(battle.id);
  const payload = { battleId: updated.id, status: 'COMPLETED', result_type: 'NO_RATING', message: 'Батл завершён без AI-оценки. Рейтинг не изменён.' };
  getIO().to(`battle:${battle.id}`).emit('battle:result', payload);
  res.json({ battle: payload });
}));

export default router;
