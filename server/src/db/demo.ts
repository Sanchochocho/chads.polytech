// Демо-участники для показа дизайна:
//   npm run demo:seed   добавить (повторный запуск ничего не дублирует)
//   npm run demo:clear  удалить их вместе с их батлами и отзывами
import { config } from '../config.js';
import { hashPassword } from '../modules/auth/password.js';
import { createPool, withTx, type Db, type Tx } from './pool.js';
import { migrate } from './migrate.js';
import { players, reviews } from './demoPlayers.js';

/** Два аккаунта, под которыми можно войти в двух окнах браузера и провести дуэль. */
const ACCOUNTS = [
  { nick: 'demo_user', email: 'demo@kanon.test' },
  { nick: 'demo_rival', email: 'rival@kanon.test' },
];
const PASSWORD = 'demo12345';

export async function clearDemo(tx: Tx) {
  const demo = 'SELECT id FROM users WHERE is_demo';
  const battles = `SELECT id FROM battles WHERE challenger_id IN (${demo}) OR opponent_id IN (${demo})`;
  await tx.query(`DELETE FROM security_events WHERE user_id IN (${demo}) OR battle_id IN (${battles})`);
  await tx.query(`DELETE FROM rating_events WHERE battle_id IN (${battles})`);
  await tx.query(`DELETE FROM battles WHERE challenger_id IN (${demo}) OR opponent_id IN (${demo})`);
  await tx.query(`DELETE FROM avatars_3d WHERE user_id IN (${demo})`);
  return (await tx.query('DELETE FROM users WHERE is_demo')).rowCount ?? 0;
}

export async function seedDemo(tx: Tx) {
  let added = 0;
  const insert = async (nick: string, email: string, hash: string, p: Partial<(typeof players)[number]> = {}) => {
    const rated = (p.wins ?? 0) + (p.losses ?? 0) + (p.draws ?? 0);
    const r = await tx.query<{ id: string }>(
      `INSERT INTO users (email, username, password_hash, group_name, elo_rating, wins, losses, draws, rated_battles_count, is_demo)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE) ON CONFLICT DO NOTHING RETURNING id`,
      [email, nick, hash, p.group ?? 'ПО-21', p.elo ?? 1000, p.wins ?? 0, p.losses ?? 0, p.draws ?? 0, rated],
    );
    added += r.rowCount ?? 0;
    return r.rows[0]?.id;
  };
  const hash = await hashPassword(PASSWORD);
  for (const a of ACCOUNTS) await insert(a.nick, a.email, hash);
  for (const p of players) {
    // '!' не является хешем: войти под вымышленным участником нельзя
    const id = await insert(p.nick, `${p.nick}@kanon.test`, '!', p);
    if (!id) continue;
    if (p.model)
      await tx.query(
        `INSERT INTO avatars_3d (user_id, version, status, public_avatar_enabled, storage_key, preview_key, model_height, eye_height, published_at)
         VALUES ($1,1,'PUBLISHED',TRUE,$2,$3,$4,$5,now())`,
        [id, p.model, p.photo, p.height, p.eyes],
      );
    const review = reviews.find((r) => r.nick === p.nick);
    if (review) {
      const [d, m, y] = review.date.split('.');
      await tx.query('INSERT INTO reviews (user_id, stars, body, updated_at) VALUES ($1,$2,$3,$4)', [id, review.stars, review.text, `${y}-${m}-${d}`]);
    }
  }
  return added;
}

async function run(db: Db) {
  if (config.isProd) throw new Error('Демо-данные запрещены в production');
  await migrate(db);
  if (process.argv[2] === 'clear') {
    console.log(`Удалено демо-участников: ${await withTx(db, clearDemo)}`);
  } else {
    console.log(`Добавлено демо-участников: ${await withTx(db, seedDemo)}`);
    console.log(`Вход для проверки: ${ACCOUNTS.map((a) => a.email).join(' и ')}, пароль ${PASSWORD}`);
  }
}

if (process.argv[2] === 'seed' || process.argv[2] === 'clear') {
  const db = createPool(config.databaseUrl);
  await run(db)
    .catch((e) => {
      console.error('Не получилось:', e.message || e.code);
      process.exitCode = 1;
    })
    .finally(() => db.end());
}
