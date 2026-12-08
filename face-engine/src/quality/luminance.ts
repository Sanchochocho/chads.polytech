export interface LumaStats { meanLuma: number; clippedFrac: number }

/**
 * Яркость crop лица по RGBA-буферу (ImageData.data). Luma = Rec.601: 0.299R + 0.587G + 0.114B.
 * Clipped = luma ≤ low или ≥ high (пересвет/провал).
 */
export function lumaStats(rgba: ArrayLike<number>, low: number, high: number): LumaStats {
  const n = rgba.length >> 2;
  if (n === 0) return { meanLuma: NaN, clippedFrac: 1 };
  let sum = 0, clipped = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const y = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    sum += y;
    if (y <= low || y >= high) clipped++;
  }
  return { meanLuma: sum / n, clippedFrac: clipped / n };
}
