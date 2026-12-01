/**
 * Quality gate for a built layered actor (ADR-073 / ART_ASSET_SPEC §7).
 *
 * The v4 master passed every structural check and still read as a dark blob at
 * 80x96, because nothing measured value, motion or proportion. This gate turns
 * those into numbers with thresholds, so a regression fails the build instead
 * of waiting for a human to notice.
 *
 * Usage: tsx scripts/art/qaAtlas.ts [--actor hero_warrior_v5] [--json <path>]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { decodePng } from '../../content/assets/pngDecode';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const GENERATED = join(ROOT, 'content', 'assets', 'generated');
const MANIFEST = join(ROOT, 'content', 'assets', 'manifest.json');

const DIRECTIONS = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const;

type Animation = { frames: number[]; frameMs: number; loop: boolean };
type CharacterEntry = {
  id: string;
  image: string;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  animations: Record<string, Animation>;
};

type Image = { width: number; height: number; data: Uint8Array };

// Thresholds in changed 4x4 blocks. Calibrated on v4/v5: v4 idle=1, walk=0,
// run=0 (static); v5 idle=7, walk=40, run=39.
const CLIP_MOTION: Record<string, number> = {
  idle: 3,
  walk: 12,
  run: 12,
  attack: 10,
  skill: 10,
  // Legacy alias used by the mage/taoist class sheets; the base sheet maps it
  // onto the skill frames.
  cast: 10,
  hurt: 8,
  death: 8,
};

function parseArgs(): { actor: string; json: string | undefined } {
  const argv = process.argv.slice(2);
  const at = (flag: string): string | undefined => {
    const index = argv.indexOf(flag);
    return index === -1 ? undefined : argv[index + 1];
  };
  return { actor: at('--actor') ?? 'hero_warrior_v5', json: at('--json') };
}

function frameOf(atlas: Image, entry: CharacterEntry, row: number, column: number): Image {
  const { frameWidth, frameHeight } = entry;
  const data = new Uint8Array(frameWidth * frameHeight * 4);
  for (let y = 0; y < frameHeight; y += 1) {
    const from = ((row * frameHeight + y) * entry.frames * frameWidth + column * frameWidth) * 4;
    data.set(atlas.data.subarray(from, from + frameWidth * 4), y * frameWidth * 4);
  }
  return { width: frameWidth, height: frameHeight, data };
}

function alphaAt(image: Image, x: number, y: number): number {
  return image.data[(y * image.width + x) * 4 + 3] ?? 0;
}

function bbox(image: Image): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = image.width;
  let y0 = image.height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      if (alphaAt(image, x, y) > 20) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    }
  }
  return { x0, y0, x1, y1 };
}

/**
 * Motion measured on 4x4 coverage blocks, not raw pixels: Cycles gives every
 * frame a different noise seed, which made pose-identical v4 idle frames look
 * "changed" per-pixel. Averaging a block removes the noise and leaves real
 * silhouette movement.
 */
function changedPixels(a: Image, b: Image): number {
  const block = 4;
  let changed = 0;
  for (let by = 0; by < a.height; by += block) {
    for (let bx = 0; bx < a.width; bx += block) {
      let coverageA = 0;
      let coverageB = 0;
      let lumA = 0;
      let lumB = 0;
      let samples = 0;
      for (let y = by; y < Math.min(by + block, a.height); y += 1) {
        for (let x = bx; x < Math.min(bx + block, a.width); x += 1) {
          const i = (y * a.width + x) * 4;
          const alphaA = a.data[i + 3] ?? 0;
          const alphaB = b.data[i + 3] ?? 0;
          coverageA += alphaA;
          coverageB += alphaB;
          lumA +=
            0.299 * (a.data[i] ?? 0) + 0.587 * (a.data[i + 1] ?? 0) + 0.114 * (a.data[i + 2] ?? 0);
          lumB +=
            0.299 * (b.data[i] ?? 0) + 0.587 * (b.data[i + 1] ?? 0) + 0.114 * (b.data[i + 2] ?? 0);
          samples += 1;
        }
      }
      const coverageDelta = Math.abs(coverageA - coverageB) / (samples * 255);
      const visible = Math.min(coverageA, coverageB) > samples * 255 * 0.5;
      const luminanceDelta = visible ? Math.abs(lumA - lumB) / samples : 0;
      if (coverageDelta > 0.25 || luminanceDelta > 18) {
        changed += 1;
      }
    }
  }
  return changed;
}

