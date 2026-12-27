import pg from 'pg';

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export function createPool(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 5_000 });
  // Без обработчиков 'error' обрыв связи с PostgreSQL завершает весь процесс Node.js.
  // Сломанное соединение пул выбрасывает сам, следующий запрос откроет новое.
  pool.on('error', (e) => console.error('PostgreSQL: соединение потеряно:', e.message));
  pool.on('connect', (client) => {
    client.on('error', () => {}); // соединение, занятое запросом: ошибку получит сам запрос
  });
  return pool;
}

const UNAVAILABLE = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EPIPE',
  '57P01', '57P02', '57P03', // PostgreSQL останавливается или запускается
  '08000', '08003', '08006', '53300',
]);

/** Ошибка из-за недоступной базы (а не из-за самого запроса). */
export function isDbUnavailable(e: any): boolean {
  if (!e) return false;
  if (UNAVAILABLE.has(e.code)) return true;
  if (Array.isArray(e.errors)) return e.errors.some(isDbUnavailable); // AggregateError: IPv4 + IPv6
  return /Connection terminated|timeout exceeded when trying to connect|not queryable/i.test(String(e.message));
}

export async function withTx<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await db.connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN');
    const res = await fn(client);
    await client.query('COMMIT');
    return res;
  } catch (e) {
    await client.query('ROLLBACK').catch((err) => { broken = err; });
    throw e;
  } finally {
    client.release(broken); // с ошибкой соединение не возвращается в пул
  }
}
