// Создаёт роль и базы для Mogg Battle (идемпотентно). Работает на Windows/macOS/Linux, Docker не нужен.
// Подключается к PostgreSQL как суперпользователь (по умолчанию postgres@localhost:5432).
//   npm run db:setup
// Пароль суперпользователя: переменная PG_SUPERUSER_PASSWORD (или PGPASSWORD), иначе спросит в консоли.
// Параметры приложения берутся из DATABASE_URL (.env), по умолчанию postgres://mogg:mogg@localhost:5432/mogg.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import pg from 'pg';

const root = join(import.meta.dirname, '..');
if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'));

const app = new URL(process.env.DATABASE_URL ?? 'postgres://mogg:mogg@localhost:5432/mogg');
const appUser = decodeURIComponent(app.username || 'mogg');
const appPass = decodeURIComponent(app.password || 'mogg');
const host = app.hostname || 'localhost';
const port = Number(app.port || 5432);
const mainDb = app.pathname.replace(/^\//, '') || 'mogg';
const testDb = new URL(process.env.TEST_DATABASE_URL ?? 'postgres://x@x/mogg_test').pathname.replace(/^\//, '');
const superUser = process.env.PG_SUPERUSER ?? 'postgres';

const ident = (s) => {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(s)) throw new Error(`Недопустимое имя: ${s}`);
  return `"${s}"`;
};

async function askPassword() {
  const fromEnv = process.env.PG_SUPERUSER_PASSWORD ?? process.env.PGPASSWORD;
  if (fromEnv !== undefined) return fromEnv;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const p = await rl.question(`Пароль суперпользователя PostgreSQL "${superUser}" (задан при установке): `);
  rl.close();
  return p;
}

const admin = new pg.Client({ host, port, user: superUser, password: await askPassword(), database: 'postgres' });
try {
  await admin.connect();
} catch (e) {
  console.error(`Не удалось подключиться к PostgreSQL ${host}:${port} как "${superUser}": ${e.message}`);
  console.error('Проверьте, что служба PostgreSQL запущена и пароль верный.');
  process.exit(1);
}

const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
const role = await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [appUser]);
if (role.rowCount) {
  await admin.query(`ALTER ROLE ${ident(appUser)} WITH LOGIN PASSWORD ${lit(appPass)}`);
  console.log(`Роль ${appUser} уже есть — пароль обновлён`);
} else {
  await admin.query(`CREATE ROLE ${ident(appUser)} WITH LOGIN CREATEDB PASSWORD ${lit(appPass)}`);
  console.log(`Создана роль ${appUser}`);
}
for (const db of [mainDb, testDb]) {
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [db]);
  if (exists.rowCount) console.log(`База ${db} уже есть`);
  else {
    await admin.query(`CREATE DATABASE ${ident(db)} OWNER ${ident(appUser)} ENCODING 'UTF8' TEMPLATE template0`);
    console.log(`Создана база ${db}`);
  }
  // pgcrypto нужен миграции; создаём суперпользователем, чтобы не требовать прав у роли приложения
  const c = new pg.Client({ host, port, user: superUser, password: admin.password, database: db });
  await c.connect();
  await c.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');
  await c.end();
}
await admin.end();
console.log('Готово. Дальше: npm run dev:server и npm run dev:web');
