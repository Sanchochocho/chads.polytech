import 'dotenv/config';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const demos = [
  { n: 'demo01', rating: 1420, wins: 24, losses: 8, draws: 2 },
  { n: 'demo02', rating: 1370, wins: 20, losses: 10, draws: 1 },
  { n: 'demo03', rating: 1310, wins: 18, losses: 11, draws: 3 },
  { n: 'demo04', rating: 1260, wins: 16, losses: 13, draws: 2 },
  { n: 'demo05', rating: 1210, wins: 14, losses: 12, draws: 4 },
  { n: 'demo06', rating: 1160, wins: 13, losses: 14, draws: 1 },
  { n: 'demo07', rating: 1110, wins: 11, losses: 15, draws: 2 },
  { n: 'demo08', rating: 1070, wins: 9, losses: 14, draws: 3 },
  { n: 'demo09', rating: 1030, wins: 8, losses: 16, draws: 2 },
  { n: 'demo10', rating: 1000, wins: 7, losses: 16, draws: 1 },
];
async function main() {
  const passwordHash = await argon2.hash('DemoPass123!', { type: argon2.argon2id });
  for (const demo of demos) {
    await prisma.user.upsert({
      where: { email: `${demo.n}@example.test` },
      update: {},
      create: {
        username: demo.n,
        email: `${demo.n}@example.test`,
        passwordHash,
        groupName: 'DEMO GROUP',
        rating: demo.rating,
        wins: demo.wins,
        losses: demo.losses,
        draws: demo.draws,
        battlesPlayed: demo.wins + demo.losses + demo.draws,
        isAdultConfirmed: false,
      },
    });
  }
  console.info('Seed complete: 10 fictional demo accounts are available.');
}
main().finally(async () => { await prisma.$disconnect(); });
