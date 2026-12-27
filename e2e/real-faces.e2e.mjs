// Полная дуэль с НАСТОЯЩИМ сканером: у каждого браузера своё видео с лицом вместо камеры.
// Нужны: запущенный npm run dev, Chrome, playwright и два файла .mjpeg или .y4m, где лицо занимает около половины высоты кадра.
//   FACE_A=a.mjpeg FACE_B=b.mjpeg node e2e/real-faces.e2e.mjs
//   RELOAD=1 - соперник обновляет страницу посреди скана; SHOTS_DIR=папка - снимки экрана
import { launch, log, newUser, startDuel, status } from './helpers.mjs';

const { FACE_A, FACE_B, RELOAD, SHOTS_DIR } = process.env;
if (!FACE_A || !FACE_B) throw new Error('Укажите FACE_A и FACE_B');
const suffix = Date.now().toString(36).slice(-5);
const browsers = [await launch(FACE_A), await launch(FACE_B)];
try {
  const a = await newUser(browsers[0], `fa_${suffix}`);
  const b = await newUser(browsers[1], `fb_${suffix}`);
  await startDuel(a, b, `fb_${suffix}`);
  let last = '';
  const watch = setInterval(() => status(a).then((s) => s !== last && !/Кадры (?!1\/)/.test(s) && log((last = s)), () => {}), 200);
  if (SHOTS_DIR) a.locator('.face-guide').waitFor().then(() => a.screenshot({ path: `${SHOTS_DIR}/placing.png` })).catch(() => {});
  if (RELOAD) {
    while (!b.sentToServer.some((x) => x.includes('scan:request-nonce'))) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 1000));
    await b.reload();
    log('b обновил страницу посреди скана');
  }
  await Promise.all([a, b].map((p) => p.locator('.camera-result').first().waitFor({ timeout: 100_000 })));
  clearInterval(watch);
  await a.waitForTimeout(1500);
  if (SHOTS_DIR) await a.screenshot({ path: `${SHOTS_DIR}/result.png`, fullPage: true });
  log('a:', await status(a));
  log('b:', await status(b));
  log('части a:', (await a.locator('.score-parts').innerText()).replace(/\n+/g, ' '));
} finally {
  await Promise.all(browsers.map((x) => x.close()));
}
