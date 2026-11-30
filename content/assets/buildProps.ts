/**
 * Build stage for scene props.
 *
 * Source renders are 384x576 @3x; the runtime frame is 128x192. The build
 * downsamples, adds a soft ground shadow and packs a 2x2 atlas. Shadows are
 * composited here instead of rendered so every prop shares one contact-shadow
 * shape regardless of Cycles settings.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { decodePng } from './pngDecode';
import { Raster, encodePng } from './raster';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE = join(ROOT, 'content', 'assets', 'source', 'props');
const GENERATED = join(ROOT, 'content', 'assets', 'generated');

const FRAME_WIDTH = 128;
const FRAME_HEIGHT = 192;
const COLUMNS = 2;
const PROPS = ['tree_oak', 'bush', 'rock', 'ruin_pillar'] as const;

type Image = { width: number; height: number; data: Uint8Array };

function downsample(source: Image, factor: number): Image {
  const width = source.width / factor;
  const height = source.height / factor;
  const out = new Uint8Array(width * height * 4);
  const count = factor * factor;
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
      const to = (y * width + x) * 4;
      out[to] = a === 0 ? 0 : Math.round(r / a);
      out[to + 1] = a === 0 ? 0 : Math.round(g / a);
      out[to + 2] = a === 0 ? 0 : Math.round(b / a);
      out[to + 3] = Math.round(a / count);
    }
  }
  return { width, height, data: out };
}

/** Soft ellipse behind the sprite; light comes from upper-left. */
function addShadow(image: Image, centerX: number, centerY: number): void {
  const radiusX = image.width * 0.3;
  const radiusY = image.height * 0.065;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const dx = (x - centerX) / radiusX;
      const dy = (y - centerY) / radiusY;
      const distance = dx * dx + dy * dy;
      if (distance > 1) {
        continue;
      }
      const alpha = Math.round(78 * (1 - distance) ** 1.4);
      const index = (y * image.width + x) * 4;
      const existing = image.data[index + 3] ?? 0;
      if (existing > 0) {
        continue;
      }
      image.data[index] = 8;
      image.data[index + 1] = 10;
      image.data[index + 2] = 12;
      image.data[index + 3] = alpha;
    }
  }
}

/**
 * Blender's camera framing is generous; anchor the sprite on its own contact
 * point so the client's bottom-centre origin lands the prop on the tile.
 */
function anchor(image: Image): { x: number; y: number } {
  let left = image.width;
  let right = 0;
  let bottom = 0;
  let top = image.height;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      if ((image.data[(y * image.width + x) * 4 + 3] ?? 0) < 12) {
        continue;
      }
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (bottom === 0) {
    throw new Error('empty prop render');
  }
  let contactX = 0;
  let contactCount = 0;
  for (let y = Math.max(0, bottom - 6); y <= bottom; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      if ((image.data[(y * image.width + x) * 4 + 3] ?? 0) >= 12) {
        contactX += x;
        contactCount += 1;
      }
    }
  }
  const baseX = contactCount === 0 ? Math.round((left + right) / 2) : Math.round(contactX / contactCount);
  const shiftX = Math.round(image.width / 2) - baseX;
  const shiftY = image.height - 4 - bottom;
  const out = new Uint8Array(image.data.length);
  for (let y = 0; y < image.height; y += 1) {
    const fromY = y - shiftY;
    if (fromY < 0 || fromY >= image.height) {
      continue;
    }
    for (let x = 0; x < image.width; x += 1) {
      const fromX = x - shiftX;
      if (fromX < 0 || fromX >= image.width) {
        continue;
      }
      const from = (fromY * image.width + fromX) * 4;
      const to = (y * image.width + x) * 4;
      out[to] = image.data[from] ?? 0;
      out[to + 1] = image.data[from + 1] ?? 0;
      out[to + 2] = image.data[from + 2] ?? 0;
      out[to + 3] = image.data[from + 3] ?? 0;
    }
  }
  image.data.set(out);
  return { x: image.width / 2, y: image.height - 4 };
}

function build(): void {
  const rows = Math.ceil(PROPS.length / COLUMNS);
  const atlas = new Raster(COLUMNS * FRAME_WIDTH, rows * FRAME_HEIGHT);

  PROPS.forEach((name, index) => {
    const decoded = decodePng(readFileSync(join(SOURCE, `${name}.png`)));
    const frame = downsample(
      { width: decoded.width, height: decoded.height, data: decoded.data },
      3,
    );
    if (frame.width !== FRAME_WIDTH || frame.height !== FRAME_HEIGHT) {
      throw new Error(`${name}: expected ${FRAME_WIDTH}x${FRAME_HEIGHT}, got ${frame.width}x${frame.height}`);
    }
    const contact = anchor(frame);
    addShadow(frame, contact.x + 3, contact.y - 2);
    const baseX = (index % COLUMNS) * FRAME_WIDTH;
    const baseY = Math.floor(index / COLUMNS) * FRAME_HEIGHT;
    for (let y = 0; y < FRAME_HEIGHT; y += 1) {
      for (let x = 0; x < FRAME_WIDTH; x += 1) {
        const from = (y * FRAME_WIDTH + x) * 4;
        const alpha = frame.data[from + 3] ?? 0;
        if (alpha === 0) {
          continue;
        }
        const to = ((baseY + y) * atlas.width + (baseX + x)) * 4;
        atlas.data[to] = frame.data[from] ?? 0;
        atlas.data[to + 1] = frame.data[from + 1] ?? 0;
        atlas.data[to + 2] = frame.data[from + 2] ?? 0;
        atlas.data[to + 3] = alpha;
      }
    }
  });

  mkdirSync(GENERATED, { recursive: true });
  const output = join(GENERATED, 'props.png');
  writeFileSync(output, encodePng(atlas));
  process.stdout.write(`props: ${atlas.width}x${atlas.height} -> ${output}\n`);
}

build();
