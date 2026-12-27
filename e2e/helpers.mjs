// Общие шаги для сквозных проверок сайта KANON
import { chromium } from 'playwright';

export const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const started = Date.now();
export const log = (...a) => console.log(`[${((Date.now() - started) / 1000).toFixed(1)}s]`, ...a);

/** video: файл .mjpeg или .y4m вместо стандартной фейковой картинки Chrome */
export const launch = (video) =>
  chromium.launch({
    channel: process.env.CHROME_CHANNEL ?? 'chrome',
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      ...(video ? [`--use-file-for-fake-video-capture=${video}`] : []),
    ],
  });

/** Новый человек в отдельном окне: открывает сайт и регистрируется через форму. */
export async function newUser(browser, nick) {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${nick}] ошибка страницы:`, e.message));
  // События, которые страница отправила серверу. Видны и тогда, когда сама страница занята сканом.
  page.sentToServer = [];
  page.on('websocket', (ws) => ws.on('framesent', ({ payload }) => page.sentToServer.push(String(payload))));
  await page.goto(BASE);
  await page.getByRole('button', { name: 'Регистрация' }).click();
  const form = page.locator('dialog');
  await form.getByLabel('Никнейм').fill(nick);
  await form.getByLabel('Email').fill(`${nick}@e2e.local`);
  await form.getByLabel('Пароль').fill('password123');
  await form.getByLabel('Группа').fill('E2E');
  await form.getByRole('button', { name: 'Создать аккаунт' }).click();
  await page.waitForURL('**/#/profile');
  return page;
}

/** a находит b в лидерборде и приглашает, b принимает во всплывающем окне. Оба оказываются в комнате. */
export async function startDuel(a, b, nickB) {
  await a.locator('nav').getByRole('link', { name: 'Лидерборд' }).click();
  await a.getByRole('searchbox').fill(nickB);
  await a.locator('.player-row', { hasText: nickB }).getByRole('button', { name: 'На дуэль' }).click();
  await b.locator('.invite-toast').getByRole('button', { name: 'Принять' }).click();
  await Promise.all([a, b].map((p) => p.waitForURL('**/#/duel/*')));
}

export const status = async (page) => (await page.locator('.duel-status').innerText()).replace(/\n+/g, ' | ');
