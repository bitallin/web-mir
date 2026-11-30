/**
 * Deterministic build stage for the layered hero masters (ADR-067).
 *
 * Input:  content/assets/source/<sheet>/<layer>/<direction>_<frame>.png (192x288)
 * Output: content/assets/generated/<sheet>_<layer>.png  (per-layer atlas)
 *         content/assets/generated/<sheet>.png          (composited atlas)
 *
 * The build is what turns a 3D render into 2D game art: it downsamples 3x,
 * applies cel shading (saturation push + luminance banding + specular pop),
 * inks a 1px silhouette and packs the 16x8 atlas. Every step is deterministic.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { decodePng } from './pngDecode';
import { Raster, encodePng } from './raster';

/** Mirrors CHARACTER_DIRECTIONS in packages/contracts (ADR-065). */
const CHARACTER_DIRECTIONS = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const;

/** Back-to-front draw order; the runtime re-uses it for layered actors. */
export const LAYER_ORDER = ['cape', 'body', 'armor', 'helm', 'weapon'] as const;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE = join(ROOT, 'content', 'assets', 'source');
const GENERATED = join(ROOT, 'content', 'assets', 'generated');

type SheetSpec = {
  id: string;
  source: string;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  /** Rendered pixel size; must be an integer multiple of the runtime frame. */
  scale: number;
  ink: [number, number, number];
  /** Cel-shading bands per material; higher keeps soft metal gradients. */
  levels: number;
  saturation: number;
};

const SHEETS: readonly SheetSpec[] = [
  {
    id: 'hero_warrior_v3',
    source: 'hero_warrior_v3',
    frameWidth: 64,
    frameHeight: 96,
    columns: 16,
    scale: 3,
    ink: [14, 11, 12],
    levels: 6,
    saturation: 1.28,
  },
  {
    id: 'hero_warrior_v3_azure',
    source: 'hero_warrior_v3_azure',
    frameWidth: 64,
    frameHeight: 96,
    columns: 16,
    scale: 3,
    ink: [10, 12, 18],
    levels: 6,
    saturation: 1.28,
  },
];

type Image = { width: number; height: number; data: Uint8Array };

function downsample(source: Image, factor: number): Image {
  const width = source.width / factor;
  const height = source.height / factor;
  const out = new Uint8Array(width * height * 4);
  const samples = factor * factor;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < factor; sy += 1) {
        for (let sx = 0; sx < factor; sx += 1) {
          const index = ((y * factor + sy) * source.width + (x * factor + sx)) * 4;
          // Premultiply so transparent pixels do not darken the edges.
          const alpha = source.data[index + 3] ?? 0;
          r += (source.data[index] ?? 0) * alpha;
          g += (source.data[index + 1] ?? 0) * alpha;
          b += (source.data[index + 2] ?? 0) * alpha;
          a += alpha;
        }
      }
      const target = (y * width + x) * 4;
      if (a === 0) {
        continue;
      }
      out[target] = Math.round(r / a);
      out[target + 1] = Math.round(g / a);
      out[target + 2] = Math.round(b / a);
      out[target + 3] = Math.round(a / samples);
    }
  }
  return { width, height, data: out };
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) {
    return [0, 0, l];
  }
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h: number;
  if (max === rn) {
    h = ((gn - bn) / delta + (gn < bn ? 6 : 0)) / 6;
  } else if (max === gn) {
    h = ((bn - rn) / delta + 2) / 6;
  } else {
    h = ((rn - gn) / delta + 4) / 6;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const value = Math.round(l * 255);
    return [value, value, value];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [Math.round(channel(h + 1 / 3) * 255), Math.round(channel(h) * 255), Math.round(channel(h - 1 / 3) * 255)];
}

/**
 * Cel shading: push saturation, snap luminance into flat bands, and let the
 * top band blow out to a near-white specular so metal still reads as metal.
 * This is the step that separates "3D render" from "painted sprite".
 */
function celShade(image: Image, levels: number, saturation: number): void {
  const band = 1 / levels;
  for (let index = 0; index < image.data.length; index += 4) {
    if ((image.data[index + 3] ?? 0) === 0) {
      continue;
    }
    const [h, s, l] = rgbToHsl(image.data[index] ?? 0, image.data[index + 1] ?? 0, image.data[index + 2] ?? 0);
    const boosted = Math.min(1, s * saturation);
    let snapped: number;
    if (l > 0.935) {
      // Specular pop instead of a flat band.
      snapped = 0.985;
    } else if (l < 0.06) {
      snapped = 0.035;
    } else {
      const level = Math.min(levels - 1, Math.floor(l / band));
      snapped = (level + 0.55) * band;
    }
    const [r, g, b] = hslToRgb(h, l > 0.935 ? boosted * 0.62 : boosted, snapped);
    image.data[index] = r;
    image.data[index + 1] = g;
    image.data[index + 2] = b;
  }
}

