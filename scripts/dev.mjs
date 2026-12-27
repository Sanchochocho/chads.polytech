// Запускает сервер и сайт KANON одной командой: npm run dev (Windows, macOS, Linux)
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const root = join(import.meta.dirname, '..');
const isWindows = process.platform === 'win32';

/** Установленные библиотеки отстают от package-lock.json (новый проект, git pull, обновление)? */
function needsInstall() {
  const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8')).packages;
  try {
    const wanted = read('package-lock.json');
    const installed = read('node_modules/.package-lock.json');
    return Object.entries(wanted).some(([path, p]) => {
      if (!path.includes('node_modules/') || p.optional || p.devOptional || p.peer) return false;
      return p.link ? installed[path]?.resolved !== p.resolved : installed[path]?.version !== p.version;
    });
  } catch {
    return true;
  }
}

if (needsInstall()) {
  console.log('Устанавливаю библиотеки (npm install). Это нужно один раз после обновления проекта…');
  // Без отчётов npm: на экран попадут только ошибки
  const args = ['install', '--no-audit', '--no-fund', '--loglevel=error'];
  const options = { cwd: root, stdio: ['inherit', 'ignore', 'inherit'] };
  const npm = process.env.npm_execpath; // путь к самому npm, его передаёт команда npm run
  const r = npm
    ? spawnSync(process.execPath, [npm, ...args], options)
    : spawnSync(`npm ${args.join(' ')}`, { ...options, shell: true });
  if (r.status !== 0) {
    console.error('npm install не удался. Проверьте интернет и повторите npm run dev.');
    process.exit(1);
  }
  console.log('Библиотеки установлены.');
}

// Программы запускаются напрямую через Node.js, а не через npm: иначе при остановке Windows
// спрашивает за каждую «Завершить выполнение пакетного файла [Y(да)/N(нет)]?»
const require = createRequire(import.meta.url);
/** Файл, который запускает команду пакета (поле bin в его package.json). */
function binOf(name, from) {
  const file = require.resolve(`${name}/package.json`, { paths: [join(root, from)] });
  const { bin } = JSON.parse(readFileSync(file, 'utf8'));
  return join(dirname(file), typeof bin === 'string' ? bin : bin[name]);
}
const run = (folder, ...args) =>
  spawn(process.execPath, args, { cwd: join(root, folder), stdio: 'inherit', detached: !isWindows });

const copied = spawnSync(process.execPath, ['scripts/copy-mediapipe.mjs'], { cwd: join(root, 'frontend/kanon'), stdio: 'inherit' });
if (copied.status !== 0) process.exit(1);

const procs = [
  run('server', binOf('tsx', 'server'), 'watch', '--clear-screen=false', 'src/main.ts'),
  run('frontend/kanon', binOf('vite', 'frontend/kanon')),
];

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const p of procs) {
    if (p.exitCode !== null) continue;
    // Останавливаем процесс вместе с дочерними, иначе порты останутся заняты
    if (isWindows) spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore' });
    else try { process.kill(-p.pid, 'SIGTERM'); } catch {}
  }
  process.exitCode = code;
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
for (const p of procs) p.on('exit', (code) => stop(code ?? 0));
