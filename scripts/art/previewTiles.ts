/**
 * Dev preview for the painted terrain atlas: renders a small scene so the
 * art can be judged at game scale before it reaches the game.
 */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { Raster } from '../../content/assets/raster';
import { encodePng } from '../../content/assets/raster';
import {
  TERRAIN_COLUMNS,
  TERRAIN_TILE_HEIGHT,
  TERRAIN_TILES,
  TERRAIN_TILE_WIDTH,
  paintTerrainAtlas,
} from '../../content/assets/paintTerrain';

const ROOT = resolve(import.meta.dirname, '..', '..');
const OUT = join(ROOT, 'docs', 'phase-reports', 'alpha-05', 'world-rework');

const atlas = paintTerrainAtlas();

function blit(target: Raster, source: Raster, sourceColumn: number, sourceRow: number, x: number, y: number): void {
  for (let py = 0; py < TERRAIN_TILE_HEIGHT; py += 1) {
    for (let px = 0; px < TERRAIN_TILE_WIDTH; px += 1) {
      const from = ((sourceRow * TERRAIN_TILE_HEIGHT + py) * source.width + sourceColumn * TERRAIN_TILE_WIDTH + px) * 4;
      const alpha = source.data[from + 3] ?? 0;
      if (alpha === 0) {
        continue;
      }
      const to = ((y + py) * target.width + x + px) * 4;
      const existing = target.data[to + 3] ?? 0;
      const k = alpha / 255;
      const outAlpha = alpha + existing * (1 - k);
      target.data[to] = Math.round((source.data[from] ?? 0) * k + (target.data[to] ?? 0) * (1 - k));
      target.data[to + 1] = Math.round((source.data[from + 1] ?? 0) * k + (target.data[to + 1] ?? 0) * (1 - k));
      target.data[to + 2] = Math.round((source.data[from + 2] ?? 0) * k + (target.data[to + 2] ?? 0) * (1 - k));
      target.data[to + 3] = Math.round(outAlpha);
    }
  }
}

const WIDTH = 24;
const HEIGHT = 16;
const scene = new Raster((WIDTH + HEIGHT) * (TERRAIN_TILE_WIDTH / 2), (WIDTH + HEIGHT) * (TERRAIN_TILE_HEIGHT / 2) + 64);
scene.rect(0, 0, scene.width, scene.height, [10, 12, 14, 255]);

// A hand-picked layout: meadow, a winding dirt path, a stone plaza and a pond.
const byName = new Map(TERRAIN_TILES.map((tile) => [tile.name, tile]));
const hash = (x: number, y: number): number => {
  let v = Math.imul(x + 13, 0x85ebca6b) ^ Math.imul(y + 7, 0xc2b2ae35);
  v ^= v >>> 13;
  return (v >>> 0) / 4294967296;
};

function tileAt(x: number, y: number): string {
  const cx = WIDTH / 2;
  const cy = HEIGHT / 2;
  const pond = ((x - 17.5) / 4.2) ** 2 + ((y - 4.5) / 2.6) ** 2;
  if (pond < 1) {
    return pond < 0.35 ? 'water_deep' : 'water';
  }
  const road = Math.abs(y - (8 + Math.sin(x * 0.45) * 1.6));
  if (road < 1.3 && x > 1 && x < WIDTH - 1) {
    return ((x + y) % 3 === 0) ? 'dirt_2' : 'dirt';
  }
  if (x > 15 && x < 21 && y > 9 && y < 14) {
    return (x + y) % 2 === 0 ? 'stone' : 'stone_2';
  }
  void cx;
  void cy;
  return ['grass', 'grass_2', 'grass_3', 'grass_4'][Math.floor(hash(x, y) * 4)] ?? 'grass';
}

const originX = HEIGHT * (TERRAIN_TILE_WIDTH / 2);
const center = { x: originX, y: 32 };

