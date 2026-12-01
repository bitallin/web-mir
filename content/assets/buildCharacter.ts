/**
 * Deterministic build for a layered hero actor (ADR-071/072).
 *
 * One script builds every version: the actor name selects the source folder,
 * atlas ids and manifest version, so a new master is a config line rather than
 * a copied build script.
 *
 * Input:  content/assets/source/<actor>/<layer>/<direction>_<frame>.png
 *         (320x384, 4x the 80x96 runtime frame)
 * Output: content/assets/generated/<actor>_<layer>.png (36x8 atlas, 80x96 frames)
 *         content/assets/generated/<actor>.png (crimson composed fallback)
 *         content/assets/generated/<actor>_build-report.json
 *
 * The build downsamples 4x, cel-shades, inks and packs. It also aligns the
 * feet to the bottom of the frame so `setOrigin(0.5, 1)` never floats.
 *
 * Usage: tsx content/assets/buildCharacter.ts [--actor v4|v5]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { decodePng } from './pngDecode';
import { Raster, encodePng } from './raster';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const ACTOR = argv.includes('--actor') ? (argv[argv.indexOf('--actor') + 1] ?? '') : 'v5';
const VARIANT = argv.includes('--variant') ? (argv[argv.indexOf('--variant') + 1] ?? '') : '';
if (VARIANT !== '' && !/^[a-z0-9-]+$/.test(VARIANT)) {
  throw new Error(`invalid --variant ${VARIANT}`);
}
const NO_MANIFEST = argv.includes('--no-manifest');
const CANDIDATE = VARIANT !== '' || NO_MANIFEST;
const BASE = ACTOR === 'base' || VARIANT !== '';
const MAGE = ACTOR === 'mage' && VARIANT === '';
if (!BASE && !MAGE && !/^v\d+$/.test(ACTOR)) {
  throw new Error(`unknown --actor ${ACTOR}; expected v4, v5, base, mage or --variant <name>`);
}
const PREFIX =
  VARIANT !== ''
    ? `hero_base_${VARIANT}`
    : BASE
      ? 'hero_base_v1'
      : MAGE
        ? 'hero_mage_v4'
        : `hero_warrior_${ACTOR}`;
const MANIFEST_VERSION = MAGE
  ? 'alpha0.15.0'
  : BASE
    ? 'alpha0.14.0'
    : ACTOR === 'v5'
      ? 'alpha0.13.0'
      : 'alpha0.12.0';
const SOURCE = join(ROOT, 'content', 'assets', 'source', PREFIX);
const GENERATED = join(ROOT, 'content', 'assets', 'generated');
const MANIFEST = join(ROOT, 'content', 'assets', 'manifest.json');

function id(suffix: string): string {
  return `${PREFIX}_${suffix}`;
}

const DIRECTIONS = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const;
const FRAME_WIDTH = 80;
const FRAME_HEIGHT = 96;
const COLUMNS = 36;
const SCALE = 4;
const SOURCE_WIDTH = FRAME_WIDTH * SCALE;
const SOURCE_HEIGHT = FRAME_HEIGHT * SCALE;

const ANIMATIONS = {
  idle: { frames: [0, 1, 2, 3], frameMs: 190, loop: true },
  walk: { frames: [4, 5, 6, 7, 8, 9], frameMs: 110, loop: true },
  run: { frames: [10, 11, 12, 13, 14, 15], frameMs: 85, loop: true },
  attack: { frames: [16, 17, 18, 19, 20, 21], frameMs: 90, loop: false },
  skill: { frames: [22, 23, 24, 25, 26, 27], frameMs: 110, loop: false },
  hurt: { frames: [28, 29], frameMs: 140, loop: false },
  death: { frames: [30, 31, 32, 33, 34, 35], frameMs: 140, loop: false },
} as const;

type Rgb = readonly [number, number, number];

type LayerSpec = {
  group: string;
  id: string;
  ink: [number, number, number];
  levels: number;
  saturation: number;
  /** Base body uses a locked Mir palette and binary alpha instead of the
   *  smooth 3D render's gradients. Other layers keep the v5 treatment. */
  palette?: readonly Rgb[];
  hardAlpha?: boolean;
  dither?: number;
  median?: boolean;
};

/**
 * Locked base-body palette: ink, hair, skin, dark navy cloth and leather.
 * Quantising to this after the render is what turns the 3D pass into readable
 * 1.76 pixel clusters; the 4x4 ordered dither only breaks band edges.
 */
