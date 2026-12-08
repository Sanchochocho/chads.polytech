// Самостоятельный хостинг WASM MediaPipe (версия из lockfile), без CDN.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
// Ищем пакет вверх по дереву node_modules (npm workspaces поднимают его в корень)
let dir = join(import.meta.dirname, '..');
let pkgDir = '';
for (let i = 0; i < 4 && !pkgDir; i++, dir = join(dir, '..')) {
  const cand = join(dir, 'node_modules', '@mediapipe', 'tasks-vision');
  if (existsSync(cand)) pkgDir = cand;
}
if (!pkgDir) throw new Error('@mediapipe/tasks-vision не установлен');
const out = join(import.meta.dirname, '..', 'public', 'mediapipe', 'wasm');
mkdirSync(out, { recursive: true });
cpSync(join(pkgDir, 'wasm'), out, { recursive: true });
console.log('MediaPipe WASM →', out);
