# @mogg/face-engine — Geometry Engine, Quality Gate, Face Score, Elo (v0.1, прототип)

Реализация по спецификациям Mogg Battle v1.0 (Face Geometry Spec, Scoring Spec, Math Model & Algorithms, Implementation Decisions, Users/Interfaces v1.1).
TypeScript, ESM, без зависимостей от фреймворков. Браузерная часть — `@mediapipe/tasks-vision@1.3.0` (версия зафиксирована exact).

## Команды
```
npm ci
npm test            # 62 unit-теста (vitest)
npm run typecheck
npm run dev         # демо-страница (Vite) — камера, overlay ID, скан A/B, Score, исход, Elo
```

## Структура
| Модуль | Что делает | Спека |
|---|---|---|
| `src/geometry/landmarkMap.ts` | Landmark mapping geom-v1.0, пары симметрии, якоря оси | FGS §4 |
| `src/geometry/pose.ts` | 4×4 matrix → yaw/pitch/roll (°), порядок Ry·Rx·Rz, автоопределение column/row-major | FGS §6 |
| `src/geometry/metrics.ts` | пиксели, roll correction вокруг центра bbox, G01–G08, SYE (TLS-ось + отражение) | FGS §3, §5 |
| `src/quality/*` | Quality Gate quality-v1.0 (лица, валидность точек, поза, bbox, blendshapes, яркость crop) | FGS §6 |
| `src/aggregation/aggregate.ts` | ≥24 кадров, 3×MAD, медиана, stability (Rel. MAD ≤5%, MAD ≤1.5°) | FGS §7 |
| `src/scan/collector.ts` | ядро попытки скана (без DOM, тестируемо) | MM §3.2 |
| `src/scan/mediapipeScanner.ts` | `FaceScanner` для браузера: 10 FPS × 4 c, 1 повтор, лимит 20 c, checksum модели | FGS §2, ID §2, §4 |
| `src/contracts/featureVector.ts` | Feature Vector, qualityFlags, интерфейс `FaceScanner` | FGS §8 |
| `src/scoring/*` | `ScoringEngine`, scoring artifact, **mock**-артефакт, проверка вектора на сервере, исход (порог 2.0) | SS §3, §6, §7, §9 |
| `src/rating/elo.ts` | Elo elo-v1.0: E_A, ΔA=round(K(S−E)), ΔB=−ΔA, парный K 32/24, лимит реваншей, запрет Elo в mock | SS §8, MM §5 |

Импорт: `@mogg/face-engine` (сервер и браузер, без DOM) и `@mogg/face-engine/browser` (+ MediaPipe-сканер).

## Допущения (нужно подтвердить)
- **A1. Utility curves — mock.** Калибровки нет, поэтому `MOCK_SCORING_ARTIFACT` (`score-v1.0-mock`, `mode: 'mock'`): треугольные кривые 20→80→20 вокруг значений метрик canonical face model MediaPipe (усреднённая модель, не эталон), убывающие 90→20 для G06/G08. Elo в mock не меняется (`isRatingEligible`). Структура P/E/C/J/S и веса 20/25/15/20/20 — строго по спеке.
- **A2. Порядок осей позы:** R = Ry(yaw)·Rx(pitch)·Rz(roll); +roll = против часовой на невидеркальном кадре; +yaw = нос к правому краю кадра; +pitch = нос вниз. Пороги симметричны, поэтому знак важен только для roll correction — он покрыт тестом (без правильного знака G06 > 20°).
- **A3. Stability gate (подтверждено владельцем 08.12):** Relative MAD ≤5% применяется к G01–G04, G07; MAD ≤1.5° — к G05, G06. **G08 (SYE) исключён**: это малая «ошибка» (~0.01–0.03), её относительный MAD почти всегда >5%, и скан проваливался бы постоянно. Настраивается `stabilityRatioFeatures`.
- **A4. «Нейтральная мимика» для пары 61/291:** кадр прошёл Gate (jawOpen <0.25) и mouthSmileLeft/Right <0.5.
- **A5. Confidence ≥0.70** задаётся в опциях FaceLandmarker (Web API не возвращает per-face confidence).
- **A6. Clipped pixel:** luma (Rec.601) ≤5 или ≥250. Проверки размытия в спеке нет порога — не реализована, код LOW_LIGHT_OR_BLUR выдаётся по яркости.
- **A7. Окно capturedAt:** не старше 120 c (как TTL nonce) и не более 10 c в будущем.
- **A8. Допустимые диапазоны G01–G08** для INVALID_SCORE_INPUT — широкие инженерные границы в артефакте (`inputRanges`).
- **A9. Округление:** половины от нуля (Score и ΔA), с подавлением ошибок плавающей точки. Score округляется до сравнения с порогом ничьей.
- **A10. K-factor парный (подтверждено владельцем 08.12)** (Math Model §5.3): K=32, пока хотя бы у одного <20 рейтинговых батлов; Scoring Spec §8 формулирует его на пользователя — взят вариант Math Model, т.к. он сохраняет ΔB=−ΔA.
- **A13.** WASM MediaPipe по умолчанию берётся с того же origin (`/mediapipe/wasm`, копируется из node_modules плагином `mediapipeWasm()` в vite.config.ts); CDN — только явно через `wasmBaseUrl: CDN_WASM_BASE_URL`.
- **A11.** Сканер работает в главном потоке с троттлингом 10 FPS (разрешённый fallback); перенос в Web Worker — следующий шаг.
- **A12.** Ось симметрии — total least squares (перпендикулярные расстояния), а не регрессия y на x.

## quality-v1.1 (решение владельца 08.12.2026)
Высота лица должна быть 40–60% высоты кадра (в v1.0 было ≥30%). Остальные условия не изменились: ≥160 px и ширина ≥20% кадра. При типичной веб-камере это примерно 40–57 см от камеры. G01 в этом окне меняется примерно на ±3.5% вместо ~8%. Замечание: на кадре 16:9 условие «ширина ≥20%» срабатывает раньше нижней границы 40% по высоте. Из-за него дальняя граница фактически ~50 см.

## Найденный риск (важно)
Тест `KNOWN LIMITATION` показывает: из-за перспективы камеры G01 меняется на ~8% между 35 и 60 см от камеры (точки 234/454 лежат ~5.5 см глубже глаз). Gate по размеру bbox (≥30% кадра) допускает дистанцию примерно 22–70 см, поэтому одно и то же лицо может получать разный G01/G03/G04 в зависимости от дистанции. Варианты: сузить окно размера лица (например, высота bbox 40–60% кадра) в quality-v1.1 или учитывать дистанцию в калибровке.

## Что проверить на реальной камере (демо)
1. Overlay: каждый ID попадает в ожидаемую точку (FGS §10).
2. `roll(matrix)` и `roll(линия глаз)` совпадают по знаку и примерно по величине — подтверждает оси матрицы tasks-vision.
3. Повторяемость: несколько сканов подряд, Score отличается ≤3 пунктов.

## Не входит сюда (сторона Backend)
Хранилище и одноразовость nonce, привязка к battleId+userId, auth, транзакция PostgreSQL для Battle result + 2 RatingEvent, подсчёт реваншей за 24 ч. Для них есть чистые функции (`validateFeatureVector`, `decideOutcome`, `computeElo`, `isRatingEligible`).

`test/fixtures/canonical_face_model.obj` — из репозитория MediaPipe (Apache-2.0), используется для синтетических тестов.
