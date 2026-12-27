import {
  ArtifactScoringEngine, PRELIMINARY_SCORING_ARTIFACT, MediaPipeFaceScanner, MAPPED_LANDMARK_IDS, LM,
  decideOutcome, computeElo, isRatingEligible, GEOMETRY_VERSION, QUALITY_VERSION, RATING_RULES_VERSION,
  type FeatureVector, type ScoreOutput,
} from '../src/browser.js';

const $ = <T extends Element>(s: string) => document.querySelector(s) as T;
const video = $<HTMLVideoElement>('#video');
const overlay = $<HTMLCanvasElement>('#overlay');
const live = $<HTMLPreElement>('#live');
const status = $<HTMLSpanElement>('#status');
const engine = new ArtifactScoringEngine(PRELIMINARY_SCORING_ARTIFACT);
const scanner = new MediaPipeFaceScanner();
const results: Partial<Record<'A' | 'B', { vector: FeatureVector; score: ScoreOutput }>> = {};
const battleIds: Record<'A' | 'B', string> = { A: crypto.randomUUID(), B: crypto.randomUUID() };
let scanning = false;

const HINTS: Record<string, string> = {
  NO_FACE: 'Лицо не найдено — переместитесь в кадр', MULTIPLE_FACES: 'Оставьте в кадре только участника',
  POSE_OUT_OF_RANGE: 'Смотрите прямо в камеру', FACE_TOO_FAR: 'Подойдите ближе к камере', FACE_TOO_CLOSE: 'Отодвиньтесь от камеры', LOW_LIGHT_OR_BLUR: 'Улучшите освещение',
  BLINK: 'Не моргайте', JAW_OPEN: 'Закройте рот', LANDMARKS_INVALID: 'Лицо целиком в кадре', QUALITY_UNSTABLE: 'Держите голову неподвижно',
};

$<HTMLButtonElement>('#cam').onclick = async () => {
  try {
    status.textContent = 'Запрос камеры…';
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    video.srcObject = stream; await video.play();
    status.textContent = 'Загрузка Face Landmarker и проверка checksum модели…';
    await scanner.init();
    status.textContent = `Готово. ${video.videoWidth}×${video.videoHeight}. modelHash ${scanner.getModelHash().slice(0, 19)}…`;
    if (video.videoWidth < 640 || video.videoHeight < 480) status.textContent += ' ⚠ ниже минимума 640×480';
    document.querySelectorAll<HTMLButtonElement>('[data-scan]').forEach((b) => (b.disabled = false));
    previewLoop();
  } catch (e) {
    const err = e as Error;
    status.textContent = err.name === 'NotAllowedError' ? 'CAMERA_PERMISSION_DENIED: разрешите доступ к камере в настройках сайта' : `Ошибка: ${err.message}`;
  }
};

function previewLoop() {
  setInterval(() => {
    if (scanning) return;
    const r = scanner.inspect(video);
    if (r) draw(r);
  }, 100); // 10 FPS
}

function draw(r: NonNullable<ReturnType<MediaPipeFaceScanner['inspect']>>) {
  overlay.width = r.frameWidth; overlay.height = r.frameHeight;
  const ctx = overlay.getContext('2d')!;
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  const face = r.result.faceLandmarks[0];
  const g = r.gate;
  const pose = 'pose' in g && g.pose ? g.pose : undefined;
  let eyeLineRoll = NaN;
  if (face) {
    const ids = ($<HTMLInputElement>('#ids')).checked;
    ctx.font = '13px monospace';
    for (const id of MAPPED_LANDMARK_IDS) {
      const p = face[id]; const x = p.x * r.frameWidth, y = p.y * r.frameHeight;
      ctx.fillStyle = g.ok ? '#3f3' : '#f93';
      ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill();
      if (ids) {
        // Текст рисуем «анти-зеркально», чтобы читался на зеркальном preview.
        ctx.save(); ctx.translate(x, y); ctx.scale(-1, 1); ctx.fillStyle = '#fff'; ctx.fillText(String(id), 4, -4); ctx.restore();
      }
    }
    // Независимая оценка roll по линии глаз (для проверки знака матрицы): >0 = CCW на невидеркальном кадре.
    const a = face[LM.R_EYE_OUTER], b = face[LM.L_EYE_OUTER];
    eyeLineRoll = -Math.atan2((b.y - a.y) * r.frameHeight, (b.x - a.x) * r.frameWidth) * 180 / Math.PI;
  }
  live.textContent = [
    `лиц: ${r.result.faceLandmarks.length}   кадр: ${g.ok ? 'OK' : 'отклонён — ' + (HINTS[g.reason] ?? g.reason)}`,
    pose ? `yaw ${pose.yawDeg.toFixed(1)}°  pitch ${pose.pitchDeg.toFixed(1)}°  roll(matrix) ${pose.rollDeg.toFixed(1)}°  roll(линия глаз) ${eyeLineRoll.toFixed(1)}°` : '',
    'Проверка осей: roll(matrix) и roll(линия глаз) должны совпадать по знаку; поворот головы вправо на экране-зеркале = yaw < 0.',
    g.ok && g.luma ? `яркость ${g.luma.meanLuma.toFixed(0)}  clipped ${(g.luma.clippedFrac * 100).toFixed(1)}%` : '',
  ].filter(Boolean).join('\n');
}