const BASE_PALETTE: readonly Rgb[] = [
  // ink and hair
  [22, 16, 18],
  [16, 12, 10],
  [40, 28, 22],
  [62, 44, 32],
  // skin: three Mir-like tones, not a six-step gradient
  [92, 56, 36],
  [136, 86, 54],
  [182, 126, 84],
  // dark navy cloth (classic / lean)
  [34, 42, 60],
  [50, 64, 88],
  [70, 88, 116],
  // dark leather cloth (heavy / retro)
  [64, 44, 30],
  [88, 62, 42],
  [112, 84, 58],
  // neutral grey cloth (lean)
  [46, 44, 40],
  [68, 66, 60],
  [92, 90, 82],
  // belt and mouth
  [78, 46, 30],
  [42, 26, 18],
  [70, 34, 26],
  [210, 170, 130],
];

/**
 * Mage equipment palette: the same locked, hard-alpha treatment as the base
 * body, so a robed mage and a bare body share one pixel idiom. Indigo cloth
 * carries four values; trim, gold, jade, wood and the cold orb are the only
 * hue exceptions, and each is capped at two tones.
 */
const MAGE_PALETTE: readonly Rgb[] = [
  // ink and hair
  [22, 16, 18],
  [18, 22, 34],
  // indigo robe, four values
  [62, 82, 118],
  [86, 112, 154],
  [118, 146, 192],
  [152, 178, 218],
  // silver trim
  [150, 162, 180],
  [196, 206, 220],
  // gold
  [128, 96, 40],
  [184, 146, 64],
  // jade pendant and hat stud
  [40, 110, 80],
  [86, 166, 126],
  // staff wood and leather
  [64, 42, 24],
  [100, 68, 38],
  [46, 30, 22],
  // charm tassel
  [150, 50, 40],
  // cold blue orb
  [60, 140, 220],
  [150, 210, 255],
  [220, 235, 255],
];

// v5 tones down the blanket saturation and uses five bands: v4's 1.28x and six
// bands flattened the steel/gold/crimson separation the render now carries.
// The base body follows v5: skin needs the same banding and soft ink.
const MODERN = ACTOR === 'v5' || BASE || MAGE;
const LEVELS = MODERN ? 5 : 6;
const SATURATION = MODERN ? 1.1 : 1.28;
const INK_WARM: [number, number, number] = MODERN ? [22, 16, 18] : [14, 11, 12];
const INK_COOL: [number, number, number] = MODERN ? [16, 18, 26] : [10, 12, 18];

const MAGE_LAYERS: readonly LayerSpec[] = [
  {
    group: 'armor_robe',
    id: id('armor_robe'),
    ink: INK_COOL,
    levels: LEVELS,
    saturation: SATURATION,
    palette: MAGE_PALETTE,
    hardAlpha: true,
    dither: 0,
    median: true,
  },
  {
    group: 'helm_hat',
    id: id('helm_hat'),
    ink: INK_COOL,
    levels: LEVELS,
    saturation: SATURATION,
    palette: MAGE_PALETTE,
    hardAlpha: true,
    dither: 0,
    median: true,
  },
  {
    group: 'weapon_staff',
    id: id('weapon_staff'),
    ink: INK_COOL,
    levels: LEVELS,
    saturation: SATURATION,
    palette: MAGE_PALETTE,
    hardAlpha: true,
    dither: 0,
    median: true,
  },
];

