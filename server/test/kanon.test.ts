import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { config } from '../src/config.js';
import { createApp } from '../src/app.js';
import { clearDemo, seedDemo } from '../src/db/demo.js';
import { withTx, type Db } from '../src/db/pool.js';
import { signSession } from '../src/modules/auth/session.js';
import { freshDb, makeUser } from './helpers.js';

let db: Db;
let server: ReturnType<typeof createApp>;
let base: string;
const get = (path: string, cookie = '') => fetch(`${base}/api${path}`, { headers: { cookie } });

beforeAll(async () => {
  db = await freshDb();
  server = createApp(config, db, { rateLimit: false });
  await new Promise<void>((r) => server.http.listen(0, r));
  base = `http://127.0.0.1:${(server.http.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await server.close();
  await db.end();
});

describe('данные для сайта KANON', () => {
  it('отзыв: только после входа, один на участника, с проверкой длины', async () => {
    const cookie = `mogg_session=${signSession({ id: await makeUser(db, 'writer'), username: 'writer' })}`;
    const put = (body: object, c = cookie) =>
      fetch(`${base}/api/reviews/me`, { method: 'PUT', headers: { 'content-type': 'application/json', cookie: c }, body: JSON.stringify(body) });
    expect((await put({ stars: 5, text: 'Достаточно длинный' }, '')).status).toBe(401);
    expect((await put({ stars: 5, text: 'коротко' })).status).toBe(400);
    expect((await put({ stars: 6, text: 'Достаточно длинный' })).status).toBe(400);
    expect((await put({ stars: 3, text: 'Первый вариант отзыва' })).status).toBe(200);
    expect((await put({ stars: 5, text: 'Второй вариант отзыва' })).status).toBe(200);
    const { items } = await (await get('/reviews')).json();
    expect(items).toMatchObject([{ username: 'writer', stars: 5, text: 'Второй вариант отзыва' }]);
  });

  it('демо-участники: модель видна только в топ-10, поиск по группе, удаление не трогает настоящих', async () => {
    const real = await makeUser(db, 'real_one');
    expect(await withTx(db, seedDemo)).toBeGreaterThan(30);
    expect(await withTx(db, seedDemo)).toBe(0);

    const board = await (await get('/leaderboard?limit=100')).json();
    expect(board.items[0]).toMatchObject({ username: 'kairat_k', avatar: { modelUrl: '/fake/models/kairat_k.glb' } });
    expect(board.items.slice(10).every((u: any) => u.avatar === null)).toBe(true);

    // Выше kairat_k появились 10 участников: его модель скрывается из витрины
    await db.query(`UPDATE users SET elo_rating = 3000 WHERE id IN (SELECT id FROM users WHERE username <> 'kairat_k' ORDER BY username LIMIT 10)`);
    expect((await (await get('/users/by-username/kairat_k')).json()).user.avatar).toBeNull();

    const cookie = `mogg_session=${signSession({ id: real, username: 'real_one' })}`;
    const found = (await (await get(`/users/search?q=${encodeURIComponent('ис-21')}`, cookie)).json()).items;
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((u: any) => u.group === 'ИС-21')).toBe(true);

    const demoId = found[0].id;
    await server.svc.createInvite(real, demoId);
    await withTx(db, clearDemo);
    const stats = await (await get('/stats')).json();
    expect(stats).toEqual({ players: 2, battles: 0, bestElo: stats.bestElo, online: 0 });
  });

  it('обрыв связи с PostgreSQL не роняет сервер', async () => {
    await get('/stats');
    await db.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database()`).catch(() => {});
    await new Promise((r) => setTimeout(r, 200));
    expect((await get('/health')).status).toBe(200);
  });
});