document.querySelectorAll<HTMLButtonElement>('[data-scan]').forEach((btn) => {
  btn.onclick = async () => {
    const slot = btn.dataset.scan as 'A' | 'B';
    const out = $<HTMLPreElement>(`[data-out="${slot}"]`);
    scanning = true; btn.disabled = true;
    const r = await scanner.scan(video, { battleId: battleIds[slot], challengeNonce: crypto.randomUUID() }, (p) => {
      out.textContent = `Попытка ${p.attempt}/2 · кадров ${p.candidates}/${p.maxCandidates} · валидных ${p.validFrames} (мин ${p.minValidFrames})` + (p.hint ? `\n${HINTS[p.hint] ?? p.hint}` : '');
    });
    scanning = false;
    if (!r.ok) {
      out.textContent = `${r.code}${r.hint ? ' — ' + (HINTS[r.hint] ?? r.hint) : ''}\n${r.retryAllowed ? 'Доступна 1 повторная попытка.' : 'Попытки исчерпаны: NO_VALID_SCAN, Elo не меняется.'}`;
      btn.disabled = !r.retryAllowed;
      delete results[slot];
    } else {
      const score = engine.score(r.vector.metrics);
      results[slot] = { vector: r.vector, score };
      const m = r.vector.metrics;
      out.textContent = [
        `Face Score: ${score.score}  (raw ${score.components.raw.toFixed(2)})`,
        `P ${score.components.P.toFixed(1)}  E ${score.components.E.toFixed(1)}  C ${score.components.C.toFixed(1)}  J ${score.components.J.toFixed(1)}  S ${score.components.S.toFixed(1)}`,
        `G01 FWH ${m.G01.toFixed(4)}   G02 LFR ${m.G02.toFixed(4)}`,
        `G03 EWR ${m.G03.toFixed(4)}   G04 IOR ${m.G04.toFixed(4)}`,
        `G05 CTR ${m.G05.toFixed(2)}°   G06 CTB ${m.G06.toFixed(2)}°`,
        `G07 JMR ${m.G07.toFixed(4)}   G08 SYE ${m.G08.toFixed(4)}`,
        `validFrames ${r.vector.validFrameCount} · flags ${r.vector.qualityFlags.join(',')}`,
        '', 'Feature Vector (то, что уходит на сервер):', JSON.stringify(r.vector, null, 1),
      ].join('\n');
    }
    renderResult();
  };
});
document.querySelectorAll<HTMLButtonElement>('[data-reset]').forEach((btn) => {
  btn.onclick = () => {
    const slot = btn.dataset.reset as 'A' | 'B';
    scanner.reset(battleIds[slot]); battleIds[slot] = crypto.randomUUID(); delete results[slot];
    $<HTMLPreElement>(`[data-out="${slot}"]`).textContent = '—';
    $<HTMLButtonElement>(`[data-scan="${slot}"]`).disabled = !video.srcObject;
    renderResult();
  };
});

function renderResult() {
  const el = $<HTMLPreElement>('#result');
  const A = results.A, B = results.B;
  if (!A || !B) { el.textContent = 'Нужны два валидных скана.'; return; }
  const { outcome } = decideOutcome(A.score.score, B.score.score);
  const num = (s: string) => Number(($<HTMLInputElement>(s)).value);
  const elo = computeElo({ ratingA: num('[data-elo="A"]'), ratingB: num('[data-elo="B"]'), ratedBattlesA: num('[data-n="A"]'), ratedBattlesB: num('[data-n="B"]'), outcome });
  const eligible = isRatingEligible(engine.mode, 0);
  el.textContent = [
    `Score A ${A.score.score} · Score B ${B.score.score} · |Δ| ${Math.abs(A.score.score - B.score.score)} (ничья при ≤ 2.0)`,
    `Исход: ${outcome}`,
    eligible ? `Elo: A ${elo.deltaA >= 0 ? '+' : ''}${elo.deltaA} → ${elo.newRatingA}; B ${elo.deltaB >= 0 ? '+' : ''}${elo.deltaB} → ${elo.newRatingB} (K=${elo.k})`
      : `Elo НЕ меняется: scoring mode = ${engine.mode}. Гипотетически было бы A ${elo.deltaA >= 0 ? '+' : ''}${elo.deltaA}, B ${elo.deltaB >= 0 ? '+' : ''}${elo.deltaB} (K=${elo.k}, E_A=${elo.expectedA.toFixed(3)})`,
    `Версии: ${GEOMETRY_VERSION} · ${QUALITY_VERSION} · ${engine.version} · ${RATING_RULES_VERSION}`,
  ].join('\n');
}
