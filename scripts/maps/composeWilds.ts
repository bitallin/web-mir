/**
 * Composes the 静语荒野 wilds map.
 *
 * The Tiled layers are generated rather than hand-painted so the composition
 * is reproducible and can be re-run after an art change. Object layers
 * (spawns, portal, monster spawns) are preserved exactly from the existing
 * source: gameplay anchors never move because of a visual pass.
 *
 *   pnpm exec tsx scripts/maps/composeWilds.ts
 *   pnpm maps:compile
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { hash, noise } from '../../content/assets/artKit';
import { TERRAIN_TILES } from '../../content/assets/paintTerrain';

const ROOT = resolve(import.meta.dirname, '..', '..');
const SOURCE = resolve(ROOT, 'content/maps/starter_wilds.tmj');

type TileLayer = { name: string; data: number[]; [key: string]: unknown };

const WIDTH = 44;
const HEIGHT = 32;

const GID = new Map(TERRAIN_TILES.map((tile) => [tile.name, tile.gid]));
const gid = (name: string): number => {
  const value = GID.get(name);
  if (value === undefined) throw new Error(`unknown tile ${name}`);
  return value;
};

const ANCHORS = [
  [2, 16], [3, 16], [2, 17], [3, 17], [1, 16],
  [20, 10], [32, 22], [7, 15], [11, 20], [28, 19], [35, 24],
  [42, 1], [1, 1], [1, 30], [20, 30], [29, 1], [42, 14],
  [13, 1], [33, 10], [42, 30], [10, 29], [1, 21], [29, 30],
  [20, 21], [21, 2], [1, 9], [24, 16], [42, 22], [16, 19],
  [26, 7], [36, 4], [15, 25], [25, 25], [36, 17], [7, 2],
  [30, 4], [41, 4], [5, 6], [39, 28], [4, 26], [35, 2],
] as const;
const anchorSet = new Set(ANCHORS.map(([x, y]) => `${String(x)},${String(y)}`));
const isAnchor = (x: number, y: number): boolean =>
  anchorSet.has(`${String(x)},${String(y)}`);

const ROAD: Array<Array<[number, number]>> = [
  [
    [1, 16], [4, 15], [7, 16], [10, 17], [13, 16], [16, 18], [19, 16],
    [21, 13], [24, 12], [26, 14], [27, 18], [29, 21],
  ],
  [
    [21, 13], [24, 10], [27, 9], [29, 9],
  ],
];

function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared));
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  return Math.hypot(px - cx, py - cy);
}

function roadDistance(x: number, y: number): number {
  let best = Infinity;
  for (const path of ROAD) {
    for (let index = 0; index < path.length - 1; index += 1) {
      const a = path[index];
      const b = path[index + 1];
      if (a === undefined || b === undefined) continue;
      best = Math.min(best, segmentDistance(x, y, a[0], a[1], b[0], b[1]));
    }
  }
  return best;
}

const POND = { x: 32.2, y: 6.4, rx: 5.4, ry: 3.0 };

function pondField(x: number, y: number): number {
  const wobble = (noise(x * 0.7, y * 0.7, 31, 3) - 0.5) * 0.34;
  return ((x - POND.x) / POND.rx) ** 2 + ((y - POND.y) / POND.ry) ** 2 + wobble;
}

const RUINS = { left: 26, top: 21, right: 34, bottom: 27 };

function inRuins(x: number, y: number): boolean {
  return x >= RUINS.left && x <= RUINS.right && y >= RUINS.top && y <= RUINS.bottom;
}

/** Groves: dense tree stands with soft, noisy edges. */
const GROVES: Array<[number, number, number]> = [
  [5, 4, 5.5],
  [12, 3, 4.5],
  [20, 3, 4.0],
  [3, 26, 4.5],
  [8, 30, 4.0],
  [16, 29, 4.2],
  [26, 30, 3.6],
  [40, 10, 5.0],
  [41, 24, 4.4],
  [33, 29, 3.8],
  [24, 24, 2.2],
];

function forestDensity(x: number, y: number): number {
  let density = 0;
  for (const [cx, cy, radius] of GROVES) {
    const distance = Math.hypot(x - cx, y - cy) / radius;
    density = Math.max(density, 1 - distance);
  }
  return density + (noise(x, y, 77, 4) - 0.5) * 0.45;
}

function isBorder(x: number, y: number): boolean {
  return x === 0 || y === 0 || x === WIDTH - 1 || y === HEIGHT - 1;
}

