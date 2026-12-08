import { cpSync, mkdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Копирует WASM MediaPipe из node_modules в public/mediapipe/wasm (DEFAULT_WASM_BASE_URL='/mediapipe/wasm'). */
export function mediapipeWasm(publicDir = 'demo/public'): Plugin {
  return {
    name: 'mediapipe-wasm',
    buildStart() {
      const dst = `${publicDir}/mediapipe/wasm`;
      mkdirSync(dst, { recursive: true });
      cpSync('node_modules/@mediapipe/tasks-vision/wasm', dst, { recursive: true });
    },
  };
}

export default defineConfig({ root: 'demo', build: { outDir: '../dist-demo', emptyOutDir: true }, plugins: [mediapipeWasm()] });