const LAYERS: readonly LayerSpec[] = MAGE
  ? MAGE_LAYERS
  : BASE
    ? [
        {
          group: 'body',
          id: id('body'),
          ink: INK_WARM,
          levels: LEVELS,
          saturation: SATURATION,
          palette: BASE_PALETTE,
          hardAlpha: true,
          dither: 0,
          median: true,
        },
      ]
    : [
        { group: 'body', id: id('body'), ink: INK_WARM, levels: LEVELS, saturation: SATURATION },
        {
          group: 'cape_crimson',
          id: id('cape_crimson'),
          ink: INK_WARM,
          levels: LEVELS,
          saturation: SATURATION,
        },
        {
          group: 'cape_azure',
          id: id('cape_azure'),
          ink: INK_COOL,
          levels: LEVELS,
          saturation: SATURATION,
        },
        {
          group: 'armor_crimson',
          id: id('armor_crimson'),
          ink: INK_WARM,
          levels: LEVELS,
          saturation: SATURATION,
        },
        {
          group: 'armor_azure',
          id: id('armor_azure'),
          ink: INK_COOL,
          levels: LEVELS,
          saturation: SATURATION,
        },
        {
          group: 'helm_crimson',
          id: id('helm_crimson'),
          ink: INK_WARM,
          levels: LEVELS,
          saturation: SATURATION,
        },
        {
          group: 'helm_azure',
          id: id('helm_azure'),
          ink: INK_COOL,
          levels: LEVELS,
          saturation: SATURATION,
        },
        {
          group: 'weapon_greatsword',
          id: id('wpn_greatsword'),
          ink: INK_WARM,
          levels: LEVELS,
          saturation: SATURATION,
        },
        {
          group: 'weapon_battleaxe',
          id: id('wpn_battleaxe'),
          ink: INK_WARM,
          levels: LEVELS,
          saturation: SATURATION,
        },
        {
          group: 'shield_crimson',
          id: id('shield_crimson'),
          ink: INK_WARM,
          levels: LEVELS,
          saturation: SATURATION,
        },
        {
          group: 'shield_azure',
          id: id('shield_azure'),
          ink: INK_COOL,
          levels: LEVELS,
          saturation: SATURATION,
        },
      ];

const LAYER_ORDER = {
  n: ['weapon', 'shield', 'body', 'armor', 'cape', 'helm'],
  ne: ['shield', 'body', 'armor', 'cape', 'helm', 'weapon'],
  e: ['shield', 'cape', 'body', 'armor', 'helm', 'weapon'],
  se: ['cape', 'body', 'armor', 'shield', 'helm', 'weapon'],
  s: ['cape', 'body', 'armor', 'shield', 'helm', 'weapon'],
  sw: ['weapon', 'cape', 'body', 'armor', 'shield', 'helm'],
  w: ['weapon', 'cape', 'body', 'armor', 'shield', 'helm'],
  nw: ['weapon', 'body', 'armor', 'cape', 'shield', 'helm'],
} as const;

const APPEARANCE = MAGE
  ? {
      layerOrder: LAYER_ORDER,
      sets: {
        // The body slot points at the shared base sheet, never a mage body:
        // class identity comes from the robe, hat and staff only (ADR-074).
        mage_robe: {
          body: 'hero_base_v1_body',
          armor: id('armor_robe'),
          helm: id('helm_hat'),
        },
      },
      weapons: {
        mage_staff: id('weapon_staff'),
      },
    }
  : BASE
    ? {
        layerOrder: LAYER_ORDER,
        sets: {
          base_underwear: { body: id('body') },
        },
        weapons: {},
      }
    : {
        layerOrder: LAYER_ORDER,
        sets: {
          warrior_crimson: {
            body: id('body'),
            cape: id('cape_crimson'),
            armor: id('armor_crimson'),
            helm: id('helm_crimson'),
            shield: id('shield_crimson'),
          },
          warrior_azure: {
            body: id('body'),
            cape: id('cape_azure'),
            armor: id('armor_azure'),
            helm: id('helm_azure'),
            shield: id('shield_azure'),
          },
        },
        weapons: {
          warrior_greatsword: id('wpn_greatsword'),
          warrior_battleaxe: id('wpn_battleaxe'),
        },
      };

type ComposedSpec = { id: string; set: string; weapon: string };

const COMPOSED: readonly ComposedSpec[] = MAGE
  ? [
      {
        id: PREFIX,
        set: 'mage_robe',
        weapon: id('weapon_staff'),
      },
    ]
  : BASE
    ? []
    : [
        {
          id: PREFIX,
          set: 'warrior_crimson',
          weapon: id('wpn_greatsword'),
        },
        {
          id: id('azure'),
          set: 'warrior_azure',
          weapon: id('wpn_battleaxe'),
        },
      ];

type Image = { width: number; height: number; data: Uint8Array };

function shift(image: Image, dy: number): Image {
  if (dy === 0) {
    return image;
  }
  const out: Image = {
    width: image.width,
    height: image.height,
    data: new Uint8Array(image.data.length),
  };
  for (let y = 0; y < image.height; y += 1) {
    const target = y + dy;
    if (target < 0 || target >= image.height) {
      continue;
    }
    out.data.set(
      image.data.subarray(y * image.width * 4, (y + 1) * image.width * 4),
      target * image.width * 4,
    );
  }
  return out;
}

