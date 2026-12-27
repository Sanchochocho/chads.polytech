import { config } from './config.js';
import { createPool, isDbUnavailable, type Db } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { createApp } from './app.js';

/** Ждём PostgreSQL и применяем миграции. Понятные подсказки вместо стека ошибок. */
async function prepareDb(db: Db) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await migrate(db);
    } catch (e: any) {
      if (e?.code === '28P01' || e?.code === '28000' || e?.code === '3D000') {
        console.error('База данных не настроена (нет роли, пароля или самой базы). Выполните один раз: npm run db:setup');
        process.exit(1);
      }
      if (!isDbUnavailable(e)) throw e;
      if (attempt === 1) console.error('PostgreSQL не отвечает. Запустите службу PostgreSQL, сервер подключится сам.');
      await new Promise((r) => setTimeout(r, 3_000));
    }
  }
}

const db = createPool(config.databaseUrl);
await prepareDb(db);
const server = createApp(config, db);
server.startSweeper();
server.http.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Порт ${config.port} занят: сервер уже запущен в другом окне?` : e);
  process.exit(1);
});
server.http.listen(config.port, () => {
  console.log(`Mogg Battle API: http://localhost:${config.port} (scoring=${config.versions.scoring}, elo=${server.svc.eloEnabled ? 'on' : 'off'})`);
});
const shutdown = async () => {
  await server.close();
  await db.end();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
