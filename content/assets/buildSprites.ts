/**
 * Deterministic build stage for Blender-rendered sprite atlases.
 *
 * Input:  content/assets/source/<sheet>/<direction>_<frame>.png  (128x192)
 * Output: content/assets/generated/<sheet>.png                    (16x8 cells)
 *
 * The build downsamples 2x, adds a 1px ink outline and packs rows in the
 * contract direction order. It never calls Blender: generation and build stay
 * separate stages (wl-game-asset-pipeline).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { decodePng } from './pngDecode';
import { Raster, encodePng } from './raster';

/** Mirrors CHARACTER_DIRECTIONS in packages/contracts (ADR-065). */
const CHARACTER_DIRECTIONS = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE = join(ROOT, 'content', 'assets', 'source');
const GENERATED = join(ROOT, 'content', 'assets', 'generated');

type SheetSpec = {
  id: string;
  source: string;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  /** Dark ink used for the outline outside the silhouette. */
  ink: [number, number, number];
};

const SHEETS: readonly SheetSpec[] = [
  { id: 'hero_warrior_v2', source: 'hero_warrior_v2', frameWidth: 64, frameHeight: 96, columns: 16, ink: [12, 15, 19] },
  { id: 'hero_mage_v2', source: 'hero_mage_v2', frameWidth: 64, frameHeight: 96, columns: 16, ink: [10, 12, 18] },
  { id: 'hero_taoist_v2', source: 'hero_taoist_v2', frameWidth: 64, frameHeight: 96, columns: 16, ink: [10, 16, 12] },
  { id: 'monster_forest_wolf_v2', source: 'monster_forest_wolf_v2', frameWidth: 96, frameHeight: 80, columns: 12, ink: [9, 9, 11] },
  { id: 'monster_wild_slime', source: 'monster_wild_slime', frameWidth: 64, frameHeight: 64, columns: 10, ink: [10, 22, 8] },
];

function downsample(source: Uint8Array, width: number, height: number, factor: number) {
  const outWidth = width / factor;
  const outHeight = height / factor;
  const out = new Uint8Array(outWidth * outHeight * 4);
  const samples = factor * factor;
  for (let y = 0; y < outHeight; y += 1) {
    for (let x = 0; x < outWidth; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < factor; sy += 1) {
        for (let sx = 0; sx < factor; sx += 1) {
          const index = ((y * factor + sy) * width + (x * factor + sx)) * 4;
          // Premultiply so transparent pixels do not darken the edges.
          const alpha = source[index + 3] ?? 0;
          r += (source[index] ?? 0) * alpha;
          g += (source[index + 1] ?? 0) * alpha;
          b += (source[index + 2] ?? 0) * alpha;
          a += alpha;
        }
      }
      const target = (y * outWidth + x) * 4;
      if (a === 0) {
        out[target] = 0;
        out[target + 1] = 0;
        out[target + 2] = 0;
        out[target + 3] = 0;
      } else {
        out[target] = Math.round(r / a);
        out[target + 1] = Math.round(g / a);
        out[target + 2] = Math.round(b / a);
        out[target + 3] = Math.round(a / samples);
      }
    }
  }
  return { width: outWidth, height: outHeight, data: out };
}

function outline(
  image: { width: number; height: number; data: Uint8Array },
  ink: [number, number, number],
): void {
  const { width, height, data } = image;
  const copy = new Uint8Array(data);
  const solid = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= width || y >= height) {
      return false;
    }
    return (copy[(y * width + x) * 4 + 3] ?? 0) > 120;
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      if ((data[index + 3] ?? 0) > 16) {
        continue;
      }
      let near = false;
      for (let oy = -1; oy <= 1 && !near; oy += 1) {
        for (let ox = -1; ox <= 1 && !near; ox += 1) {
          near = solid(x + ox, y + oy);
        }
      }
      if (near) {
        data[index] = ink[0];
        data[index + 1] = ink[1];
        data[index + 2] = ink[2];
        data[index + 3] = 235;
      }
    }
  }
}

function buildSheet(spec: SheetSpec): void {
  const atlasWidth = spec.columns * spec.frameWidth;
  const atlasHeight = CHARACTER_DIRECTIONS.length * spec.frameHeight;
  const atlas = new Raster(atlasWidth, atlasHeight);

  for (const [row, direction] of CHARACTER_DIRECTIONS.entries()) {
    for (let column = 0; column < spec.columns; column += 1) {
      const file = join(SOURCE, spec.source, `${direction}_${String(column).padStart(2, '0')}.png`);
      const decoded = decodePng(readFileSync(file));
      if (decoded.width !== spec.frameWidth * 2 || decoded.height !== spec.frameHeight * 2) {
        throw new Error(
          `${file}: expected ${spec.frameWidth * 2}x${spec.frameHeight * 2}, got ${decoded.width}x${decoded.height}`,
        );
      }
      const frame = downsample(decoded.data, decoded.width, decoded.height, 2);
      outline(frame, spec.ink);
      const baseX = column * spec.frameWidth;
      const baseY = row * spec.frameHeight;
      for (let y = 0; y < spec.frameHeight; y += 1) {
        for (let x = 0; x < spec.frameWidth; x += 1) {
          const from = (y * spec.frameWidth + x) * 4;
          const to = ((baseY + y) * atlasWidth + (baseX + x)) * 4;
          if ((frame.data[from + 3] ?? 0) === 0) {
            continue;
          }
          atlas.data[to] = frame.data[from] ?? 0;
          atlas.data[to + 1] = frame.data[from + 1] ?? 0;
          atlas.data[to + 2] = frame.data[from + 2] ?? 0;
          atlas.data[to + 3] = frame.data[from + 3] ?? 0;
        }
      }
    }
  }

  mkdirSync(GENERATED, { recursive: true });
  const output = join(GENERATED, `${spec.id}.png`);
  writeFileSync(output, encodePng(atlas));
  process.stdout.write(`${spec.id}: ${atlasWidth}x${atlasHeight} -> ${output}\n`);
}

for (const spec of SHEETS) {
  buildSheet(spec);
}