function lowestOpaqueRow(image: Image): number {
  for (let y = image.height - 1; y >= 0; y -= 1) {
    for (let x = 0; x < image.width; x += 1) {
      if ((image.data[(y * image.width + x) * 4 + 3] ?? 0) > 16) {
        return y;
      }
    }
  }
  return -1;
}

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
  return [
    Math.round(channel(h + 1 / 3) * 255),
    Math.round(channel(h) * 255),
    Math.round(channel(h - 1 / 3) * 255),
  ];
}

function celShade(image: Image, levels: number, saturation: number): void {
  const band = 1 / levels;
  for (let index = 0; index < image.data.length; index += 4) {
    if ((image.data[index + 3] ?? 0) === 0) {
      continue;
    }
    const [h, s, l] = rgbToHsl(
      image.data[index] ?? 0,
      image.data[index + 1] ?? 0,
      image.data[index + 2] ?? 0,
    );
    const boosted = Math.min(1, s * saturation);
    let snapped: number;
    // Clipping highlights to white turned v5's steel greaves into chrome
    // pipes at 80x96. Roll the top band down and keep some of the hue instead.
    if (l > 0.9) {
      snapped = 0.92;
    } else if (l < 0.06) {
      snapped = 0.035;
    } else {
      const level = Math.min(levels - 1, Math.floor(l / band));
      snapped = (level + 0.55) * band;
    }
    const [r, g, b] = hslToRgb(h, l > 0.9 ? boosted * 0.78 : boosted, snapped);
    image.data[index] = r;
    image.data[index + 1] = g;
    image.data[index + 2] = b;
  }
}

// Bayer 4x4: a deterministic, tile-stable way to break palette band edges
// into the clustered dither that reads as hand-made pixel art.
const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
] as const;

function hardenAlpha(image: Image): void {
  for (let index = 0; index < image.data.length; index += 4) {
    if ((image.data[index + 3] ?? 0) >= 128) {
      image.data[index + 3] = 255;
      continue;
    }
    image.data[index] = 0;
    image.data[index + 1] = 0;
    image.data[index + 2] = 0;
    image.data[index + 3] = 0;
  }
}

/**
 * 3x3 median on mid/high-value pixels only. Cycles' per-pixel noise made the
 * four skin tones flip around; a median consolidates them into clusters while
 * the luminance guard keeps 1px eyes, ink and the mouth untouched.
 */
function median3(image: Image): void {
  const source = new Uint8Array(image.data);
  const { width, height } = image;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      if ((source[index + 3] ?? 0) === 0) {
        continue;
      }
      const luminance =
        0.299 * (source[index] ?? 0) +
        0.587 * (source[index + 1] ?? 0) +
        0.114 * (source[index + 2] ?? 0);
      if (luminance < 55 || y < 34) {
        // Keep the head/face out of the median: at 80x96 the eyes, nose and
        // mouth are 1-2 px and a 3x3 pass erases them.
        continue;
      }
      const reds: number[] = [];
      const greens: number[] = [];
      const blues: number[] = [];
      for (let oy = -1; oy <= 1; oy += 1) {
        for (let ox = -1; ox <= 1; ox += 1) {
          const nx = x + ox;
          const ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
            continue;
          }
          const neighbour = (ny * width + nx) * 4;
          if ((source[neighbour + 3] ?? 0) === 0) {
            continue;
          }
          reds.push(source[neighbour] ?? 0);
          greens.push(source[neighbour + 1] ?? 0);
          blues.push(source[neighbour + 2] ?? 0);
        }
      }
      if (reds.length < 5) {
        continue;
      }
      reds.sort((a, b) => a - b);
      greens.sort((a, b) => a - b);
      blues.sort((a, b) => a - b);
      const middle = reds.length >> 1;
      image.data[index] = reds[middle] ?? 0;
      image.data[index + 1] = greens[middle] ?? 0;
      image.data[index + 2] = blues[middle] ?? 0;
    }
  }
}