function groundAt(x: number, y: number): string {
  if (isBorder(x, y)) return 'grass_dark_2';
  const pond = pondField(x, y);
  if (pond < 1) {
    return pond < 0.42 ? 'water_deep' : 'water';
  }
  if (inRuins(x, y)) {
    const roll = hash(x, y, 5);
    if (roll > 0.94) return 'stone_dark';
    return roll > 0.5 ? 'stone' : 'stone_2';
  }
  const road = roadDistance(x, y);
  if (road < 1.35 + noise(x, y, 9, 3) * 0.85) {
    const roll = hash(x, y, 11);
    if (roll > 0.92) return 'dirt_dark';
    if (roll > 0.62) return 'dirt_3';
    if (roll > 0.3) return 'dirt_2';
    return 'dirt';
  }
  if (forestDensity(x, y) > 0.7) {
    return hash(x, y, 13) > 0.5 ? 'grass_dark' : 'grass_dark_3';
  }
  // Map-scale meadow variation: a slow field picks the tint, so patches are
  // large and organic instead of alternating tile by tile.
  const field = noise(x, y, 17, 6);
  const grain = hash(x, y, 19);
  if (field > 0.78) return grain > 0.7 ? 'grass_dry' : 'grass';
  if (field > 0.5) return grain > 0.5 ? 'grass' : 'grass_2';
  return grain > 0.6 ? 'grass_3' : 'grass';
}

type Placement = {
  ground: string;
  decoLow: string;
  decoHigh: string;
  collision: 0 | 1;
};

function compose(): Placement[][] {
  const grid: Placement[][] = [];
  for (let y = 0; y < HEIGHT; y += 1) {
    const row: Placement[] = [];
    for (let x = 0; x < WIDTH; x += 1) {
      row.push({ ground: groundAt(x, y), decoLow: '', decoHigh: '', collision: 0 });
    }
    grid.push(row);
  }

  const at = (x: number, y: number): Placement | null =>
    x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT ? null : grid[y]?.[x] ?? null;

  const nearAnchor = (x: number, y: number): boolean =>
    isAnchor(x, y) ||
    isAnchor(x + 1, y) || isAnchor(x - 1, y) ||
    isAnchor(x, y + 1) || isAnchor(x, y - 1);

  // --- Forest border and groves ------------------------------------------
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const cell = grid[y]?.[x];
      if (cell === undefined) continue;
      const border = isBorder(x, y);
      const density = forestDensity(x, y);
      const roll = hash(x, y, 23);
      const blocked =
        cell.ground.startsWith('water') ||
        inRuins(x, y) ||
        roadDistance(x, y) < 2.3 ||
        nearAnchor(x, y);
      if (blocked) continue;
      if (!border && (density < 0.45 || roll < 0.28)) continue;
      if (border && roll < 0.15) continue;

      const kind = hash(x, y, 29);
      const tree =
        kind > 0.93
          ? 'tree_dead'
          : kind > 0.8
            ? 'tree_pine'
            : kind > 0.62
              ? kind > 0.71 ? 'tree_dark_2' : 'tree_dark'
              : kind > 0.3 ? 'tree' : 'tree_oak_2';
      cell.decoHigh = tree;
      cell.collision = 1;
      cell.ground = 'grass_dark_3';
    }
  }

  // --- Ruined courtyard walls --------------------------------------------
  const wallCells: Array<[number, number]> = [];
  for (let x = RUINS.left; x <= RUINS.right; x += 1) {
    wallCells.push([x, RUINS.top], [x, RUINS.bottom]);
  }
  for (let y = RUINS.top; y <= RUINS.bottom; y += 1) {
    wallCells.push([RUINS.left, y], [RUINS.right, y]);
  }
  for (const [x, y] of wallCells) {
    const cell = at(x, y);
    if (cell === null) continue;
    if (nearAnchor(x, y)) continue;
    // Gaps: the road enters from the north-west, and the ruin is broken.
    const gap =
      (x >= 28 && x <= 30 && y === RUINS.top) ||
      (x === RUINS.right && y >= 23 && y <= 24) ||
      hash(x, y, 37) > 0.72;
    if (gap) continue;
    cell.decoHigh = 'wall';
    cell.collision = 1;
  }

  // Pillars inside the courtyard, clear of anchors.
  for (const [x, y] of [[27, 23], [31, 25], [33, 22], [28, 26]] as const) {
    const cell = at(x, y);
    if (cell === null || nearAnchor(x, y) || cell.collision !== 0) continue;
    cell.decoHigh = 'pillar';
    cell.collision = 1;
  }

  // --- Scattered props ----------------------------------------------------
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const cell = grid[y]?.[x];
      if (cell === undefined || cell.decoHigh !== '' || cell.collision !== 0) continue;
      if (cell.ground.startsWith('water') || nearAnchor(x, y)) continue;
      const roll = hash(x, y, 41);
      const density = forestDensity(x, y);
      if (cell.ground.startsWith('stone')) {
        if (roll > 0.965) cell.decoHigh = 'rock';
        else if (roll > 0.9) cell.decoLow = 'pebbles_dark';
        else if (roll > 0.82) cell.decoLow = 'cracks';
        continue;
      }
      if (roadDistance(x, y) < 2.0) {
        if (roll > 0.975) cell.decoLow = 'pebbles';
        continue;
      }
      if (density > 0.32) {
        if (roll > 0.955) cell.decoHigh = 'stump';
        else if (roll > 0.9) cell.decoHigh = 'bush';
        else if (roll > 0.86) cell.decoLow = 'leaves';
        else if (roll > 0.83) cell.decoLow = 'mushrooms';
        continue;
      }
      if (roll > 0.975) {
        cell.decoHigh = roll > 0.99 ? 'rock' : 'bush';
      } else if (roll > 0.86) {
        cell.decoLow =
          roll > 0.955 ? 'flowers_white' : roll > 0.93 ? 'pebbles' : roll > 0.9 ? 'flowers' : 'tufts';
      } else if (roll > 0.66) {
        cell.decoLow = roll > 0.82 ? 'tufts_dry' : roll > 0.74 ? 'flowers' : 'tufts';
      }
    }
  }

  // Torches at the road fork and beside the portal; signpost at the entrance.
  for (const [x, y, prop] of [
    [4, 14, 'torch'],
    [20, 14, 'torch'],
    [28, 20, 'torch'],
    [4, 18, 'signpost'],
  ] as const) {
    const cell = at(x, y);
    if (cell === null || cell.collision !== 0) continue;
    if (isAnchor(x, y)) continue;
    cell.decoHigh = prop;
  }

  // --- Water edges and road edges ----------------------------------------
  const sides: Array<[number, number, string]> = [
    [1, 0, 'se'],
    [-1, 0, 'nw'],
    [0, 1, 'sw'],
    [0, -1, 'ne'],
  ];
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
        if (grass !== undefined) cell.decoLow = `edge_grass_${grass[2]}`;
        continue;
      }
      if (cell.ground.startsWith('grass')) {
        const dirt = sides.find(([dx, dy]) => {
          const neighbour = at(x + dx, y + dy);
          return neighbour !== null && neighbour.ground.startsWith('dirt');
        });
        if (dirt !== undefined) cell.decoLow = `edge_dirt_${dirt[2]}`;
      }
    }
  }

  // --- Anchors stay walkable ---------------------------------------------
  for (const [x, y] of ANCHORS) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const cell = at(x + dx, y + dy);
        if (cell === null) continue;
        if (cell.ground.startsWith('water')) {
          cell.ground = 'dirt';
        }
        if (cell.decoHigh !== '' && cell.decoHigh !== 'torch' && cell.decoHigh !== 'signpost') {
          cell.decoHigh = '';
        }
        cell.collision = 0;
      }
    }
  }

  return grid;
}

