/** Focused 6x preview of a single grass/dirt/water transition for art review. */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { Raster, encodePng } from '../../content/assets/raster';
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
const byName = new Map(TERRAIN_TILES.map((tile) => [tile.name, tile]));

const W = 7;
const H = 7;
const ZOOM = 6;
const originX = H * (TERRAIN_TILE_WIDTH / 2);
const scene = new Raster((W + H) * (TERRAIN_TILE_WIDTH / 2), (W + H) * (TERRAIN_TILE_HEIGHT / 2));

function blit(name: string, x: number, y: number): void {
  const tile = byName.get(name);
  if (tile === undefined) return;
  const column = (tile.gid - 1) % TERRAIN_COLUMNS;
  const row = Math.floor((tile.gid - 1) / TERRAIN_COLUMNS);
  for (let py = 0; py < TERRAIN_TILE_HEIGHT; py += 1) {
    for (let px = 0; px < TERRAIN_TILE_WIDTH; px += 1) {
      const from = ((row * TERRAIN_TILE_HEIGHT + py) * atlas.width + column * TERRAIN_TILE_WIDTH + px) * 4;
      const alpha = atlas.data[from + 3] ?? 0;
      if (alpha === 0) continue;
      const to = ((y + py) * scene.width + x + px) * 4;
      const k = alpha / 255;
      scene.data[to] = Math.round((atlas.data[from] ?? 0) * k + (scene.data[to] ?? 0) * (1 - k));
      scene.data[to + 1] = Math.round((atlas.data[from + 1] ?? 0) * k + (scene.data[to + 1] ?? 0) * (1 - k));
      scene.data[to + 2] = Math.round((atlas.data[from + 2] ?? 0) * k + (scene.data[to + 2] ?? 0) * (1 - k));
      scene.data[to + 3] = Math.max(scene.data[to + 3] ?? 0, alpha);
    }
  }
}

const terrainAt = (x: number, y: number): string => {
  const pond = ((x - 5) / 1.7) ** 2 + ((y - 1.6) / 1.2) ** 2;
  if (pond < 1) return 'water_deep';
  const road = Math.abs(y - 4);
  if (road < 1.2) return 'dirt';
  return 'grass';
};

for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    const sx = (x - y) * (TERRAIN_TILE_WIDTH / 2) + originX - TERRAIN_TILE_WIDTH / 2;
    const sy = (x + y) * (TERRAIN_TILE_HEIGHT / 2);
    blit(terrainAt(x, y), sx, sy);
  }
}

const sides: Array<[number, number, string]> = [
  [1, 0, 'se'], [-1, 0, 'nw'], [0, 1, 'sw'], [0, -1, 'ne'],
];

for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    const sx = (x - y) * (TERRAIN_TILE_WIDTH / 2) + originX - TERRAIN_TILE_WIDTH / 2;
    const sy = (x + y) * (TERRAIN_TILE_HEIGHT / 2);
    const name = terrainAt(x, y);
    for (const [dx, dy, dir] of sides) {
      const neighbour = terrainAt(x + dx, y + dy);
      if (name.startsWith('grass') && neighbour.startsWith('dirt')) blit(`edge_dirt_${dir}`, sx, sy);
      if (name.startsWith('dirt') && neighbour.startsWith('grass')) blit(`edge_grass_${dir}`, sx, sy);
      if (name.startsWith('water') && !neighbour.startsWith('water')) blit(`shore_${dir}`, sx, sy);
      if (name.startsWith('grass') && (x + y) % 2 === 0) blit('tufts', sx, sy);
    }
  }
}

const zoom = new Raster(scene.width * ZOOM, scene.height * ZOOM);
for (let y = 0; y < zoom.height; y += 1) {
  for (let x = 0; x < zoom.width; x += 1) {
    const from = ((y / ZOOM | 0) * scene.width + (x / ZOOM | 0)) * 4;
    const to = (y * zoom.width + x) * 4;
    zoom.data[to] = scene.data[from] ?? 0;
    zoom.data[to + 1] = scene.data[from + 1] ?? 0;
    zoom.data[to + 2] = scene.data[from + 2] ?? 0;
    zoom.data[to + 3] = 255;
  }
}

writeFileSync(join(OUT, 'edge-preview.png'), encodePng(zoom));
process.stdout.write('edge preview written\n');