function quantize(image: Image, palette: readonly Rgb[], dither: number): void {
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const index = (y * image.width + x) * 4;
      if ((image.data[index + 3] ?? 0) === 0) {
        continue;
      }
      const offset = dither > 0 ? ((BAYER4[y % 4]?.[x % 4] ?? 0) / 16 - 0.5) * dither : 0;
      const r = Math.max(0, Math.min(255, (image.data[index] ?? 0) + offset));
      const g = Math.max(0, Math.min(255, (image.data[index + 1] ?? 0) + offset));
      const b = Math.max(0, Math.min(255, (image.data[index + 2] ?? 0) + offset));
      let best: Rgb = palette[0] ?? [0, 0, 0];
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const colour of palette) {
        const dr = r - colour[0];
        const dg = g - colour[1];
        const db = b - colour[2];
        const distance = dr * dr + dg * dg + db * db;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = colour;
        }
      }
      image.data[index] = best[0];
      image.data[index + 1] = best[1];
      image.data[index + 2] = best[2];
    }
  }
}

function outline(image: Image, ink: [number, number, number], alpha = 235): void {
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
        data[index + 3] = alpha;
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
      out.data[index + channel] = Math.round(
        (src * srcAlpha + dst * dstAlpha * (1 - srcAlpha)) / outAlpha,
      );
    }
    out.data[index + 3] = Math.round(outAlpha * 255);
  }
  return out;
}

function framePath(group: string, direction: string, column: number): string {
  return join(SOURCE, group, `${direction}_${String(column).padStart(2, '0')}.png`);
}

function loadSource(group: string, direction: string, column: number): Image {
  const file = framePath(group, direction, column);
  const decoded = decodePng(readFileSync(file));
  if (decoded.width !== SOURCE_WIDTH || decoded.height !== SOURCE_HEIGHT) {
    throw new Error(
      `${file}: expected ${String(SOURCE_WIDTH)}x${String(SOURCE_HEIGHT)}, got ${String(decoded.width)}x${String(decoded.height)}`,
    );
  }
  return decoded;
}

function buildFrame(
  spec: LayerSpec,
  direction: string,
  column: number,
  dy: number,
): { image: Image; clipped: boolean } {
  const source = loadSource(spec.group, direction, column);
  const clipped = lowestOpaqueRow(source) + dy > SOURCE_HEIGHT - 1;
  const frame = downsample(shift(source, dy), SCALE);
  if (spec.hardAlpha === true) {
    hardenAlpha(frame);
  }
  celShade(frame, spec.levels, spec.saturation);
  if (spec.median === true) {
    median3(frame);
  }
  if (spec.palette !== undefined) {
    quantize(frame, spec.palette, spec.dither ?? 0);
  }
  outline(frame, spec.ink, spec.hardAlpha === true ? 255 : 235);
  return { image: frame, clipped };
}

/** Feet reference: body and both greaves, never a swinging weapon or cape. */
const ANCHOR_GROUPS: readonly string[] =
  BASE || MAGE ? ['body'] : ['body', 'armor_crimson', 'armor_azure'];

/**
 * Mage layers are rendered separately from the base body but must shift by the
 * exact same per-frame foot offset, or the robe would float against the shared
 * body sheet. The base body source is the anchor for both.
 */
const ANCHOR_SOURCE = MAGE ? join(ROOT, 'content', 'assets', 'source', 'hero_base_v1') : SOURCE;

/**
 * One shift per frame, shared by every layer. Anchoring on idle alone clipped
 * 42% of walk/run frames (a toe dipped up to 13 source px below the idle foot);
 * anchoring each frame on its own lowest keeps contact without desyncing the
 * six layers, and the body's bob still reads relative to the planted foot.
 */
function computeShifts(): Record<string, number[]> {
  const shifts: Record<string, number[]> = {};
  for (const direction of DIRECTIONS) {
    shifts[direction] = [];
    for (let column = 0; column < COLUMNS; column += 1) {
      const lowest = Math.max(
        ...ANCHOR_GROUPS.map((group) =>
          lowestOpaqueRow(
            decodePng(
              readFileSync(
                join(ANCHOR_SOURCE, group, `${direction}_${String(column).padStart(2, '0')}.png`),
              ),
            ),
          ),
        ),
      );
      if (lowest < 0) {
        throw new Error(`body ${direction}_${String(column)} is empty`);
      }
      shifts[direction]?.push(SOURCE_HEIGHT - 1 - lowest);
    }
  }
  return shifts;
}

function atlasPath(id: string): string {
  return join(GENERATED, `${id}.png`);
}

