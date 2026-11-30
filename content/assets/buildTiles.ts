/**
 * Build stage for the isometric terrain tileset.
 *
 * Blender renders a large continuous board per material at 2x; this script
 * crops the central tiles so neighbours join without seams, downsamples to
 * 64x32 and packs the manifest's 4x2 atlas. Deterministic: same source PNGs
 * produce the same atlas bytes.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { decodePng } from './pngDecode';
import { Raster, encodePng } from './raster';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE = join(ROOT, 'content', 'assets', 'source', 'terrain');
const GENERATED = join(ROOT, 'content', 'assets', 'generated');

const TILE_WIDTH = 64;
const TILE_HEIGHT = 32;
const COLUMNS = 4;
const PX_PER_UNIT = 64 / Math.SQRT2; // at 1x
const SCALE = 1; // render at 1:1 tile resolution (1024px board)

type Placed = { image: Uint8Array; width: number; height: number };

function crop(source: Placed, left: number, top: number, width: number, height: number): Placed {
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = ((top + y) * source.width + (left + x)) * 4;
      const to = (y * width + x) * 4;
      out[to] = source.image[from] ?? 0;
      out[to + 1] = source.image[from + 1] ?? 0;
      out[to + 2] = source.image[from + 2] ?? 0;
      out[to + 3] = source.image[from + 3] ?? 255;
    }
  }
  return { image: out, width, height };
}

/**
 * Keeps only the iso diamond inside a 64x32 crop. Filling the corners would
 * make neighbouring tiles overlap with unrelated pixels and show a grid.
 */
function maskDiamond(source: Placed): Placed {
  const copy = { image: new Uint8Array(source.image), width: source.width, height: source.height };
  const cx = (source.width - 1) / 2;
  const cy = (source.height - 1) / 2;
  for (let y = 0; y < source.height; y += 1) {
    for (let x = 0; x < source.width; x += 1) {
      const norm = Math.abs(x - cx) / (source.width / 2) + Math.abs(y - cy) / (source.height / 2);
      if (norm > 1.0) {
        const offset = (y * source.width + x) * 4;
        copy.image[offset + 3] = 0;
      }
    }
  }
  return copy;
}

function downsample2(source: Placed): Placed {
  const width = source.width / 2;
  const height = source.height / 2;
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < 2; sy += 1) {
        for (let sx = 0; sx < 2; sx += 1) {
          const index = ((y * 2 + sy) * source.width + (x * 2 + sx)) * 4;
          const alpha = source.image[index + 3] ?? 255;
          r += (source.image[index] ?? 0) * alpha;
          g += (source.image[index + 1] ?? 0) * alpha;
          b += (source.image[index + 2] ?? 0) * alpha;
          a += alpha;
        }
      }
      const to = (y * width + x) * 4;
      out[to] = a === 0 ? 0 : Math.round(r / a);
      out[to + 1] = a === 0 ? 0 : Math.round(g / a);
      out[to + 2] = a === 0 ? 0 : Math.round(b / a);
      out[to + 3] = Math.round(a / 4);
    }
  }
  return { image: out, width, height };
}

/** Tile (i, j) centre in render pixels; the board is centred in the frame. */
function tileCenter(source: Placed, i: number, j: number): { x: number; y: number } {
  return {
    x: source.width / 2 + (i - j) * PX_PER_UNIT * SCALE,
    y: source.height / 2 + (i + j + 1) * (PX_PER_UNIT / 2) * SCALE,
  };
}

function tileFrom(source: Placed, i: number, j: number): Placed {
  const center = tileCenter(source, i, j);
  const left = Math.round(center.x - (TILE_WIDTH * SCALE) / 2);
  const top = Math.round(center.y - (TILE_HEIGHT * SCALE) / 2);
  const tile = crop(source, left, top, TILE_WIDTH * SCALE, TILE_HEIGHT * SCALE);
  return maskDiamond(SCALE === 1 ? tile : downsample2(tile));
}

function load(kind: string): Placed {
  const file = join(SOURCE, `${kind}.png`);
  if (!existsSync(file)) {
    throw new Error(`missing terrain render: ${file}`);
  }
  const decoded = decodePng(readFileSync(file));
  return { image: decoded.data, width: decoded.width, height: decoded.height };
}

function flowerTile(grass: Placed): Placed {
  // Deterministic speckles over the plain grass tile; the large flower beds
  // arrive as props later, this keeps deco gid 8 readable in both maps.
  const copy = { image: new Uint8Array(grass.image), width: grass.width, height: grass.height };
  const palette: readonly (readonly [number, number, number])[] = [
    [226, 208, 120],
    [214, 156, 90],
    [190, 120, 160],
  ];
  const fallbackColor: readonly [number, number, number] = [226, 208, 120];
  let seed = 0x9e3779b9;
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let index = 0; index < 46; index += 1) {
    const x = 8 + Math.floor(random() * (grass.width - 16));
    const y = 6 + Math.floor(random() * (grass.height - 12));
    const color = palette[Math.floor(random() * palette.length)] ?? fallbackColor;
    const offset = (y * grass.width + x) * 4;
    copy.image[offset] = color[0] ?? 0;
    copy.image[offset + 1] = color[1] ?? 0;
    copy.image[offset + 2] = color[2] ?? 0;
  }
  return copy;
}

function buildTerrain(): void {
  const grassSource = load('grass');
  const grass = tileFrom(grassSource, 0, 0);
  const grassDark = tileFrom(load('grass_dark'), 0, 0);
  const dirt = tileFrom(load('dirt'), 0, 0);
  const stone = tileFrom(load('stone'), 0, 0);
  const water = tileFrom(load('water'), 0, 0);
  const wall = tileFrom(load('wall'), 0, 0);

  const tiles = [grass, grassDark, dirt, stone, water, wall, grass, flowerTile(grass)];
  const rows = Math.ceil(tiles.length / COLUMNS);
  const atlas = new Raster(COLUMNS * TILE_WIDTH, rows * TILE_HEIGHT);
  tiles.forEach((tile, index) => {
    const baseX = (index % COLUMNS) * TILE_WIDTH;
    const baseY = Math.floor(index / COLUMNS) * TILE_HEIGHT;
    for (let y = 0; y < TILE_HEIGHT; y += 1) {
      for (let x = 0; x < TILE_WIDTH; x += 1) {
        const from = (y * TILE_WIDTH + x) * 4;
        const to = ((baseY + y) * atlas.width + (baseX + x)) * 4;
        atlas.data[to] = tile.image[from] ?? 0;
        atlas.data[to + 1] = tile.image[from + 1] ?? 0;
        atlas.data[to + 2] = tile.image[from + 2] ?? 0;
        atlas.data[to + 3] = tile.image[from + 3] ?? 255;
      }
    }
  });

  mkdirSync(GENERATED, { recursive: true });
  const output = join(GENERATED, 'starter_terrain.png');
  writeFileSync(output, encodePng(atlas));
  process.stdout.write(`terrain: ${atlas.width}x${atlas.height} -> ${output}\n`);
}

buildTerrain();
