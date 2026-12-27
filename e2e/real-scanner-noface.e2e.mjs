// Настоящий сканер MediaPipe на фейковой камере Chrome (лица нет):
// подсказка «Лицо не найдено» → первая попытка → автоматический повтор → «Скан не засчитан», Elo не меняется.
// Запуск как у battle.e2e.mjs. Нужен интернет: модель скачивается с googleapis.com.
import { launch, log, newUser, startDuel, status } from './helpers.mjs';

const suffix = Date.now().toString(36).slice(-5);
const browser = await launch();
try {
  const a = await newUser(browser, `ra_${suffix}`);
  const b = await newUser(browser, `rb_${suffix}`);
  await startDuel(a, b, `rb_${suffix}`);
  await a.locator('.duel-status', { hasText: 'Лицо не найдено' }).waitFor({ timeout: 30_000 });
  log('подсказка:', await status(a));
  await a.locator('.duel-status', { hasText: 'Вторая попытка' }).waitFor({ timeout: 70_000 });
  log('первая попытка:', await status(a));
  await a.locator('.duel-status', { hasText: 'Скан не засчитан' }).waitFor({ timeout: 60_000 });
  log('итог:', await status(a));
} finally {
  await browser.close();
}