function writeAtlas(
  spec: LayerSpec,
  shifts: Record<string, number[]>,
): { id: string; empty: number; lowest: number; clipped: number } {
  const atlas = new Raster(COLUMNS * FRAME_WIDTH, DIRECTIONS.length * FRAME_HEIGHT);
  let empty = 0;
  let lowest = -1;
  let clipped = 0;
  for (const [row, direction] of DIRECTIONS.entries()) {
    for (let column = 0; column < COLUMNS; column += 1) {
      const dy = shifts[direction]?.[column] ?? 0;
      const built = buildFrame(spec, direction, column, dy);
      const frame = built.image;
      if (built.clipped) {
        clipped += 1;
      }
      let occupied = false;
      for (let y = 0; y < FRAME_HEIGHT; y += 1) {
        for (let x = 0; x < FRAME_WIDTH; x += 1) {
          const from = (y * FRAME_WIDTH + x) * 4;
          if ((frame.data[from + 3] ?? 0) === 0) {
            continue;
          }
          occupied = true;
          const to =
            ((row * FRAME_HEIGHT + y) * COLUMNS * FRAME_WIDTH + column * FRAME_WIDTH + x) * 4;
          atlas.data[to] = frame.data[from] ?? 0;
          atlas.data[to + 1] = frame.data[from + 1] ?? 0;
          atlas.data[to + 2] = frame.data[from + 2] ?? 0;
          atlas.data[to + 3] = frame.data[from + 3] ?? 0;
          if (y > lowest) {
            lowest = y;
          }
        }
      }
      if (!occupied) {
        empty += 1;
      }
    }
  }
  mkdirSync(GENERATED, { recursive: true });
  writeFileSync(atlasPath(spec.id), encodePng(atlas));
  return { id: spec.id, empty, lowest, clipped };
}

function extractFrame(atlas: Image, row: number, column: number): Image {
  const out = new Uint8Array(FRAME_WIDTH * FRAME_HEIGHT * 4);
  for (let y = 0; y < FRAME_HEIGHT; y += 1) {
    const from = ((row * FRAME_HEIGHT + y) * COLUMNS * FRAME_WIDTH + column * FRAME_WIDTH) * 4;
    out.set(atlas.data.subarray(from, from + FRAME_WIDTH * 4), y * FRAME_WIDTH * 4);
  }
  return { width: FRAME_WIDTH, height: FRAME_HEIGHT, data: out };
}

function compose(id: string, set: string, weaponId: string): void {
  const definition = APPEARANCE.sets[set as keyof typeof APPEARANCE.sets] as
    { body: string; cape?: string; armor?: string; shield?: string; helm?: string } | undefined;
  if (definition === undefined) {
    throw new Error(`unknown appearance set ${set}`);
  }
  const sheets: Partial<Record<string, string>> = { body: definition.body, weapon: weaponId };
  for (const slot of ['cape', 'armor', 'shield', 'helm'] as const) {
    const sheetId = definition[slot];
    if (sheetId !== undefined) {
      sheets[slot] = sheetId;
    }
  }
  const atlasImages = new Map<string, Image>();
  for (const [slot, sheetId] of Object.entries(sheets)) {
    if (sheetId === undefined) {
      continue;
    }
    atlasImages.set(slot, decodePng(readFileSync(atlasPath(sheetId))));
  }
  const composed = new Raster(COLUMNS * FRAME_WIDTH, DIRECTIONS.length * FRAME_HEIGHT);
  for (const [row, direction] of DIRECTIONS.entries()) {
    const order = LAYER_ORDER[direction];
    for (let column = 0; column < COLUMNS; column += 1) {
      let frame: Image = {
        width: FRAME_WIDTH,
        height: FRAME_HEIGHT,
        data: new Uint8Array(FRAME_WIDTH * FRAME_HEIGHT * 4),
      };
      for (const slot of order) {
        const atlas = atlasImages.get(slot);
        if (atlas === undefined) {
          continue;
        }
        frame = over(frame, extractFrame(atlas, row, column));
      }
      for (let y = 0; y < FRAME_HEIGHT; y += 1) {
        const from = y * FRAME_WIDTH * 4;
        const to = ((row * FRAME_HEIGHT + y) * COLUMNS * FRAME_WIDTH + column * FRAME_WIDTH) * 4;
        composed.data.set(frame.data.subarray(from, from + FRAME_WIDTH * 4), to);
      }
    }
  }
  writeFileSync(atlasPath(id), encodePng(composed));
}

