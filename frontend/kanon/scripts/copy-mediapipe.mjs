// Кладёт файлы MediaPipe (WASM) в public, чтобы сайт раздавал их сам, без сторонних серверов.
// Версия берётся та, с которой работает пакет face-engine.
import { cpSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const kanon = join(import.meta.dirname, "..");
const require = createRequire(join(kanon, "../../face-engine/package.json"));
const mediapipe = dirname(require.resolve("@mediapipe/tasks-vision"));

cpSync(join(mediapipe, "wasm"), join(kanon, "public/mediapipe/wasm"), { recursive: true });
