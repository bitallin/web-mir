/**
 * Shared helpers for the hand-authored sprite builders. The placeholder
 * generator in `generateCharacters.ts` stays untouched; these helpers are for
 * assets that go through the "master → deterministic build" pipeline: a
 * silhouette outline pass, a fixed top-left light pass, and a ground shadow.
 *
 * Everything here is deterministic and operates on the existing `Raster`.
 */
import { type Raster, type Rgba } from './raster';

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

/** Multiplies RGB by `factor` (1 = unchanged); alpha is preserved. */
export function adjust(color: Rgba, factor: number): Rgba {
  return [
    clampChannel(color[0] * factor),
    clampChannel(color[1] * factor),
    clampChannel(color[2] * factor),
    color[3],
  ];
}

export function withAlpha(color: Rgba, alpha: number): Rgba {
  return [color[0], color[1], color[2], clampChannel(alpha)];
}

function alphaMask(raster: Raster): Uint8Array {
  const mask = new Uint8Array(raster.width * raster.height);
  for (let index = 0; index < mask.length; index += 1) {
    mask[index] = (raster.data[index * 4 + 3] ?? 0) > 0 ? 1 : 0;
  }
  return mask;
}

/**
 * Lightens every opaque pixel whose upper neighbour is empty, so the whole
 * sheet shares one light direction instead of each part guessing. Run before
 * `outline`; the outline itself must not be lit.
 */
export function lightTopEdges(raster: Raster, factor: number): void {
  const mask = alphaMask(raster);
  for (let y = 0; y < raster.height; y += 1) {
    for (let x = 0; x < raster.width; x += 1) {
      const index = y * raster.width + x;
      if (mask[index] === 0) {
        continue;
      }
      const above = y === 0 ? 0 : (mask[index - raster.width] ?? 0);
      if (above === 1) {
        continue;
      }
      const offset = index * 4;
      raster.data[offset] = clampChannel((raster.data[offset] ?? 0) * factor);
      raster.data[offset + 1] = clampChannel((raster.data[offset + 1] ?? 0) * factor);
      raster.data[offset + 2] = clampChannel((raster.data[offset + 2] ?? 0) * factor);
    }
  }
}

/** Darkens the lower silhouette edge to keep sprites grounded. */
export function shadeBottomEdges(raster: Raster, factor: number): void {
  const mask = alphaMask(raster);
  for (let y = 0; y < raster.height; y += 1) {
    for (let x = 0; x < raster.width; x += 1) {
      const index = y * raster.width + x;
      if (mask[index] === 0) {
        continue;
      }
      const below = y === raster.height - 1 ? 0 : (mask[index + raster.width] ?? 0);
      if (below === 1) {
        continue;
      }
      const offset = index * 4;
      raster.data[offset] = clampChannel((raster.data[offset] ?? 0) * factor);
      raster.data[offset + 1] = clampChannel((raster.data[offset + 1] ?? 0) * factor);
      raster.data[offset + 2] = clampChannel((raster.data[offset + 2] ?? 0) * factor);
    }
  }
}

/** Adds a one-pixel outline around the filled silhouette. */
export function outlineSilhouette(raster: Raster, color: Rgba): void {
  const mask = alphaMask(raster);
  const width = raster.width;
  const height = raster.height;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      if (mask[index] === 1) {
        continue;
      }
      const near =
        (x > 0 && mask[index - 1] === 1) ||
        (x < width - 1 && mask[index + 1] === 1) ||
        (y > 0 && mask[index - width] === 1) ||
        (y < height - 1 && mask[index + width] === 1);
      if (!near) {
        continue;
      }
      const offset = index * 4;
      raster.data[offset] = color[0];
      raster.data[offset + 1] = color[1];
      raster.data[offset + 2] = color[2];
      raster.data[offset + 3] = color[3];
    }
  }
}

/** Soft ground shadow; drawn after the outline so it is never outlined. */
export function groundShadow(
  raster: Raster,
  centerX: number,
  centerY: number,
  radiusX: number,
  radiusY: number,
  color: Rgba,
): void {
  raster.ellipse(centerX, centerY, radiusX, radiusY, color);
}

/**
 * Shifts every row above `maxY` horizontally by `dx`. Diagonals use it to turn
 * the head and shoulders slightly without a second full drawing.
 */
export function shearTop(raster: Raster, maxY: number, dx: number): void {
  if (dx === 0) {
    return;
  }
  const width = raster.width;
  const stride = width * 4;
  const row = new Uint8Array(stride);
  for (let y = 0; y < Math.min(maxY, raster.height); y += 1) {
    row.set(raster.data.subarray(y * stride, y * stride + stride));
    for (let x = 0; x < width; x += 1) {
      const source = x - dx;
      const to = y * stride + x * 4;
      if (source < 0 || source >= width) {
        raster.data.fill(0, to, to + 4);
        continue;
      }
      const from = source * 4;
      raster.data[to] = row[from] ?? 0;
      raster.data[to + 1] = row[from + 1] ?? 0;
      raster.data[to + 2] = row[from + 2] ?? 0;
      raster.data[to + 3] = row[from + 3] ?? 0;
    }
  }
}

export function mirror(source: Raster, target: Raster): void {
  target.mirrorFrom(source);
}

/** Copies a frame raster into one cell of a sheet. */
export function blitFrame(
  sheet: Raster,
  source: Raster,
  row: number,
  column: number,
  columns: number,
): void {
  const frameWidth = source.width;
  const frameHeight = source.height;
  for (let y = 0; y < frameHeight; y += 1) {
    for (let x = 0; x < frameWidth; x += 1) {
      const from = (y * frameWidth + x) * 4;
      const to = ((row * frameHeight + y) * frameWidth * columns + column * frameWidth + x) * 4;
      sheet.data[to] = source.data[from] ?? 0;
      sheet.data[to + 1] = source.data[from + 1] ?? 0;
      sheet.data[to + 2] = source.data[from + 2] ?? 0;
      sheet.data[to + 3] = source.data[from + 3] ?? 0;
    }
  }
}
