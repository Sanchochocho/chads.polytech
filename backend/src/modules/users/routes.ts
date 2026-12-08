import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { AppError, asyncHandler } from '../../middleware/errors.js';
import { requireAuth } from '../../middleware/security.js';

const router = Router();
const profileSelect = { id: true, username: true, groupName: true, avatarUrl: true, modelUrl: true, rating: true, wins: true, losses: true, draws: true, battlesPlayed: true, isAdultConfirmed: true, createdAt: true, updatedAt: true } as const;

async function rankFor(user: { id: string; rating: number; wins: number; createdAt: Date }) {
  return prisma.user.count({
    where: {
      OR: [
        { rating: { gt: user.rating } },
        { rating: user.rating, wins: { gt: user.wins } },
        { rating: user.rating, wins: user.wins, createdAt: { lt: user.createdAt } },
      ],
    },
  }).then((count) => count + 1);
}

function profileDto(user: { id: string; username: string; groupName: string; avatarUrl: string | null; modelUrl: string | null; rating: number; wins: number; losses: number; draws: number; battlesPlayed: number; isAdultConfirmed: boolean; createdAt: Date }, rank: number) {
  return {
    id: user.id,
    username: user.username,
    group_name: user.groupName,
    avatar_url: user.avatarUrl,
    model_url: rank <= 10 ? user.modelUrl : null,
    rating: user.rating,
    stats: {
      battles: user.battlesPlayed,
      wins: user.wins,
      losses: user.losses,
      draws: user.draws,
      win_rate: user.battlesPlayed ? Math.round((user.wins / user.battlesPlayed) * 1000) / 10 : 0,
    },
    rank_position: rank,
    created_at: user.createdAt.toISOString(),
  };
}

router.post('/me/adult-confirmation', requireAuth, asyncHandler(async (req, res) => {
  const body = z.object({ confirmed: z.boolean() }).parse(req.body);
  const user = await prisma.user.update({ where: { id: req.authUser!.id }, data: { isAdultConfirmed: body.confirmed }, select: { isAdultConfirmed: true } });
  res.json({ is_adult_confirmed: user.isAdultConfirmed });
}));

router.get('/search', requireAuth, asyncHandler(async (req, res) => {
  const q = z.string().trim().min(1).max(24).parse(String(req.query.q ?? ''));
  const users = await prisma.user.findMany({
    where: { username: { contains: q, mode: 'insensitive' }, id: { not: req.authUser!.id } },
    take: 20,
    orderBy: [{ rating: 'desc' }, { wins: 'desc' }, { createdAt: 'asc' }],
    select: { id: true, username: true, groupName: true, avatarUrl: true, rating: true },
  });
  res.json({ users: users.map((user) => ({ id: user.id, username: user.username, group_name: user.groupName, avatar_url: user.avatarUrl, rating: user.rating })) });
}));

router.patch('/me', requireAuth, asyncHandler(async (req, res) => {
  const body = z.object({
    username: z.string().trim().min(3).max(24).regex(/^[\p{L}\p{N}_-]+$/u).optional(),
    group_name: z.string().trim().min(1).max(80).optional(),
    avatar_url: z.union([z.string().url().max(1000), z.literal('')]).optional(),
  }).strict().refine((value) => Object.keys(value).length > 0, 'Нет полей для обновления').parse(req.body);
  const user = await prisma.user.update({
    where: { id: req.authUser!.id },
    data: {
      ...(body.username !== undefined ? { username: body.username } : {}),
      ...(body.group_name !== undefined ? { groupName: body.group_name } : {}),
      ...(body.avatar_url !== undefined ? { avatarUrl: body.avatar_url || null } : {}),
    },
    select: profileSelect,
  });
  res.json({ user: { ...profileDto(user, await rankFor(user)), email: req.authUser!.email, updated_at: user.updatedAt.toISOString() } });
}));

router.get('/me/battles', requireAuth, asyncHandler(async (req, res) => {
  const userId = req.authUser!.id;
  const battles = await prisma.battle.findMany({
    where: { OR: [{ challengerId: userId }, { opponentId: userId }], status: { in: ['COMPLETED', 'FAILED', 'CANCELLED'] } },
    orderBy: { createdAt: 'desc' }, take: 10,
    include: {
      challenger: { select: { id: true, username: true, avatarUrl: true, rating: true } },
      opponent: { select: { id: true, username: true, avatarUrl: true, rating: true } },
      aiEvaluations: { select: { userId: true, score: true, presentationNotes: true, status: true } },
      ratingEvents: { where: { userId }, select: { oldRating: true, newRating: true, delta: true } },
    },
  });
  res.json({ battles: battles.map((battle) => ({
    id: battle.id, status: battle.status, result_type: battle.resultType, score_difference: battle.scoreDifference,
    created_at: battle.createdAt.toISOString(), completed_at: battle.completedAt?.toISOString() ?? null,
    opponent: battle.challengerId === userId ? battle.opponent : battle.challenger,
    my_score: battle.aiEvaluations.find((entry) => entry.userId === userId)?.score ?? null,
    opponent_score: battle.aiEvaluations.find((entry) => entry.userId !== userId)?.score ?? null,
    rating_change: battle.ratingEvents[0]?.delta ?? 0,
  })) });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const user = await prisma.user.findUnique({ where: { id }, select: profileSelect });
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'Пользователь не найден');
  const [rank, evaluations, battles] = await Promise.all([
    rankFor(user),
    prisma.aiEvaluation.findMany({ where: { userId: id, status: 'SUCCEEDED' }, orderBy: { createdAt: 'desc' }, take: 10, select: { score: true, presentationNotes: true, createdAt: true, battleId: true } }),
    prisma.battle.findMany({
      where: { OR: [{ challengerId: id }, { opponentId: id }], status: { in: ['COMPLETED', 'FAILED', 'CANCELLED'] } },
      orderBy: { createdAt: 'desc' }, take: 10,
      include: {
        challenger: { select: { id: true, username: true, avatarUrl: true } },
        opponent: { select: { id: true, username: true, avatarUrl: true } },
        aiEvaluations: { select: { userId: true, score: true } },
        ratingEvents: { where: { userId: id }, select: { delta: true } },
      },
    }),
  ]);
  res.json({
    user: profileDto(user, rank),
    recent_evaluations: evaluations.map((entry) => ({ score: entry.score, notes: entry.presentationNotes, created_at: entry.createdAt.toISOString(), battle_id: entry.battleId })),
    recent_battles: battles.map((battle) => ({
      id: battle.id,
      status: battle.status,
      result_type: battle.resultType,
      outcome: battle.status !== 'COMPLETED' ? 'NO_RATING' : battle.resultType === 'DRAW' ? 'DRAW' : battle.winnerId === id ? 'WIN' : 'LOSS',
      opponent: battle.challengerId === id ? battle.opponent : battle.challenger,
      my_score: battle.aiEvaluations.find((entry) => entry.userId === id)?.score ?? null,
      opponent_score: battle.aiEvaluations.find((entry) => entry.userId !== id)?.score ?? null,
      rating_change: battle.ratingEvents[0]?.delta ?? 0,
      created_at: battle.createdAt.toISOString(),
    })),
  });
}));

export default router;
