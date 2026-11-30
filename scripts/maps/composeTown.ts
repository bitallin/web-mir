/**
 * Composes 晨曦主城 from authored layout constants.
 *
 * The town layout is explicit rather than derived from the previous output,
 * so the command is idempotent: running it on a freshly composed map produces
 * the same map again. Object layers (spawns, NPCs, portals) are preserved.
 *
 *   pnpm exec tsx scripts/maps/composeTown.ts
 *   pnpm maps:compile
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { hash, noise } from '../../content/assets/artKit';
import { TERRAIN_TILES } from '../../content/assets/paintTerrain';

const ROOT = resolve(import.meta.dirname, '..', '..');
const SOURCE = resolve(ROOT, 'content/maps/starter_town.tmj');

const GID = new Map(TERRAIN_TILES.map((tile) => [tile.name, tile.gid]));
const gid = (name: string): number => {
  const value = GID.get(name);
  if (value === undefined) throw new Error(`unknown tile ${name}`);
  return value;
};

type Source = {
  width: number;
  height: number;
  layers: Array<Record<string, unknown>>;
  tilesets: Array<Record<string, unknown>>;
  [key: string]: unknown;
};

const source = JSON.parse(readFileSync(SOURCE, 'utf8')) as Source;
const WIDTH = source.width;
const HEIGHT = source.height;

/** Authored layout: the perimeter wall, the two roads, the pond, the plaza. */
const ROADS = [
  { kind: 'vertical' as const, at: 18, from: 1, to: HEIGHT - 2 },
  { kind: 'horizontal' as const, at: 15, from: 1, to: WIDTH - 2 },
  { kind: 'horizontal' as const, at: 10, from: 10, to: 30 },
];
const POND = { left: 26, top: 20, right: 30, bottom: 24 };
/**
 * A single walkable grass tile inside the pond. It is deliberately cut off by
 * water, which keeps the server's reachability check exercised with a target
 * that is legal but cannot be pathed to.
 */
const POND_ISLAND: [number, number] = [28, 22];
const PLAZA = { x: 20, y: 14, rx: 9, ry: 5 };

/** Building footprints (left, top, right, bottom) and what stands there. */
const BUILDINGS: Array<{ rect: [number, number, number, number]; kind: string }> = [
  { rect: [4, 4, 8, 7], kind: 'house_red' },
  { rect: [20, 4, 23, 7], kind: 'shop' },
  { rect: [30, 4, 35, 8], kind: 'house_blue' },
  { rect: [5, 22, 9, 26], kind: 'tower' },
];
const WELL_AT: [number, number] = [PLAZA.x + 2, PLAZA.y + 2];

const ANCHORS: Array<[number, number]> = [];
for (const layer of source.layers) {
  if (layer['type'] !== 'objectgroup') continue;
  const objects = layer['objects'];
  if (!Array.isArray(objects)) continue;
  for (const object of objects as Array<{
    properties?: Array<{ name: string; value: unknown }>;
    x: number;
    y: number;
  }>) {
    const props = object.properties ?? [];
    const tileX = props.find((property) => property.name === 'tileX')?.value;
    const tileY = props.find((property) => property.name === 'tileY')?.value;
    if (typeof tileX === 'number' && typeof tileY === 'number') {
      ANCHORS.push([tileX, tileY]);
    } else {
      ANCHORS.push([Math.floor(object.x / 32), Math.floor(object.y / 32)]);
    }
  }
}
const anchorSet = new Set(ANCHORS.map(([x, y]) => `${String(x)},${String(y)}`));
const nearAnchor = (x: number, y: number): boolean =>
  anchorSet.has(`${String(x)},${String(y)}`) ||
  anchorSet.has(`${String(x + 1)},${String(y)}`) ||
  anchorSet.has(`${String(x - 1)},${String(y)}`) ||
  anchorSet.has(`${String(x)},${String(y + 1)}`) ||
  anchorSet.has(`${String(x)},${String(y - 1)}`);

const index = (x: number, y: number): number => y * WIDTH + x;

const footprintCells = new Set<string>();
const buildingAt = new Map<string, string>();
for (const building of BUILDINGS) {
  const [left, top, right, bottom] = building.rect;
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      footprintCells.add(`${String(x)},${String(y)}`);
    }
  }
  buildingAt.set(`${String(Math.floor((left + right) / 2))},${String(bottom)}`, building.kind);
}

