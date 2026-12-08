// Реальный MediaPipe-сканер на фейковой камере Chrome (лица нет): ожидаем NO_FACE → повтор → NO_VALID_SCAN, Elo без изменений.
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const s = Date.now().toString(36).slice(-5);
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
async function user(name) {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const p = await ctx.newPage();
  p.on('console', (m) => m.type() === 'error' && console.log(`[${name}]`, m.text()));
  await p.goto(`${BASE}/register`);
  await p.getByLabel('Никнейм').fill(name);
  await p.getByLabel('Email').fill(`${name}@e2e.local`);
  await p.getByLabel('Пароль').fill('password123');
  await p.getByRole('button', { name: 'Создать аккаунт' }).click();
  await p.waitForURL('**/leaderboard');
  await p.evaluate(() => localStorage.removeItem('mogg.devScanner'));
  return p;
}
const a = await user(`ra_${s}`), b = await user(`rb_${s}`);
const bobId = await b.evaluate(() => fetch('/api/auth/me').then((r) => r.json()).then((r) => r.user.id));
const created = await a.evaluate((id) => fetch('/api/battles', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ opponentId: id }) }).then((r) => r.json()), bobId);
await b.evaluate((id) => fetch(`/api/battles/${id}/accept`, { method: 'POST' }), created.battle.id);
await Promise.all([a.goto(`${BASE}/battles/${created.battle.id}`), b.goto(`${BASE}/battles/${created.battle.id}`)]);
const t0 = Date.now();
const timer = setInterval(async () => {
  const t = await a.locator('main').innerText().catch(() => '');
  const line = t.split('\n').filter((l) => /Скан|скан|Лицо|модел|кадров|Голова|Повторить|Подсказка/.test(l)).join(' | ');
  console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s]`, line.slice(0, 250));
}, 2000);
await a.getByText(/Повторить скан/).first().waitFor({ timeout: 60_000 }).catch(async (e) => { console.log('PAGE:', (await a.locator('main').innerText()).replace(/\n+/g, ' | ')); throw e; });
console.log('после первой попытки:', (await a.locator('main').innerText()).split('\n').filter((l) => /скан|Лицо|Модел|модел|кадр/i.test(l)).join(' | '));
const retry = a.getByRole('button', { name: /Повторить скан/ });
await retry.waitFor({ timeout: 30_000 }).then(() => retry.click()).catch(() => console.log('кнопки повтора нет'));
await a.waitForURL('**/result', { timeout: 60_000 });
console.log(`итог через ${((Date.now() - t0) / 1000).toFixed(1)} с:`, (await a.locator('main').innerText()).replace(/\n+/g, ' | ').slice(0, 300));
clearInterval(timer);
await browser.close();
