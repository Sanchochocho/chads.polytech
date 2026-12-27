// Сканер лица. Настоящий сканер (MediaPipe + Geometry Engine) лежит в пакете face-engine.
import { GEOMETRY_VERSION, QUALITY_VERSION } from "@mogg/face-engine";
import { DEV_MOCK_SCANNER_HASH } from "@mogg/shared";

const DEV_KEY = "mogg.devScanner";

// Для разработки: адрес с ?scanner=mock включает заглушку вместо скана, ?scanner=real выключает.
// Сервер принимает заглушку только вне production.
export function rememberScannerChoice(choice) {
  if (choice === "mock") localStorage.setItem(DEV_KEY, "mock");
  if (choice === "real") localStorage.removeItem(DEV_KEY);
}
export const wantsMockScanner = () => localStorage.getItem(DEV_KEY) === "mock";

// Возвращает готовый к работе сканер. Модель (около 4 МБ) скачивается только здесь.
export async function createScanner(useMock) {
  if (useMock) return new MockScanner();
  const { MediaPipeFaceScanner } = await import("@mogg/face-engine/browser");
  const scanner = new MediaPipeFaceScanner({ wasmBaseUrl: "/mediapipe/wasm" });
  await scanner.init();
  return scanner;
}

// Заглушка: лицо не анализирует, отдаёт похожие на правду случайные измерения
class MockScanner {
  async scan(video, { battleId, challengeNonce }, onProgress) {
    let validFrames = 0;
    for (let i = 1; i <= 40; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (i % 5 !== 0) validFrames++;
      onProgress({ candidates: i, validFrames });
    }
    const near = (value, spread) => Number((value + (Math.random() - 0.5) * spread).toFixed(4));
    return {
      ok: true,
      vector: {
        battleId,
        challengeNonce,
        capturedAt: new Date().toISOString(),
        geometryVersion: GEOMETRY_VERSION,
        modelHash: DEV_MOCK_SCANNER_HASH,
        qualityVersion: QUALITY_VERSION,
        validFrameCount: validFrames,
        metrics: {
          G01: near(0.88, 0.12), G02: near(0.36, 0.06), G03: near(0.21, 0.04), G04: near(0.45, 0.06),
          G05: near(4, 8), G06: Math.abs(near(1.5, 3)), G07: near(0.8, 0.12), G08: Math.abs(near(0.03, 0.03)),
        },
        qualityFlags: [
          "SINGLE_FACE", "LANDMARKS_VALID", "POSE_OK", "FACE_SIZE_OK",
          "EXPRESSION_OK", "LIGHT_OK", "MIN_FRAMES_OK", "STABILITY_OK",
        ],
        clientIntegrity: "UNVERIFIED_CLIENT",
      },
    };
  }
}
