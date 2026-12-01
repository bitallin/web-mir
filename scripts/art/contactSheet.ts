/**
 * Contact sheet for a built layered actor: every clip, one row each, on a
 * grass swatch so value contrast is judged against the real world, not a black
 * checkerboard. Writes a PNG for the phase report.
 *
 * Usage: tsx scripts/art/contactSheet.ts [--actor hero_warrior_v5] [--scale 2]
 *        [--direction s] [--out docs/phase-reports/alpha-06/warrior-v5/contact-sheet.png]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { decodePng } from '../../content/assets/pngDecode';
import { Raster, encodePng } from '../../content/assets/raster';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const GENERATED = join(ROOT, 'content', 'assets', 'generated');
const MANIFEST = join(ROOT, 'content', 'assets', 'manifest.json');
const DIRECTIONS = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const;

type Animation = { frames: number[] };
type Entry = {
  id: string;
  image: string;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  animations: Record<string, Animation>;
};

function arg(flag: string, fallback: string): string {
  const argv = process.argv.slice(2);
  const index = argv.indexOf(flag);
  return index === -1 ? fallback : (argv[index + 1] ?? fallback);
}

function main(): void {
  const actor = arg('--actor', 'hero_warrior_v5');
  const scale = Number(arg('--scale', '2'));
  const direction = arg('--direction', 's');
  const row = DIRECTIONS.indexOf(direction as (typeof DIRECTIONS)[number]);
  if (row < 0) {
    throw new Error(`unknown direction ${direction}`);
  }
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as {
    characters: Record<string, Entry>;
  };
  const entry = manifest.characters[actor];
  if (entry === undefined) {
    throw new Error(`manifest has no character ${actor}`);
  }
  const atlas = decodePng(readFileSync(join(GENERATED, entry.image)));
  const clips = Object.entries(entry.animations);
  const maximum = Math.max(...clips.map(([, animation]) => animation.frames.length));
  const cell = entry.frameWidth * scale + 6;
  const lineHeight = entry.frameHeight * scale + 12;
  const canvas = new Raster(maximum * cell + 12, clips.length * lineHeight + 12);

  // Grass mid-tone from the town map; a sprite must hold up against it.
  const grass: [number, number, number] = [60, 90, 52];
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const jitter = ((x * 7 + y * 13) % 11) - 5;
      canvas.pixel(x, y, [grass[0] + jitter, grass[1] + jitter, grass[2] + jitter, 255]);
    }
  }

  for (const [clipIndex, [, animation]] of clips.entries()) {
    for (const [index, column] of animation.frames.entries()) {
      const baseX = 6 + index * cell;
      const baseY = 6 + clipIndex * lineHeight;
      for (let y = 0; y < entry.frameHeight * scale; y += 1) {
        for (let x = 0; x < entry.frameWidth * scale; x += 1) {
          const sx = Math.floor(x / scale);
          const sy = Math.floor(y / scale);
          const from =
            ((row * entry.frameHeight + sy) * entry.frames * entry.frameWidth +
              column * entry.frameWidth +
              sx) *
            4;
          const alpha = (atlas.data[from + 3] ?? 0) / 255;
          if (alpha === 0) {
            continue;
          }
          const to = ((baseY + y) * canvas.width + baseX + x) * 4;
          for (let channel = 0; channel < 3; channel += 1) {
            canvas.data[to + channel] = Math.round(
              (atlas.data[from + channel] ?? 0) * alpha +
                (canvas.data[to + channel] ?? 0) * (1 - alpha),
            );
          }
          canvas.data[to + 3] = 255;
        }
      }
    }
  }

  const out = resolve(
    ROOT,
    arg(
      '--out',
      `docs/phase-reports/alpha-06/warrior-v5/contact-sheet-${direction}-${String(scale)}x.png`,
    ),
  );
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, encodePng(canvas));
  process.stdout.write(`${out} (${String(clips.length)} clips, ${String(scale)}x)\n`);
}

main();