for (let y = 0; y < HEIGHT; y += 1) {
  for (let x = 0; x < WIDTH; x += 1) {
    const name = tileAt(x, y);
    const tile = byName.get(name);
    if (tile === undefined) {
      continue;
    }
    const sx = (x - y) * (TERRAIN_TILE_WIDTH / 2) + center.x - TERRAIN_TILE_WIDTH / 2;
    const sy = (x + y) * (TERRAIN_TILE_HEIGHT / 2) + center.y;
    blit(scene, atlas, (tile.gid - 1) % TERRAIN_COLUMNS, Math.floor((tile.gid - 1) / TERRAIN_COLUMNS), sx, sy);
  }
}

// Decals: dirt edges along the path, tufts and flowers on the meadow.
const decals = [
  'edge_dirt_ne', 'edge_dirt_nw', 'edge_dirt_se', 'edge_dirt_sw',
  'edge_grass_ne', 'edge_grass_nw', 'edge_grass_se', 'edge_grass_sw',
];
for (let y = 0; y < HEIGHT; y += 1) {
  for (let x = 0; x < WIDTH; x += 1) {
    const name = tileAt(x, y);
    const sx = (x - y) * (TERRAIN_TILE_WIDTH / 2) + center.x - TERRAIN_TILE_WIDTH / 2;
    const sy = (x + y) * (TERRAIN_TILE_HEIGHT / 2) + center.y;
    // Grid neighbour -> the edge of this diamond that faces it.
    const sides: Array<[number, number, string]> = [
      [1, 0, 'se'], [-1, 0, 'nw'], [0, 1, 'sw'], [0, -1, 'ne'],
    ];
    const blitDecal = (decoName: string): void => {
      const tile = byName.get(decoName);
      if (tile !== undefined) {
        blit(scene, atlas, (tile.gid - 1) % TERRAIN_COLUMNS, Math.floor((tile.gid - 1) / TERRAIN_COLUMNS), sx, sy);
      }
    };
    if (name.startsWith('grass')) {
      for (const [dx, dy, dir] of sides) {
        if (tileAt(x + dx, y + dy).startsWith('dirt')) {
          blitDecal(`edge_dirt_${dir}`);
        }
      }
    }
    if (name.startsWith('dirt')) {
      for (const [dx, dy, dir] of sides) {
        if (tileAt(x + dx, y + dy).startsWith('grass')) {
          blitDecal(`edge_grass_${dir}`);
        }
      }
    }
    if (name.startsWith('grass')) {
      const roll = hash(x * 3, y * 5);
      const deco = roll < 0.06 ? 'tufts' : roll < 0.09 ? 'flowers_white' : roll < 0.12 ? 'pebbles' : null;
      if (deco !== null) {
        const tile = byName.get(deco);
        if (tile !== undefined) {
          blit(scene, atlas, (tile.gid - 1) % TERRAIN_COLUMNS, Math.floor((tile.gid - 1) / TERRAIN_COLUMNS), sx, sy);
        }
      }
    }
    if (name.startsWith('water')) {
      for (const [dx, dy, dir] of sides) {
        if (!tileAt(x + dx, y + dy).startsWith('water')) {
          blitDecal(`shore_${dir}`);
        }
      }
    }
    void decals;
  }
}

// Nearest-neighbour 2x so individual pixels are visible in review.
const zoom = new Raster(scene.width * 2, scene.height * 2);
for (let y = 0; y < zoom.height; y += 1) {
  for (let x = 0; x < zoom.width; x += 1) {
    const from = ((y >> 1) * scene.width + (x >> 1)) * 4;
    const to = (y * zoom.width + x) * 4;
    zoom.data[to] = scene.data[from] ?? 0;
    zoom.data[to + 1] = scene.data[from + 1] ?? 0;
    zoom.data[to + 2] = scene.data[from + 2] ?? 0;
    zoom.data[to + 3] = 255;
  }
}

writeFileSync(join(OUT, 'terrain-preview.png'), encodePng(zoom));
writeFileSync(join(OUT, 'terrain-atlas.png'), encodePng(atlas));
process.stdout.write(`terrain preview written to ${OUT}\n`);
