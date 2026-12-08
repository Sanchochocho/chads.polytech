import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { asyncHandler } from '../../middleware/errors.js';

const router = Router();
const rankedOrder = [{ rating: 'desc' as const }, { wins: 'desc' as const }, { createdAt: 'asc' as const }];
function rowDto(user: { id: string; username: string; avatarUrl: string | null; modelUrl: string | null; rating: number; wins: number; losses: number; draws: number; battlesPlayed: number }, rank: number, includeModel: boolean) {
  return {
    rank,
    user: { id: user.id, username: user.username, avatar_url: user.avatarUrl },
    rating: user.rating,
    stats: { battles: user.battlesPlayed, wins: user.wins, losses: user.losses, draws: user.draws, win_rate: user.battlesPlayed ? Math.round(user.wins / user.battlesPlayed * 1000) / 10 : 0 },
    model_url: includeModel ? user.modelUrl : null,
  };
}
router.get('/', asyncHandler(async (req, res) => {
  const query = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50), cursor: z.string().optional() }).parse(req.query);
  const skip = query.cursor ? Math.max(0, Number.parseInt(query.cursor, 10) || 0) : 0;
  const users = await prisma.user.findMany({ orderBy: rankedOrder, skip, take: query.limit, select: { id: true, username: true, avatarUrl: true, modelUrl: true, rating: true, wins: true, losses: true, draws: true, battlesPlayed: true } });
  const total = await prisma.user.count();
  res.json({ users: users.map((user, index) => rowDto(user, skip + index + 1, skip + index < 10)), next_cursor: skip + users.length < total ? String(skip + users.length) : null, total });
}));
router.get('/top10', asyncHandler(async (_req, res) => {
  const users = await prisma.user.findMany({ orderBy: rankedOrder, take: 10, select: { id: true, username: true, avatarUrl: true, modelUrl: true, rating: true, wins: true, losses: true, draws: true, battlesPlayed: true } });
  res.json({ users: users.map((user, index) => rowDto(user, index + 1, true)) });
}));
export default router;