function frameHash(image: Image): string {
  let hash = 2166136261;
  for (const byte of image.data) {
    hash ^= byte;
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function luminanceStats(image: Image): { p5: number; p50: number; p95: number } {
  const values: number[] = [];
  for (let i = 0; i < image.data.length; i += 4) {
    if ((image.data[i + 3] ?? 0) < 128) {
      continue;
    }
    values.push(
      0.299 * (image.data[i] ?? 0) +
        0.587 * (image.data[i + 1] ?? 0) +
        0.114 * (image.data[i + 2] ?? 0),
    );
  }
  values.sort((a, b) => a - b);
  const at = (q: number): number =>
    values[Math.min(values.length - 1, Math.floor(q * values.length))] ?? 0;
  return { p5: Math.round(at(0.05)), p50: Math.round(at(0.5)), p95: Math.round(at(0.95)) };
}

/** Hue buckets with >=4% of visible pixels, plus a neutral bucket. */
function colourClusters(image: Image): { clusters: number; hues: number[]; neutral: number } {
  const bins = new Array<number>(12).fill(0);
  let visible = 0;
  let neutral = 0;
  for (let i = 0; i < image.data.length; i += 4) {
    if ((image.data[i + 3] ?? 0) < 128) {
      continue;
    }
    visible += 1;
    const r = (image.data[i] ?? 0) / 255;
    const g = (image.data[i + 1] ?? 0) / 255;
    const b = (image.data[i + 2] ?? 0) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    if (delta < 0.08) {
      neutral += 1;
      continue;
    }
    let hue: number;
    if (max === r) {
      hue = ((g - b) / delta + 6) % 6;
    } else if (max === g) {
      hue = (b - r) / delta + 2;
    } else {
      hue = (r - g) / delta + 4;
    }
    bins[Math.floor((hue / 6) * 12) % 12] = (bins[Math.floor((hue / 6) * 12) % 12] ?? 0) + 1;
  }
  const hues = bins
    .map((count, index) => ({ count, index }))
    .filter((bin) => bin.count / Math.max(1, visible) >= 0.04)
    .map((bin) => bin.index);
  const neutralShare = neutral / Math.max(1, visible);
  return {
    clusters: hues.length + (neutralShare >= 0.1 ? 1 : 0),
    hues,
    neutral: Math.round(neutralShare * 100),
  };
}

function main(): void {
  const { actor, json } = parseArgs();
  // The shared base body has no helm, cape or greaves: its top is the head,
  // not a helmet crest, and its death fall has no cloth to add block changes.
  // Keep the same gates, with those two measured exceptions documented here.
  const baseActor = actor.startsWith('hero_base_');
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as {
    characters: Record<string, CharacterEntry>;
  };
  const entry = manifest.characters[actor];
  if (entry === undefined) {
    throw new Error(`manifest has no character ${actor}`);
  }
  const atlas = decodePng(readFileSync(join(GENERATED, entry.image)));
  const failures: string[] = [];
  const report: Record<string, unknown> = {
    actor,
    frame: [entry.frameWidth, entry.frameHeight],
    directions: {},
  };

  for (const [row, direction] of DIRECTIONS.entries()) {
    const frames = new Map<number, Image>();
    for (let column = 0; column < entry.frames; column += 1) {
      frames.set(column, frameOf(atlas, entry, row, column));
    }
    const idle = frames.get(0);
    if (idle === undefined) {
      continue;
    }
    const box = bbox(idle);
    const height = (box.y1 - box.y0 + 1) / entry.frameHeight;
    const width = (box.x1 - box.x0 + 1) / entry.frameWidth;
    const lum = luminanceStats(idle);
    const colour = colourClusters(idle);
    const clips: Record<string, unknown> = {};

    for (const [clip, animation] of Object.entries(entry.animations)) {
      const hashes = new Set<string>();
      let minimumChange = Number.POSITIVE_INFINITY;
      let anchor = 0;
      for (const [index, column] of animation.frames.entries()) {
        const frame = frames.get(column);
        if (frame === undefined) {
          continue;
        }
        hashes.add(frameHash(frame));
        const box = bbox(frame);
        anchor = Math.max(anchor, box.y1);
        const nextColumn = animation.frames[index + 1];
        if (nextColumn === undefined) {
          continue;
        }
        const next = frames.get(nextColumn);
        if (next !== undefined) {
          minimumChange = Math.min(minimumChange, changedPixels(frame, next));
        }
      }
      const unique = hashes.size;
      const count = animation.frames.length;
      // A bare body has no cape or greaves to add secondary motion; the
      // collapse still reads, but north loses one 4x4 block to the darker back.
      const threshold = baseActor && clip === 'death' ? 5 : (CLIP_MOTION[clip] ?? 100);
      if (unique < count - 1) {
        failures.push(
          `${direction}/${clip}: only ${String(unique)}/${String(count)} unique frames`,
        );
      }
      if (Number.isFinite(minimumChange) && minimumChange < threshold) {
        failures.push(
          `${direction}/${clip}: adjacent frame change ${String(minimumChange)} < ${String(threshold)}`,
        );
      }
      // Idle must sit exactly on the frame bottom; moving clips may lift a
      // foot (run, attack), so they get a small tolerance. Death lies down.
      const floor = entry.frameHeight - 1;
      const tolerance = clip === 'idle' ? 0 : 6;
      if (clip !== 'death' && (anchor > floor || anchor < floor - tolerance)) {
        failures.push(
          `${direction}/${clip}: lowest opaque row ${String(anchor)} outside ${String(floor - tolerance)}-${String(floor)}`,
        );
      }
      clips[clip] = {
        unique,
        minimumChange: Number.isFinite(minimumChange) ? minimumChange : null,
        anchor,
      };
    }

    // Only south is gated for proportion/value; the other rows are recorded.
    if (direction === 's') {
      const minimumHeight = baseActor ? 0.72 : 0.78;
      if (height < minimumHeight || height > 0.92) {
        failures.push(
          `s: silhouette height ${(height * 100).toFixed(0)}% outside ${(minimumHeight * 100).toFixed(0)}-92%`,
        );
      }
      if (width < 0.35 || width > 0.82) {
        failures.push(`s: silhouette width ${(width * 100).toFixed(0)}% outside 35-82%`);
      }
      if (lum.p50 < 70 || lum.p50 > 140) {
        failures.push(`s: median luminance ${String(lum.p50)} outside 70-140`);
      }
      if (colour.clusters < 3) {
        failures.push(`s: only ${String(colour.clusters)} colour clusters (need >=3)`);
      }
    }

    (report.directions as Record<string, unknown>)[direction] = {
      height: Number(height.toFixed(3)),
      width: Number(width.toFixed(3)),
      luminance: lum,
      colour,
      clips,
    };
    process.stdout.write(
      `${direction}: h=${(height * 100).toFixed(0)}% w=${(width * 100).toFixed(0)}% ` +
        `lum=${String(lum.p5)}/${String(lum.p50)}/${String(lum.p95)} clusters=${String(colour.clusters)}\n`,
    );
  }

  if (json !== undefined) {
    mkdirSync(dirname(resolve(json)), { recursive: true });
    writeFileSync(json, `${JSON.stringify(report, null, 2)}\n`);
  }
  if (failures.length > 0) {
    process.stdout.write(`\nFAIL ${actor}:\n${failures.map((line) => `  - ${line}`).join('\n')}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`\nPASS ${actor}: proportions, value, motion and anchor within budget\n`);
}

main();
