// Сквозной сценарий двумя браузерами: регистрация → поиск → приглашение → принятие →
// WebRTC-видеосвязь (фейковая камера Chrome) → скан (DEV-заглушка) → результат → лидерборд.
// Запуск: BASE_URL=http://localhost:5173 node e2e/battle.e2e.mjs  (нужен playwright и Chrome)
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const SCANNER = process.env.SCANNER ?? 'mock'; // mock | real
const suffix = Date.now().toString(36).slice(-5);
const shots = process.env.SHOTS_DIR;

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL ?? 'chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});

async function newUser(name) {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && console.log(`[${name} console]`, m.text()));
  await page.goto(`${BASE}/register`);
  await page.getByLabel('Никнейм').fill(name);
  await page.getByLabel('Email').fill(`${name}@e2e.local`);
  await page.getByLabel('Пароль').fill('password123');
  await page.getByLabel('Группа').fill('E2E');
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  await page.waitForURL('**/leaderboard');
  await page.evaluate((s) => (s === 'mock' ? localStorage.setItem('mogg.devScanner', 'mock') : localStorage.removeItem('mogg.devScanner')), SCANNER);
  return page;
}

const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);

const alice = await newUser(`alice_${suffix}`);
const bob = await newUser(`bob_${suffix}`);
log('зарегистрированы', `alice_${suffix}`, `bob_${suffix}`);

await alice.goto(`${BASE}/search`);
await alice.getByLabel('Никнейм').fill(`bob_${suffix}`);
await alice.getByRole('button', { name: 'Найти' }).click();
await alice.getByText(`bob_${suffix}`).click();
await alice.getByRole('button', { name: 'Пригласить на батл' }).click();
await alice.waitForURL('**/invitations?tab=outgoing');
log('приглашение отправлено');

await bob.getByText('приглашает вас на батл').waitFor({ timeout: 10_000 });
log('bob получил уведомление о приглашении');
await bob.getByRole('button', { name: 'Открыть приглашения' }).click();
await bob.getByRole('button', { name: 'Принять' }).click();
await Promise.all([bob.waitForURL('**/battles/*'), alice.waitForURL('**/battles/*')]);
const battleUrl = bob.url();
log('оба в комнате', battleUrl);

await Promise.all([
  alice.getByText('видеосвязь установлена').waitFor({ timeout: 30_000 }),
  bob.getByText('видеосвязь установлена').waitFor({ timeout: 30_000 }),
]);
const remotePlaying = async (p) =>
  p.evaluate(() => {
    const v = document.querySelectorAll('video')[1];
    return !!v && v.readyState >= 2 && v.videoWidth > 0;
  });
const remoteVisible = (p) =>
  p.waitForFunction(() => { const v = document.querySelectorAll('video')[1]; return v && v.videoWidth > 0; }, null, { timeout: 15_000 });
await Promise.all([remoteVisible(alice), remoteVisible(bob)]);
log('WebRTC: удалённое видео у alice', await remotePlaying(alice), 'у bob', await remotePlaying(bob));
if (shots) await alice.screenshot({ path: `${shots}/room.png` });

if (process.env.RELOAD === '1') {
  // Обрыв: bob перезагружает страницу → RECONNECTING → повторное согласование WebRTC в пределах 20 с
  await bob.reload();
  await alice.getByText('Переподключение').first().waitFor({ timeout: 10_000 }).then(() => log('alice видит RECONNECTING')).catch(() => log('RECONNECTING не показан'));
  await Promise.all([remoteVisible(alice), remoteVisible(bob)]);
  log('видеосвязь восстановлена после перезагрузки bob');
}

await Promise.all([alice.waitForURL('**/result', { timeout: 60_000 }), bob.waitForURL('**/result', { timeout: 60_000 })]);
await alice.getByText('Face Score').first().waitFor();
const text = (await alice.locator('main').innerText()).replace(/\n+/g, ' | ');
log('результат у alice:', text.slice(0, 400));
if (shots) await alice.screenshot({ path: `${shots}/result.png`, fullPage: true });

await alice.goto(`${BASE}/leaderboard`);
await alice.getByText(`alice_${suffix}`).first().waitFor();
log('лидерборд:', (await alice.locator('table').innerText()).split('\n').slice(0, 6).join(' | '));
if (shots) await alice.screenshot({ path: `${shots}/leaderboard.png`, fullPage: true });

await browser.close();
log('OK');
