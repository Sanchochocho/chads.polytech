import { config } from './config.js';
import { createPool } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { createApp } from './app.js';

const db = createPool(config.databaseUrl);
await migrate(db);
const server = createApp(config, db);
server.startSweeper();
server.http.listen(config.port, () => {
  console.log(`Mogg Battle API: http://localhost:${config.port} (scoring=mock, elo=${server.svc.eloEnabled ? 'on' : 'off'})`);
});
const shutdown = async () => {
  await server.close();
  await db.end();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
