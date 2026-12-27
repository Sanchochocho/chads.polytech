// Дуэль двумя браузерами: регистрация → поиск → приглашение → видеосвязь → скан (DEV-заглушка) → результат.
// Нужны: запущенный npm run dev, Google Chrome и пакет playwright (npm i --no-save playwright).
//   node e2e/battle.e2e.mjs            RELOAD=1 - соперник обновляет страницу посреди дуэли
//   SHOTS_DIR=папка - сохранить снимки экрана
import { launch, log, newUser, startDuel, status } from './helpers.mjs';

const suffix = Date.now().toString(36).slice(-5);
const shot = (page, name) => process.env.SHOTS_DIR && page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png` });
const browser = await launch();
try {
  const alice = await newUser(browser, `alice_${suffix}`);
  const bob = await newUser(browser, `bob_${suffix}`);
  await Promise.all([alice, bob].map((p) => p.evaluate(() => localStorage.setItem('mogg.devScanner', 'mock'))));
  await bob.reload();
  await bob.locator('.my-nick').waitFor(); // после обновления страницы вход сохранился
  log('зарегистрированы, вход пережил обновление страницы');

  await startDuel(alice, bob, `bob_${suffix}`);
  log('оба в комнате', bob.url());

  const seesOpponent = (p) =>
    p.waitForFunction(() => document.querySelectorAll('.camera')[1]?.querySelector('video')?.videoWidth > 0, null, { timeout: 25_000 });
  await Promise.all([alice, bob].map(seesOpponent));
  log('видеосвязь работает в обе стороны');

  if (process.env.RELOAD === '1') {
    await bob.reload();
    await alice.locator('.duel-status', { hasText: 'Переподключение' }).waitFor({ timeout: 10_000 });
    await Promise.all([alice, bob].map(seesOpponent));
    log('связь восстановилась после обновления страницы');
  }

  await alice.locator('.scan-line').first().waitFor({ timeout: 20_000 });
  await alice.waitForTimeout(1500);
  await shot(alice, 'scan');
  await Promise.all([alice, bob].map((p) => p.locator('.camera-result').first().waitFor({ timeout: 60_000 })));
  await shot(alice, 'result');
  log('alice:', await status(alice));
  log('bob:  ', await status(bob));
  const results = await Promise.all([alice, bob].map((p) => p.locator('.camera-result').allInnerTexts()));
  if (results[0].join() !== results[1].reverse().join()) throw new Error(`Результаты не совпали: ${JSON.stringify(results)}`);
  log('OK');
} finally {
  await browser.close();
}