function outline(image: Image, ink: [number, number, number]): void {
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

function over(base: Image, top: Image): Image {
  const out: Image = { width: base.width, height: base.height, data: new Uint8Array(base.data) };
  for (let index = 0; index < out.data.length; index += 4) {
    const srcAlpha = (top.data[index + 3] ?? 0) / 255;
    if (srcAlpha === 0) {
      continue;
    }
    const dstAlpha = (out.data[index + 3] ?? 0) / 255;
    const outAlpha = srcAlpha + dstAlpha * (1 - srcAlpha);
    for (let channel = 0; channel < 3; channel += 1) {
      const src = top.data[index + channel] ?? 0;
      const dst = out.data[index + channel] ?? 0;
      out.data[index + channel] = Math.round((src * srcAlpha + dst * dstAlpha * (1 - srcAlpha)) / outAlpha);
    }
    out.data[index + 3] = Math.round(outAlpha * 255);
  }
  return out;
}

function loadFrame(spec: SheetSpec, layer: string, direction: string, column: number): Image {
  const file = join(SOURCE, spec.source, layer, `${direction}_${String(column).padStart(2, '0')}.png`);
  const decoded = decodePng(readFileSync(file));
  const expectedWidth = spec.frameWidth * spec.scale;
  const expectedHeight = spec.frameHeight * spec.scale;
  if (decoded.width !== expectedWidth || decoded.height !== expectedHeight) {
    throw new Error(`${file}: expected ${expectedWidth}x${expectedHeight}, got ${decoded.width}x${decoded.height}`);
  }
  const frame = downsample(decoded, spec.scale);
  celShade(frame, spec.levels, spec.saturation);
  outline(frame, spec.ink);
  return frame;
}

function pack(spec: SheetSpec, id: string, frames: Image[][]): void {
  const atlasWidth = spec.columns * spec.frameWidth;
  const atlasHeight = CHARACTER_DIRECTIONS.length * spec.frameHeight;
  const atlas = new Raster(atlasWidth, atlasHeight);
  frames.forEach((row, rowIndex) => {
    row.forEach((frame, column) => {
      const baseX = column * spec.frameWidth;
      const baseY = rowIndex * spec.frameHeight;
      for (let y = 0; y < spec.frameHeight; y += 1) {
        for (let x = 0; x < spec.frameWidth; x += 1) {
          const from = (y * spec.frameWidth + x) * 4;
          if ((frame.data[from + 3] ?? 0) === 0) {
            continue;
          }
          const to = ((baseY + y) * atlasWidth + (baseX + x)) * 4;
          atlas.data[to] = frame.data[from] ?? 0;
          atlas.data[to + 1] = frame.data[from + 1] ?? 0;
          atlas.data[to + 2] = frame.data[from + 2] ?? 0;
          atlas.data[to + 3] = frame.data[from + 3] ?? 0;
        }
      }
    });
  });
  mkdirSync(GENERATED, { recursive: true });
  const output = join(GENERATED, `${id}.png`);
  writeFileSync(output, encodePng(atlas));
  process.stdout.write(`${id}: ${atlasWidth}x${atlasHeight} -> ${output}\n`);
}

function buildSheet(spec: SheetSpec): void {
  const perLayer = new Map<string, Image[][]>();
  for (const layer of LAYER_ORDER) {
    const rows: Image[][] = [];
    for (const direction of CHARACTER_DIRECTIONS) {
      const row: Image[] = [];
      for (let column = 0; column < spec.columns; column += 1) {
        row.push(loadFrame(spec, layer, direction, column));
      }
      rows.push(row);
    }
    perLayer.set(layer, rows);
    pack(spec, `${spec.id}_${layer}`, rows);
  }

  // Also ship a single composed atlas so the current single-sprite runtime
  // keeps working while layered composition lands.
  const composed: Image[][] = CHARACTER_DIRECTIONS.map((_, rowIndex) =>
    Array.from({ length: spec.columns }, (_, column) => {
      let frame: Image = { width: spec.frameWidth, height: spec.frameHeight, data: new Uint8Array(spec.frameWidth * spec.frameHeight * 4) };
      for (const layer of LAYER_ORDER) {
        frame = over(frame, perLayer.get(layer)?.[rowIndex]?.[column] as Image);
      }
      return frame;
    }),
  );
  pack(spec, spec.id, composed);
}

for (const spec of SHEETS) {
  buildSheet(spec);
}