const isPerimeter = (x: number, y: number): boolean =>
  x === 0 || y === 0 || x === WIDTH - 1 || y === HEIGHT - 1;

const isRoad = (x: number, y: number): boolean =>
  ROADS.some((road) =>
    road.kind === 'vertical'
      ? x === road.at && y >= road.from && y <= road.to
      : y === road.at && x >= road.from && x <= road.to,
  );

const inPond = (x: number, y: number): boolean =>
  x >= POND.left && x <= POND.right && y >= POND.top && y <= POND.bottom;

const inPlaza = (x: number, y: number): boolean =>
  ((x - PLAZA.x) / PLAZA.rx) ** 2 + ((y - PLAZA.y) / PLAZA.ry) ** 2 < 1;

type Cell = { ground: string; decoLow: string; decoHigh: string };

function compose(): Cell[][] {
  const grid: Cell[][] = [];
  for (let y = 0; y < HEIGHT; y += 1) {
    const row: Cell[] = [];
    for (let x = 0; x < WIDTH; x += 1) {
      let ground: string;
      if (isPerimeter(x, y)) {
        ground = 'wall';
      } else if (inPond(x, y)) {
        if (x === POND_ISLAND[0] && y === POND_ISLAND[1]) {
          row.push({ ground: 'grass', decoLow: 'tufts', decoHigh: '' });
          continue;
        }
        ground = hash(x, y, 3) > 0.6 ? 'water_deep' : 'water';
      } else if (footprintCells.has(`${String(x)},${String(y)}`)) {
        ground = hash(x, y, 5) > 0.5 ? 'stone' : 'stone_2';
      } else if (inPlaza(x, y)) {
        const roll = hash(x, y, 9);
        ground = roll > 0.9 ? 'stone_dark' : roll > 0.4 ? 'stone' : 'stone_2';
      } else if (isRoad(x, y)) {
        const roll = hash(x, y, 7);
        ground = roll > 0.9 ? 'dirt_dark' : roll > 0.5 ? 'dirt_2' : 'dirt';
      } else {
        const field = noise(x, y, 23, 5);
        ground = field > 0.66 ? 'grass_2' : field < 0.34 ? 'grass_3' : 'grass';
      }
      row.push({ ground, decoLow: '', decoHigh: '' });
    }
    grid.push(row);
  }

  const sides: Array<[number, number, string]> = [
    [1, 0, 'se'],
    [-1, 0, 'nw'],
    [0, 1, 'sw'],
    [0, -1, 'ne'],
  ];
  const at = (x: number, y: number): Cell | null =>
    x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT ? null : grid[y]?.[x] ?? null;

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const cell = grid[y]?.[x];
      if (cell === undefined) continue;
      if (cell.ground.startsWith('water')) {
        const land = sides.find(([dx, dy]) => {
          const neighbour = at(x + dx, y + dy);
          return neighbour !== null && !neighbour.ground.startsWith('water');
        });
        if (land !== undefined) cell.decoLow = `shore_${land[2]}`;
        continue;
      }
      if (cell.ground.startsWith('dirt')) {
        const grass = sides.find(([dx, dy]) => {
          const neighbour = at(x + dx, y + dy);
          return neighbour !== null && neighbour.ground.startsWith('grass');
        });
        if (grass !== undefined) {
          cell.decoLow = `edge_grass_${grass[2]}`;
          continue;
        }
      }
      if (cell.ground.startsWith('grass')) {
        const dirt = sides.find(([dx, dy]) => {
          const neighbour = at(x + dx, y + dy);
          return neighbour !== null &&
            (neighbour.ground.startsWith('dirt') || neighbour.ground.startsWith('stone'));
        });
        if (dirt !== undefined) {
          cell.decoLow = `edge_dirt_${dirt[2]}`;
          continue;
        }
        const roll = hash(x, y, 31);
        if (roll > 0.9) cell.decoLow = 'flowers_white';
        else if (roll > 0.72) cell.decoLow = 'tufts';
        else if (roll > 0.66) cell.decoLow = 'pebbles';
      }
      if (cell.ground.startsWith('stone')) {
        const roll = hash(x, y, 37);
        if (roll > 0.93) cell.decoLow = 'cracks';
        else if (roll > 0.88) cell.decoLow = 'pebbles_dark';
      }
    }
  }

  // Buildings stand on their footprint; the rest of the footprint is paving.
  for (const [key, kind] of buildingAt) {
    const parts = key.split(',');
    const cell = at(Number(parts[0]), Number(parts[1]));
    if (cell !== null) cell.decoHigh = kind;
  }
  const well = at(WELL_AT[0], WELL_AT[1]);
  if (well !== null) well.decoHigh = 'well';

  // Trees along the outer ring and a few inside, clear of anchors.
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const cell = grid[y]?.[x];
      if (cell === undefined || cell.ground === 'wall' || cell.decoHigh !== '') continue;
      if (
        cell.ground.startsWith('water') ||
        nearAnchor(x, y) ||
        footprintCells.has(`${String(x)},${String(y)}`)
      ) {
        continue;
      }
      const edge = x <= 1 || y <= 1 || x >= WIDTH - 2 || y >= HEIGHT - 2;
      const roll = hash(x, y, 41);
      if (edge && roll > 0.35) {
        cell.decoHigh = roll > 0.9 ? 'tree_pine' : roll > 0.5 ? 'tree' : 'tree_oak_2';
      } else if (!edge && roll > 0.985 && !isRoad(x, y)) {
        cell.decoHigh = 'bush';
      }
    }
  }

  // Torches flank the plaza and both gates into town.
  for (const [x, y] of [
    [11, 14], [29, 14], [20, 9], [20, 19], [36, 13], [36, 17],
  ] as const) {
    const cell = at(x, y);
    if (cell === null || cell.ground === 'wall' || cell.decoHigh !== '') continue;
    if (nearAnchor(x, y)) continue;
    cell.decoHigh = 'torch';
  }

  for (const [x, y] of ANCHORS) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const cell = at(x + dx, y + dy);
        if (cell === null) continue;
        if (cell.ground.startsWith('water')) cell.ground = 'stone';
        if (cell.decoHigh !== '') cell.decoHigh = '';
      }
    }
  }

  return grid;
}

