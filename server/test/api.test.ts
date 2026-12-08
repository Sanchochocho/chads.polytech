import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import type { AddressInfo } from 'node:net';
import type { Db } from '../src/db/pool.js';
import { config } from '../src/config.js';
import { createApp } from '../src/app.js';
import { freshDb } from './helpers.js';

let db: Db;
let server: ReturnType<typeof createApp>;
let base: string;
const sockets: Socket[] = [];

async function register(username: string) {
  const res = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, email: `${username}@t.local`, password: 'password123', group: 'ИВТ-21' }),
  });
  const body = await res.json();
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
  return { status: res.status, body, cookie, id: body.user?.id as string };
}
const api = (cookie: string) => async (path: string, init: RequestInit = {}) => {
  const res = await fetch(`${base}/api${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', cookie, ...(init.headers ?? {}) },
  });
  return { status: res.status, body: await res.json() };
};
function connect(cookie: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = ioc(base, { extraHeaders: { cookie }, transports: ['websocket'], forceNew: true });
    sockets.push(s);
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}
const emit = (s: Socket, ev: string, msg: unknown) => new Promise<any>((r) => s.emit(ev, msg, r));

beforeAll(async () => {
  db = await freshDb();
  server = createApp(config, db, { rateLimit: false });
  await new Promise<void>((r) => server.http.listen(0, r));
  base = `http://127.0.0.1:${(server.http.address() as AddressInfo).port}`;
});
afterAll(async () => {
  sockets.forEach((s) => s.close());
  await server.close();
  await db.end();
});

describe('REST + Socket.IO', () => {
  it('регистрация, вход, валидация, поиск, лидерборд, сигналинг только для участников', async () => {
    const a = await register('alice');
    const b = await register('bob');
    const c = await register('carol');
    expect(a.status).toBe(201);
    expect((await register('alice')).status).toBe(409);
    const badReg = await fetch(`${base}/api/auth/register`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'x', email: 'bad', password: '1' }),
    });
    expect(badReg.status).toBe(400);
    // пароль хранится только как хеш
    const ph = (await db.query(`SELECT password_hash FROM users WHERE username = 'alice'`)).rows[0].password_hash;
    expect(ph).toMatch(/^scrypt\$/);

    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'alice@t.local', password: 'wrong-pass' }),
    });
    expect(login.status).toBe(401);

    // гость видит лидерборд, но не поиск
    expect((await fetch(`${base}/api/leaderboard`)).status).toBe(200);
    expect((await fetch(`${base}/api/users/search?q=bo`)).status).toBe(401);
    const found = await api(a.cookie)('/users/search?q=bo');
    expect(found.body.items.map((u: any) => u.username)).toEqual(['bob']);

    // редактировать рейтинг нельзя
    expect((await api(a.cookie)('/users/me', { method: 'PATCH', body: JSON.stringify({ eloRating: 3000 }) })).status).toBe(400);

    const sa = await connect(a.cookie);
    const sb = await connect(b.cookie);
    const sc = await connect(c.cookie);
    const invited = new Promise<any>((r) => sb.once('invite:new', r));
    const created = await api(a.cookie)('/battles', { method: 'POST', body: JSON.stringify({ opponentId: b.id }) });
    expect(created.status).toBe(201);
    const battleId = created.body.battle.id;
    expect((await invited).id).toBe(battleId);
    expect((await api(c.cookie)(`/battles/${battleId}`)).status).toBe(403);

    expect((await api(b.cookie)(`/battles/${battleId}/accept`, { method: 'POST' })).body.battle.status).toBe('CONNECTING');
    expect((await emit(sa, 'battle:join', { battleId })).ok).toBe(true);
    expect((await emit(sb, 'battle:join', { battleId })).ok).toBe(true);
    const cj = await emit(sc, 'battle:join', { battleId });
    expect(cj).toMatchObject({ ok: false, code: 'NOT_PARTICIPANT' });
    expect(await emit(sc, 'rtc:signal', { battleId, data: { type: 'offer', sdp: 'x' } })).toMatchObject({ ok: false });

    const got = new Promise<any>((r) => sb.once('rtc:signal', r));
    let carolGot = false;
    sc.on('rtc:signal', () => (carolGot = true));
    expect((await emit(sa, 'rtc:signal', { battleId, data: { type: 'offer', sdp: 'v=0' } })).ok).toBe(true);
    const sig = await got;
    expect(sig).toMatchObject({ battleId, from: a.id, data: { type: 'offer', sdp: 'v=0' } });
    expect(carolGot).toBe(false);

    const ice = await api(a.cookie)(`/battles/${battleId}/ice-config`);
    expect(ice.body.iceServers.length).toBeGreaterThan(0);
    expect(JSON.stringify(ice.body)).not.toContain('TURN_SECRET');

    // неавторизованный сокет отклоняется
    await expect(connect('mogg_session=garbage')).rejects.toBeTruthy();
  });
});
