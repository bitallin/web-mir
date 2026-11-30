/**
 * Deterministic pixel-paint toolkit for world art.
 *
 * Terrain and props are painted here instead of rendered in Blender: at
 * 64x32 a Cycles render can only produce smooth gradients, which is what made
 * the first world read as a low-poly prototype (ADR-067 direction, ADR-070
 * production route). Everything below is seeded arithmetic, so the same seed
 * always produces the same bytes and regenerating a clean tree is a no-op.
 */
import type { Raster, Rgba } from './raster';

export type Palette = readonly Rgba[];

export function color(hex: number): Rgba {
  return [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff, 255];
}

export function withAlpha(value: Rgba, alpha: number): Rgba {
  return [value[0], value[1], value[2], Math.max(0, Math.min(255, Math.round(alpha)))];
}

export function mixColor(a: Rgba, b: Rgba, t: number): Rgba {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
    Math.round(a[3] + (b[3] - a[3]) * k),
  ];
}

export function shade(value: Rgba, factor: number): Rgba {
  return [
    Math.max(0, Math.min(255, Math.round(value[0] * factor))),
    Math.max(0, Math.min(255, Math.round(value[1] * factor))),
    Math.max(0, Math.min(255, Math.round(value[2] * factor))),
    value[3],
  ];
}

/** Integer hash in [0, 1). Same inputs, same value, on every machine. */
export function hash(x: number, y: number, seed: number): number {
  let value = Math.imul(x | 0, 0x85ebca6b) ^ Math.imul(y | 0, 0xc2b2ae35) ^ Math.imul(seed | 0, 0x27d4eb2f);
  value ^= value >>> 15;
  value = Math.imul(value, 0x2c1b3c6d);
  value ^= value >>> 12;
  return (value >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Value noise with smooth interpolation; coordinates are in pixels. */
export function noise(x: number, y: number, seed: number, scale = 1): number {
  const sx = x / scale;
  const sy = y / scale;
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const fx = smoothstep(sx - x0);
  const fy = smoothstep(sy - y0);
  const a = hash(x0, y0, seed);
  const b = hash(x0 + 1, y0, seed);
  const c = hash(x0, y0 + 1, seed);
  const d = hash(x0 + 1, y0 + 1, seed);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

export function fbm(x: number, y: number, seed: number, scale: number, octaves = 3): number {
  let total = 0;
  let weight = 0;
  let amplitude = 1;
  let step = scale;
  for (let octave = 0; octave < octaves; octave += 1) {
    total += noise(x, y, seed + octave * 101, step) * amplitude;
    weight += amplitude;
    amplitude *= 0.5;
    step *= 0.5;
  }
  return total / weight;
}

/** 2:1 diamond mask used by every ground tile. */
export function insideDiamond(x: number, y: number, width: number, height: number): boolean {
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  // Slight overdraw closes the hairline between neighbouring diamonds.
  return Math.abs(x - cx) / (width / 2) + Math.abs(y - cy) / (height / 2) <= 1.06;
}

/**
 * Ground tiles must join without a visible border, so the material simply
 * fills the diamond; only props get an ink outline.
 */
export function paintDiamond(
  raster: Raster,
  offsetX: number,
  offsetY: number,
  width: number,
  height: number,
  paint: (x: number, y: number) => Rgba | null,
): void {
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!insideDiamond(x, y, width, height)) {
        continue;
      }
      const pixel = paint(x, y);
      if (pixel !== null) {
        raster.pixel(offsetX + x, offsetY + y, pixel);
      }
    }
  }
}

export type Mask = {
  width: number;
  height: number;
  filled: Uint8Array;
};

export function createMask(width: number, height: number): Mask {
  return { width, height, filled: new Uint8Array(width * height) };
}

export function maskEllipse(mask: Mask, cx: number, cy: number, rx: number, ry: number): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
      if (x < 0 || y < 0 || x >= mask.width || y >= mask.height) {
        continue;
      }
      const nx = (x - cx) / (rx + 0.5);
      const ny = (y - cy) / (ry + 0.5);
      if (nx * nx + ny * ny <= 1) {
        mask.filled[y * mask.width + x] = 1;
      }
    }
  }
}

export function maskRect(mask: Mask, left: number, top: number, width: number, height: number): void {
  for (let y = top; y < top + height; y += 1) {
    for (let x = left; x < left + width; x += 1) {
      if (x < 0 || y < 0 || x >= mask.width || y >= mask.height) {
        continue;
      }
      mask.filled[y * mask.width + x] = 1;
    }
  }
}

export function maskAt(mask: Mask, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= mask.width || y >= mask.height) {
    return 0;
  }
  return mask.filled[y * mask.width + x] ?? 0;
}

/** Ink outline: dark pixels in the empty ring directly around the silhouette. */
export function paintOutline(raster: Raster, mask: Mask, ink: Rgba, offsetX = 0, offsetY = 0): void {
  for (let y = 0; y < mask.height; y += 1) {
    for (let x = 0; x < mask.width; x += 1) {
      if (maskAt(mask, x, y) === 1) {
        continue;
      }
      const near =
        maskAt(mask, x - 1, y) === 1 ||
        maskAt(mask, x + 1, y) === 1 ||
        maskAt(mask, x, y - 1) === 1 ||
        maskAt(mask, x, y + 1) === 1;
      if (near) {
        raster.pixel(offsetX + x, offsetY + y, ink);
      }
    }
  }
}

export function paintMasked(
  raster: Raster,
  mask: Mask,
  offsetX: number,
  offsetY: number,
  paint: (x: number, y: number) => Rgba | null,
): void {
  for (let y = 0; y < mask.height; y += 1) {
    for (let x = 0; x < mask.width; x += 1) {
      if (maskAt(mask, x, y) === 0) {
        continue;
      }
      const pixel = paint(x, y);
      if (pixel !== null) {
        raster.pixel(offsetX + x, offsetY + y, pixel);
      }
    }
  }
}

/** Soft contact shadow, kept under the prop so it reads as part of the ground. */
export function paintShadow(
  raster: Raster,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  strength = 96,
): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
      const nx = (x - cx) / (rx + 0.5);
      const ny = (y - cy) / (ry + 0.5);
      const distance = nx * nx + ny * ny;
      if (distance > 1) {
        continue;
      }
      const alpha = Math.round(strength * (1 - distance) ** 1.6);
      if (alpha <= 0) {
        continue;
      }
      const offset = (y * raster.width + x) * 4;
      const existing = raster.data[offset + 3] ?? 0;
      if (existing > 8) {
        continue;
      }
      raster.data[offset] = 10;
      raster.data[offset + 1] = 14;
      raster.data[offset + 2] = 16;
      raster.data[offset + 3] = alpha;
    }
  }
}

/** Copies a cell's pixels into an atlas, honouring alpha. */
export function blitCell(
  atlas: Raster,
  cell: Raster,
  left: number,
  top: number,
): void {
  for (let y = 0; y < cell.height; y += 1) {
    for (let x = 0; x < cell.width; x += 1) {
      const from = (y * cell.width + x) * 4;
      const alpha = cell.data[from + 3] ?? 0;
      if (alpha === 0) {
        continue;
      }
      const to = ((top + y) * atlas.width + left + x) * 4;
      atlas.data[to] = cell.data[from] ?? 0;
      atlas.data[to + 1] = cell.data[from + 1] ?? 0;
      atlas.data[to + 2] = cell.data[from + 2] ?? 0;
      atlas.data[to + 3] = alpha;
    }
  }
}