function main(): void {
  const grid = compose();
  const ground: number[] = [];
  const decoLow: number[] = [];
  const decoHigh: number[] = [];
  const collision: number[] = [];
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const cell = grid[y]?.[x];
      if (cell === undefined) throw new Error('missing cell');
      ground.push(gid(cell.ground));
      decoLow.push(cell.decoLow === '' ? 0 : gid(cell.decoLow));
      decoHigh.push(cell.decoHigh === '' ? 0 : gid(cell.decoHigh));
      const blocked =
        cell.ground === 'wall' ||
        cell.ground.startsWith('water') ||
        footprintCells.has(`${String(x)},${String(y)}`);
      collision.push(blocked ? 1 : 0);
    }
  }

  // Never block an anchor or the cell it stands on.
  for (const [x, y] of ANCHORS) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= WIDTH || ny >= HEIGHT) continue;
        collision[index(nx, ny)] = 0;
      }
    }
  }

  const layers = source.layers.map((layer) => {
    if (layer['type'] !== 'tilelayer') return layer;
    const data =
      layer['name'] === 'ground'
        ? ground
        : layer['name'] === 'deco_low'
          ? decoLow
          : layer['name'] === 'deco_high'
            ? decoHigh
            : layer['name'] === 'collision'
              ? collision
              : null;
    return data === null ? layer : { ...layer, data };
  });

  const firstTileset = source.tilesets[0];
  if (firstTileset !== undefined) {
    firstTileset['columns'] = 8;
    firstTileset['tilecount'] = TERRAIN_TILES.length;
    firstTileset['imagewidth'] = 8 * 64;
    firstTileset['imageheight'] = Math.ceil(TERRAIN_TILES.length / 8) * 32;
  }

  writeFileSync(SOURCE, `${JSON.stringify({ ...source, layers }, null, 2)}\n`);
  process.stdout.write(
    `town: ${String(collision.filter((value) => value === 1).length)} blocked cells, ` +
      `${String(decoHigh.filter((value) => value > 0).length)} props, ` +
      `${String(BUILDINGS.length)} buildings\n`,
  );
}

main();
