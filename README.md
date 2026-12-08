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
| `web/` | React + Vite: вход, регистрация, лидерборд с топ-10, поиск, профиль, приглашения, комната батла, результат |
| `e2e/` | Сквозные сценарии двумя браузерами (Playwright + Chrome с фейковой камерой) |

## Запуск локально (Windows, macOS, Linux — Docker не нужен)
Нужны **Node.js 22+** и **PostgreSQL 16** (на Windows — установщик с postgresql.org; пароль пользователя `postgres`, заданный при установке, понадобится один раз).

```bash
npm install
copy .env.example .env          # Windows (cmd/PowerShell); на macOS/Linux: cp .env.example .env
npm run db:setup                # спросит пароль postgres и создаст роль mogg и базы mogg, mogg_test
npm run dev                     # API на :3001 + сайт на http://localhost:5173 (миграции применяются при старте)
```
- `db:setup` идемпотентен: повторный запуск ничего не ломает. Пароль можно передать без вопроса: `set PG_SUPERUSER_PASSWORD=...` (cmd) / `$env:PG_SUPERUSER_PASSWORD="..."` (PowerShell). Имя/пароль роли и базы берутся из `DATABASE_URL` в `.env`.
- Сервер сам читает `.env` из корня репозитория, экспортировать переменные вручную не нужно.
- Можно запускать по отдельности: `npm run dev:server` и `npm run dev:web`.
- Камера в браузере работает на `http://localhost` без HTTPS. Для двух участников откройте обычное окно и окно инкогнито (или другой браузер), зарегистрируйте двух пользователей, найдите соперника, пригласите и примите приглашение.

DEV-режимы (только вне `NODE_ENV=production`):
- `?scanner=mock` в адресе комнаты — заглушка сканера (синтетические метрики, лицо не анализируется); `?scanner=real` — вернуть MediaPipe.
- `DEV_APPLY_ELO_WITH_MOCK_SCORING=true` — применять Elo при mock scoring (по спецификации выключено до калибровки).

## Тесты
```bash
npm test                                  # face-engine (62) + server (23, нужен PostgreSQL mogg_test)
node e2e/battle.e2e.mjs                   # 2 браузера: приглашение → WebRTC → скан → результат → лидерборд
RELOAD=1 node e2e/battle.e2e.mjs          # + перезагрузка страницы соперника посреди батла
node e2e/real-scanner-noface.e2e.mjs      # реальный MediaPipe на фейковой камере: NO_FACE → повтор → NO_VALID_SCAN
```
e2e требуют запущенного `npm run dev`, Google Chrome и пакета `playwright` (`npm i -D playwright` в корне).

## Поток батла (Diagrams 06, 07A/07B)
1. `POST /api/battles` — Battle создаётся в `PENDING`, TTL приглашения 60 с, адресат получает `invite:new`.
2. Адресат `accept` → `CONNECTING`: камера 30 с; после готовности обеих камер — 25 с на WebRTC; максимум 120 с от принятия.
3. Socket.IO: `battle:join` (проверка участия), `rtc:signal` пересылается только второму участнику. Инициатор offer — challenger; при каждом новом `rtcEpoch` (кто-то заново включил камеру) offer пересоздаётся.
4. Оба сообщили `connected` → `ACTIVE`; первый запрос nonce → `SCANNING`. Обрыв → `RECONNECTING` (20 с), восстановление возвращает прежнее состояние.
5. Скан 4 с × 10 FPS, ≥24/40 кадров, 1 повтор, общий лимит 20 с на участника. Клиент шлёт только агрегированный Feature Vector с одноразовым nonce (TTL 120 с, привязан к battle + user, хранится хешем).
6. Сервер валидирует вектор (`validateFeatureVector`), сам считает Score, при двух валидных → `EVALUATING` → одна транзакция: результат + 2 `rating_events` + рейтинги → `COMPLETED` (или `COMPLETED_UNRANKED`).
7. Технические исходы (`EXPIRED`, `DECLINED`, `CAMERA_ERROR`, `CONNECT_FAILED`, `NO_VALID_SCAN`, `ABORTED`, `FAILED_PROCESSING`) Elo не меняют.

Таймеры обрабатывает периодический sweeper по дедлайнам в БД (переживает рестарт процесса); события одного батла применяются последовательно.

## Принятые допущения (прошу подтвердить)
1. **Mock scoring и Elo.** Калиброванных utility curves нет, поэтому сервер использует `MOCK_SCORING_ARTIFACT` (`score-v1.0-mock`). По Math Model §10.2 в этом режиме батл завершается как `COMPLETED_UNRANKED` и Elo не меняется; экран результата это показывает. Для демонстрации рейтинга есть dev-флаг `DEV_APPLY_ELO_WITH_MOCK_SCORING`.
2. **K-фактор парный**: K=32, пока хотя бы у одного участника < 20 рейтинговых батлов (Math Model §5.3, Diagrams §C), а не «на пользователя» (FR-19), чтобы сохранить ΔB = −ΔA.
3. **Отсчёт 25 с на WebRTC** начинается, когда готовы обе камеры (камера — 30 с от принятия). В спецификации старт этого таймера не уточнён.
4. **Победы/поражения/ничьи** в профиле и тай-брейк лидерборда (`rated_wins`) считаются только по рейтинговым батлам; «Батлов» — все завершённые со Score.
5. **Отправитель может отменить** своё PENDING-приглашение (статус `DECLINED`) — в спецификации не описано, но нужно против «дубликата активного приглашения».
6. **Аудио** в видеосвязи включено (с откатом на видео без звука); анализ использует только видео.
7. **Повторная загрузка страницы во время скана** перевыдаёт nonce той же попытки, а не тратит вторую.
8. **Аутентификация** — JWT в httpOnly cookie (SameSite=Lax), пароли — scrypt с солью. Сокеты авторизуются той же cookie.
9. **3D-модели (GLB)** — таблицы `avatars_3d` / `avatar_generation_jobs` созданы по ERD, API загрузки/валидации и витрина ещё не сделаны (следующий этап). На карточках топ-10 пока «3D-модель не опубликована».
10. **WASM MediaPipe** раздаётся с нашего сервера (копируется из `node_modules` при `dev/build`), а модель `.task` скачивается с googleapis и сверяется по SHA-256.

## Известные ограничения
- TURN-сервер не развёрнут: эндпоинт `/api/battles/:id/ice-config` выдаёт короткоживущие credentials (coturn `use-auth-secret`), если заданы `TURN_URLS`/`TURN_SECRET`; без TURN соединение через строгий NAT может не установиться.
- Сканер работает в главном потоке (fallback из спецификации); в headless Chrome на CPU успевает ~25 кадров за 4 с. Перенос в Web Worker — задача face-engine.
- Клиентские метрики помечены `UNVERIFIED_CLIENT` — подмену в браузере сервер доказать не может (осознанный компромисс MVP).
- Production-сборка API (HTTPS/WSS, раздача `web/dist`) не настроена; есть rate limit на вход/регистрацию, helmet, лимиты размера сообщений.
