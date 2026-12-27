# Mogg Battle — прототип MVP

Приватные батлы 1 на 1: регистрация, поиск, приглашения, комната с WebRTC-видео, локальный анализ лица
(MediaPipe Face Landmarker + Geometry Engine), серверный пересчёт Face Score, Elo и лидерборд.
Реализовано по спецификациям Mogg Battle v1.0 (Diagrams v2.1, Implementation Decisions, Face Geometry Spec,
Scoring Spec, Math Model, Users/Interfaces Requirements v1.1).

## Состав (npm workspaces)
| Пакет | Что внутри |
|---|---|
| `shared/` | Общие контракты: статусы батла, коды ошибок, тайм-ауты, Feature Vector, события Socket.IO |
| `face-engine/` | Geometry Engine G01–G08, Quality Gate, агрегация, MediaPipe-сканер, scoring artifact, Elo (из потока «Geometry Engine и Face Score») |
| `server/` | Node.js + TypeScript + Express 5 + Socket.IO + PostgreSQL, модульный монолит: auth, users/leaderboard, battles (state machine, таймеры, сигналинг), scoring, rating |
| `frontend/kanon/` | Сайт KANON (React + Vite): главная, дуэль, лидерборд с топ-10, профиль, приглашения. Устройство описано в [его README](frontend/kanon/README.md) |
| `e2e/` | Сквозные сценарии двумя браузерами (Playwright + Chrome с фейковой камерой) |

## Запуск локально (Windows, macOS, Linux — Docker не нужен)
Нужны **Node.js 22+** и **PostgreSQL 16** (на Windows — установщик с postgresql.org; пароль пользователя `postgres`, заданный при установке, понадобится один раз).

```bash
copy .env.example .env          # Windows (cmd/PowerShell); на macOS/Linux: cp .env.example .env
npm install
npm run db:setup                # один раз: спросит пароль postgres, создаст роль mogg и базы mogg, mogg_test
npm run dev                     # сервер на :3001 + сайт KANON на http://localhost:5173
```
- `db:setup` идемпотентен: повторный запуск ничего не ломает. Пароль можно передать без вопроса: `set PG_SUPERUSER_PASSWORD=...` (cmd) / `$env:PG_SUPERUSER_PASSWORD="..."` (PowerShell). Имя/пароль роли и базы берутся из `DATABASE_URL` в `.env`.
- `npm run dev` сам запускает `npm install`, если библиотеки отстали от `package-lock.json` (например, после `git pull`), а сервер сам применяет миграции.
- Остановить проект: Ctrl+C в том же окне.
- Библиотеки ставятся без отчётов npm. Уязвимости в них проверяйте командой `npm audit`.
- Если PostgreSQL выключен, сервер ждёт его и подключается сам.
- **Демо-участники.** В новой базе лидерборд пустой. `npm run demo:seed` добавит 30 вымышленных участников с 3D-моделями и два аккаунта для входа: `demo@kanon.test` и `rival@kanon.test`, пароль `demo12345`. `npm run demo:clear` удалит их вместе с их батлами и отзывами.
- Сервер сам читает `.env` из корня репозитория, экспортировать переменные вручную не нужно.
- Можно запускать по отдельности: `npm run dev:server` и `npm run dev:web`.
- Камера в браузере работает на `http://localhost` без HTTPS. Для двух участников откройте обычное окно и окно инкогнито (или другой браузер), зарегистрируйте двух пользователей, найдите соперника, пригласите и примите приглашение.

DEV-режимы (только вне `NODE_ENV=production`):
- `http://localhost:5173/#/duel/<id>?scanner=mock` — заглушка сканера (синтетические метрики, лицо не анализируется); `?scanner=real` — вернуть MediaPipe. Выбор запоминается в браузере.
- `DEV_APPLY_ELO_WITH_MOCK_SCORING=true` — менять Elo с предварительными шкалами (по спецификации выключено до калибровки).

## Тесты
```bash
npm test                                  # face-engine (65) + server (27, нужен PostgreSQL mogg_test)
node e2e/battle.e2e.mjs                   # 2 браузера: приглашение → WebRTC → скан → результат → лидерборд
RELOAD=1 node e2e/battle.e2e.mjs          # + перезагрузка страницы соперника посреди батла
node e2e/real-scanner-noface.e2e.mjs      # реальный MediaPipe на фейковой камере: NO_FACE → повтор → NO_VALID_SCAN
node e2e/real-faces.e2e.mjs               # реальный MediaPipe на видео с лицами (файлы FACE_A и FACE_B), RELOAD=1 как выше
```
e2e требуют запущенного `npm run dev`, Google Chrome и пакета `playwright` (`npm i --no-save playwright` в корне).

## Как добавить новую функцию
1. **Данные:** новый файл `server/migrations/003_….sql`. Уже применённые миграции не менять.
2. **Контракт:** тип ответа или события в `shared/src/index.ts`, его видят и сервер, и сайт.
3. **Сервер:** папка в `server/src/modules/` с `routes.ts`, подключить в `server/src/app.ts` выше `battleRoutes`. Пример: `modules/reviews`.
4. **Сайт:** функция в `frontend/kanon/src/api/index.js`, затем страница или компонент. Запросы к серверу идут только через `src/api`.
5. **Проверка:** тест в `server/test/`, затем `npm run typecheck`, `npm test`, `npm run build`.