// The mage and taoist still request the legacy `cast` clip. The shared base
// sheet reuses the skill frames under that name until their own masters land.
const BASE_ANIMATIONS =
  BASE || MAGE
    ? {
        ...ANIMATIONS,
        cast: { frames: [22, 23, 24, 25, 26, 27], frameMs: 110, loop: false },
      }
    : ANIMATIONS;

function characterEntry(id: string): Record<string, unknown> {
  return {
    id,
    image: `${id}.png`,
    frameWidth: FRAME_WIDTH,
    frameHeight: FRAME_HEIGHT,
    directions: DIRECTIONS,
    frames: COLUMNS,
    kind: 'hand-authored',
    animations: BASE_ANIMATIONS,
  };
}

function updateManifest(): void {
  // Candidate variants are selection artifacts: build the atlas and report,
  // never mutate the shipped manifest.
  if (CANDIDATE) {
    return;
  }
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as Record<string, unknown>;
  const characters = manifest.characters as Record<string, Record<string, unknown>>;
  const currentIds = new Set([
    ...LAYERS.map((spec) => spec.id),
    ...COMPOSED.map((composed) => composed.id),
  ]);
  // A renamed sheet must not leave a stale character entry behind; that was
  // how the 33-character weapon id survived the first rebuild.
  for (const key of Object.keys(characters)) {
    if (key.startsWith(PREFIX) && !currentIds.has(key)) {
      delete characters[key];
    }
  }
  for (const spec of LAYERS) {
    characters[spec.id] = characterEntry(spec.id);
  }
  for (const composed of COMPOSED) {
    characters[composed.id] = characterEntry(composed.id);
  }
  manifest.version = MANIFEST_VERSION;
  // Every actor merges its own appearance entries: a later v5 build must not
  // drop the base/mage sets, and the base/mage builds must not drop the warrior
  // armour sets (ADR-074/075). Replacing the whole block silently broke the
  // mage robe whenever the warrior was rebuilt.
  const appearance = (manifest.appearance ?? {}) as {
    layerOrder: unknown;
    sets: Record<string, unknown>;
    weapons: Record<string, unknown>;
  };
  appearance.layerOrder = LAYER_ORDER;
  appearance.sets = { ...appearance.sets, ...APPEARANCE.sets };
  appearance.weapons = { ...appearance.weapons, ...APPEARANCE.weapons };
  manifest.appearance = appearance;
  if (BASE) {
    manifest.classSheets = {
      warrior: id('body'),
      mage: id('body'),
      taoist: id('body'),
    };
  } else if (!MAGE) {
    manifest.classSheets = {
      warrior: PREFIX,
      mage: 'hero_mage_v2',
      taoist: 'hero_taoist_v2',
    };
  }
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
}

function main(): void {
  mkdirSync(GENERATED, { recursive: true });
  const shifts = computeShifts();
  const anchorSummary = Object.fromEntries(
    Object.entries(shifts).map(([direction, values]) => [
      direction,
      { idle: values[0] ?? 0, min: Math.min(...values), max: Math.max(...values) },
    ]),
  );
  const report: Record<string, unknown> = {
    actor: PREFIX,
    frame: [FRAME_WIDTH, FRAME_HEIGHT],
    columns: COLUMNS,
    source: [SOURCE_WIDTH, SOURCE_HEIGHT],
    anchor: anchorSummary,
    layers: [] as unknown[],
    composed: [] as string[],
  };
  const layersReport = report.layers as {
    id: string;
    empty: number;
    lowest: number;
    clipped: number;
  }[];
  for (const spec of LAYERS) {
    const result = writeAtlas(spec, shifts);
    layersReport.push(result);
    process.stdout.write(
      `${spec.id}: ${String(COLUMNS)}x${String(DIRECTIONS.length)} atlas, empty=${String(result.empty)}\n`,
    );
  }
  for (const composed of COMPOSED) {
    compose(composed.id, composed.set, composed.weapon);
    (report.composed as string[]).push(composed.id);
    process.stdout.write(`${composed.id}: composed fallback\n`);
  }
  writeFileSync(
    join(GENERATED, `${PREFIX}_build-report.json`),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  updateManifest();
  const updated = JSON.parse(readFileSync(MANIFEST, 'utf8')) as { version?: unknown };
  process.stdout.write(`manifest ${String(updated.version)}\n`);
}

main();