function tileLayer(name: string, id: number, data: number[]): TileLayer {
  return {
    data,
    height: HEIGHT,
    id,
    locked: false,
    name,
    opacity: 1,
    type: 'tilelayer',
    visible: true,
    width: WIDTH,
    x: 0,
    y: 0,
  };
}

function main(): void {
  const source = JSON.parse(readFileSync(SOURCE, 'utf8')) as {
    layers: Array<Record<string, unknown>>;
    tilesets: Array<Record<string, unknown>>;
    [key: string]: unknown;
  };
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
      collision.push(cell.collision);
    }
  }

  const layers = source.layers.map((layer) => {
    if (layer['type'] !== 'tilelayer') return layer;
    switch (layer['name']) {
      case 'ground':
        return tileLayer('ground', layer['id'] as number, ground);
      case 'deco_low':
        return tileLayer('deco_low', layer['id'] as number, decoLow);
      case 'deco_high':
        return tileLayer('deco_high', layer['id'] as number, decoHigh);
      case 'collision':
        return tileLayer('collision', layer['id'] as number, collision);
      default:
        return layer;
    }
  });

  const firstTileset = source.tilesets[0];
  if (firstTileset !== undefined) {
    firstTileset['columns'] = 8;
    firstTileset['tilecount'] = TERRAIN_TILES.length;
    firstTileset['imagewidth'] = 8 * 64;
    firstTileset['imageheight'] = Math.ceil(TERRAIN_TILES.length / 8) * 32;
  }

  const used = { ground: new Set(ground), decoLow: new Set(decoLow), decoHigh: new Set(decoHigh) };
  process.stdout.write(
    `wilds: ${String(used.ground.size)} ground / ${String(used.decoLow.size)} decoLow / ` +
      `${String(used.decoHigh.size)} decoHigh tiles used, ` +
      `${String(collision.filter((value) => value === 1).length)} blocked cells\n`,
  );

  writeFileSync(
    SOURCE,
    `${JSON.stringify({ ...source, layers }, null, 2)}\n`,
  );
}

main();