## Поток батла (Diagrams 06, 07A/07B)
1. `POST /api/battles` — Battle создаётся в `PENDING`, TTL приглашения 60 с, адресат получает `invite:new`.
2. Адресат `accept` → `CONNECTING`: камера 30 с; после готовности обеих камер — 25 с на WebRTC; максимум 120 с от принятия.
3. Socket.IO: `battle:join` (проверка участия), `rtc:signal` пересылается только второму участнику. Инициатор offer — challenger; при каждом новом `rtcEpoch` (кто-то заново включил камеру) offer пересоздаётся.
4. Оба сообщили `connected` → `ACTIVE`; первый запрос nonce → `SCANNING`. Обрыв → `RECONNECTING` (20 с), восстановление возвращает прежнее состояние.
5. Перед сканом сайт ждёт до 40 с, пока лицо встанет в овал, и подсказывает, что исправить: попытку это не тратит.
   Скан 4 с × 10 FPS, ≥24/40 кадров, 1 повтор (начинается сам), общий лимит 20 с на участника. Клиент шлёт только агрегированный Feature Vector с одноразовым nonce (TTL 120 с, привязан к battle + user, хранится хешем).
6. Сервер валидирует вектор (`validateFeatureVector`), сам считает Score, при двух валидных → `EVALUATING` → одна транзакция: результат + 2 `rating_events` + рейтинги → `COMPLETED` (или `COMPLETED_UNRANKED`).
7. Технические исходы (`EXPIRED`, `DECLINED`, `CAMERA_ERROR`, `CONNECT_FAILED`, `NO_VALID_SCAN`, `ABORTED`, `FAILED_PROCESSING`) Elo не меняют.

Таймеры обрабатывает периодический sweeper по дедлайнам в БД (переживает рестарт процесса); события одного батла применяются последовательно.

## Принятые допущения (прошу подтвердить)
1. **Шкалы Face Score и Elo.** Работают предварительные шкалы `score-v1.1-preliminary`: откуда числа и чего они не гарантируют, описано в [face-engine/README.md](face-engine/README.md). На оценках людей они не проверены, поэтому по Math Model §10.2 батл завершается как `COMPLETED_UNRANKED` и Elo не меняется. Включить Elo локально: `DEV_APPLY_ELO_WITH_MOCK_SCORING=true` в `.env`.
2. **K-фактор парный**: K=32, пока хотя бы у одного участника < 20 рейтинговых батлов (Math Model §5.3, Diagrams §C), а не «на пользователя» (FR-19), чтобы сохранить ΔB = −ΔA.
3. **Отсчёт 25 с на WebRTC** начинается, когда готовы обе камеры (камера — 30 с от принятия). В спецификации старт этого таймера не уточнён.
4. **Победы/поражения/ничьи** в профиле и тай-брейк лидерборда (`rated_wins`) считаются только по рейтинговым батлам; «Батлов» — все завершённые со Score.
5. **Отправитель может отменить** своё PENDING-приглашение (статус `DECLINED`) — в спецификации не описано, но нужно против «дубликата активного приглашения».
6. **Аудио** в видеосвязи включено (с откатом на видео без звука); анализ использует только видео.
7. **Повторная загрузка страницы во время скана** перевыдаёт nonce той же попытки, а не тратит вторую.
8. **Аутентификация** — JWT в httpOnly cookie (SameSite=Lax), пароли — scrypt с солью. Сокеты авторизуются той же cookie.
9. **3D-модели (GLB)** — таблицы `avatars_3d` / `avatar_generation_jobs` созданы по ERD, API загрузки и валидации ещё не сделан (следующий этап). Витрина уже работает: лидерборд показывает опубликованную модель из `avatars_3d` при месте в топ-10. Сейчас такие модели есть только у демо-участников.
10. **WASM MediaPipe** раздаётся с нашего сервера (копируется из `node_modules` при `dev/build`), а модель `.task` скачивается с googleapis и сверяется по SHA-256.

11. **Бегущая строка на главной** показывает лидеров рейтинга, а не результаты дуэлей: батлы по требованиям приватные.
12. **Отзывы** (`/api/reviews`) в спецификации не описаны, но есть в дизайне KANON: один отзыв на участника, хранятся в базе.
13. **Одна дуэль одновременно**: принять приглашение нельзя, пока один из двоих в другой дуэли (код `BUSY`). В спецификации не описано, но камера у человека одна.

## Старые версии в репозитории
`backend/`, `docs/`, `docker-compose.yml`, файлы прямо во `frontend/` и `frontend/kanon-react/` остались от прежних версий. `npm run dev` их не использует.

## Известные ограничения
- TURN-сервер не развёрнут: эндпоинт `/api/battles/:id/ice-config` выдаёт короткоживущие credentials (coturn `use-auth-secret`), если заданы `TURN_URLS`/`TURN_SECRET`; без TURN соединение через строгий NAT может не установиться.
- Сканер работает в главном потоке (fallback из спецификации); в headless Chrome на CPU успевает ~25 кадров за 4 с. Перенос в Web Worker — задача face-engine.
- Клиентские метрики помечены `UNVERIFIED_CLIENT` — подмену в браузере сервер доказать не может (осознанный компромисс MVP).
- Production-сборка API (HTTPS/WSS, раздача `frontend/kanon/dist`) не настроена; есть rate limit на вход/регистрацию, helmet, лимиты размера сообщений.
