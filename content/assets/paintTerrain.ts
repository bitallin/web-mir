/**
 * Paints the isometric ground atlas.
 *
 * Every tile is a 64x32 diamond that joins its neighbours without a border.
 * Variety comes from four painted variants per material plus edge decals, so a
 * meadow never shows the same patch twice and never shows a visible grid.
 */
import { Raster, type Rgba } from './raster';
import {
  color,
  fbm,
  hash,
  insideDiamond,
  mixColor,
  noise,
  paintDiamond,
  withAlpha,
} from './artKit';

export const TERRAIN_COLUMNS = 8;
export const TERRAIN_TILE_WIDTH = 64;
export const TERRAIN_TILE_HEIGHT = 32;

export type TerrainTile = {
  gid: number;
  kind: 'ground' | 'deco';
  name: string;
  colors: [number, number];
  /** Draw this atlas sprite instead of the flat tile: "<tileset>:<gid>". */
  sprite?: string;
};

const MEADOW: Rgba[] = [
  color(0x2e4223),
  color(0x384f2a),
  color(0x445f30),
  color(0x4e6c37),
  color(0x597b3f),
];
const DRY_GRASS: Rgba[] = [
  color(0x313f22),
  color(0x3a4a28),
  color(0x44562e),
  color(0x4e6335),
  color(0x596f3c),
];
const FOREST_FLOOR: Rgba[] = [
  color(0x26351e),
  color(0x2d3f24),
  color(0x35492a),
  color(0x3e5430),
  color(0x475f38),
];
const DIRT: Rgba[] = [
  color(0x4a3524),
  color(0x5f472f),
  color(0x6f5438),
  color(0x806244),
  color(0x917050),
  color(0xa07d5c),
];
const DIRT_DARK: Rgba[] = [
  color(0x3d2d1f),
  color(0x4d3927),
  color(0x5c452f),
  color(0x6b5138),
  color(0x7a5d42),
];
const STONE: Rgba[] = [
  color(0x3c4044),
  color(0x4e5257),
  color(0x5d6267),
  color(0x6d7176),
  color(0x7e8287),
  color(0x8f9398),
];
const STONE_DARK: Rgba[] = [
  color(0x33373b),
  color(0x404449),
  color(0x4e5257),
  color(0x5d6166),
  color(0x6c7075),
];
const WATER: Rgba[] = [
  color(0x131f24),
  color(0x182a30),
  color(0x1f353c),
  color(0x274249),
  color(0x315158),
  color(0x4a7176),
];
const WATER_DEEP: Rgba[] = [
  color(0x0e181c),
  color(0x131f24),
  color(0x182a30),
  color(0x1f353c),
];

const INK = color(0x1a2018);
const SAND = color(0x6a5c42);

function pickTone(palette: Rgba[], value: number): Rgba {
  const index = Math.min(palette.length - 1, Math.floor(value * palette.length));
  return palette[index] ?? palette[0] ?? INK;
}

/**
 * Painted grass. The base is a low-frequency mottle; blades are placed
 * individually so the tufts sit at different heights instead of tiling.
 */
/**
 * Grass base: one flat tone across every tile (so neighbours join without a
 * seam) plus sparse blade clusters kept 4px inside the diamond. Variety comes
 * from the map's decal pass, not from per-tile noise, which would print a
 * diamond grid.
 */
function paintGrass(
  raster: Raster,
  offsetX: number,
  offsetY: number,
  seed: number,
  palette: Rgba[],
  clusters: number,
  tint?: Rgba,
  tintAmount = 0,
): void {
  const base = tint === undefined ? palette[2] ?? INK : mixColor(palette[2] ?? INK, tint, tintAmount);
  paintDiamond(raster, offsetX, offsetY, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT, (x, y) => {
    // 2x2 tufts are what give the meadow texture at 1x; single pixels just
    // read as noise from this camera distance.
    const tuft = hash(Math.floor(x / 2), Math.floor(y / 2), seed + 41);
    if (tuft < 0.16) {
      return palette[1] ?? base;
    }
    if (tuft > 0.94) {
      return palette[3] ?? base;
    }
    return base;
  });

  for (let cluster = 0; cluster < clusters; cluster += 1) {
    const cx = 6 + Math.floor(hash(cluster, seed, 3) * (TERRAIN_TILE_WIDTH - 12));
    const cy = 6 + Math.floor(hash(cluster, seed, 9) * (TERRAIN_TILE_HEIGHT - 12));
    if (!insideDiamond(cx, cy, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT)) {
      continue;
    }
    const blades = 4 + Math.floor(hash(cluster, seed, 11) * 4);
    for (let blade = 0; blade < blades; blade += 1) {
      const x = cx + blade - Math.floor(blades / 2);
      const height = 3 + Math.floor(hash(blade, cluster + seed, 13) * 2);
      raster.pixel(offsetX + x, offsetY + cy + 1, palette[1] ?? INK);
      for (let step = 0; step < height; step += 1) {
        raster.pixel(offsetX + x, offsetY + cy - step, palette[3] ?? INK);
      }
      if (hash(blade, cluster + seed, 17) > 0.6) {
        raster.pixel(offsetX + x + 1, offsetY + cy - 1, palette[3] ?? INK);
      }
    }
  }
}

function paintDirt(
  raster: Raster,
  offsetX: number,
  offsetY: number,
  seed: number,
  palette: Rgba[],
  pebbles: number,
  tint?: Rgba,
  tintAmount = 0,
): void {
  const base = tint === undefined ? palette[2] ?? INK : mixColor(palette[2] ?? INK, tint, tintAmount);
  paintDiamond(raster, offsetX, offsetY, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT, (x, y) => {
    if (hash(x, y, seed + 5) < 0.05) {
      return palette[1] ?? base;
    }
    if (hash(x, y, seed + 23) > 0.98) {
      return palette[3] ?? base;
    }
    return base;
  });

  // Soft worn patches: dithered blobs, always inset so tiles still join.
  for (let patch = 0; patch < 2; patch += 1) {
    const cx = 12 + Math.floor(hash(patch, seed, 12) * (TERRAIN_TILE_WIDTH - 24));
    const cy = 8 + Math.floor(hash(patch, seed, 14) * (TERRAIN_TILE_HEIGHT - 16));
    const rx = 4 + Math.floor(hash(patch, seed, 16) * 5);
    const ry = 2 + Math.floor(hash(patch, seed, 18) * 2);
    for (let y = -ry; y <= ry; y += 1) {
      for (let x = -rx; x <= rx; x += 1) {
        if ((x / rx) ** 2 + (y / ry) ** 2 > 1) {
          continue;
        }
        if (hash(cx + x, cy + y, seed + 29) < 0.45) {
          continue;
        }
        raster.pixel(offsetX + cx + x, offsetY + cy + y, palette[1] ?? base);
      }
    }
  }

  for (let index = 0; index < pebbles; index += 1) {
    const x = 6 + Math.floor(hash(index, seed, 21) * (TERRAIN_TILE_WIDTH - 12));
    const y = 5 + Math.floor(hash(index, seed, 27) * (TERRAIN_TILE_HEIGHT - 10));
    if (!insideDiamond(x, y, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT)) {
      continue;
    }
    const tone = palette[palette.length - 2] ?? base;
    raster.pixel(offsetX + x, offsetY + y, mixColor(tone, color(0xffffff), 0.18));
    raster.pixel(offsetX + x + 1, offsetY + y, tone);
    raster.pixel(offsetX + x, offsetY + y + 1, palette[0] ?? INK);
  }
}

/**
 * Painted flagstones: blocky tone patches, 1px mortar with a lit upper edge.
 * The seams are clipped to the diamond so neighbours still join.
 */
function paintStone(
  raster: Raster,
  offsetX: number,
  offsetY: number,
  seed: number,
  palette: Rgba[],
  chips: number,
): void {
  const base = palette[2] ?? INK;
  const mortar: Rgba = color(0x26292c);
  const lit: Rgba = palette[palette.length - 1] ?? INK;

  paintDiamond(raster, offsetX, offsetY, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT, (x, y) => {
    // Flagstones on a fixed iso lattice; both spacings divide the tile and the
    // neighbour offset, so the seams run continuously across the whole map.
    const alongA = (x + y * 2 + 64) % 32;
    const alongB = (x - y * 2 + 128) % 32;
    if (alongA === 0 || alongB === 0) {
      return withAlpha(mortar, 150);
    }
    if (alongA === 1) {
      return withAlpha(lit, 40);
    }
    if (hash(x, y, seed + 3) < 0.05) {
      return palette[1] ?? base;
    }
    if (hash(x, y, seed + 13) > 0.985) {
      return palette[3] ?? base;
    }
    return base;
  });

  for (let chip = 0; chip < chips; chip += 1) {
    const cx = 10 + Math.floor(hash(chip, seed, 31) * (TERRAIN_TILE_WIDTH - 20));
    const cy = 7 + Math.floor(hash(chip, seed, 33) * (TERRAIN_TILE_HEIGHT - 14));
    for (let step = 0; step < 4; step += 1) {
      const x = cx + step;
      const y = cy + (step > 1 ? 1 : 0);
      raster.pixel(offsetX + x, offsetY + y, withAlpha(mortar, 130));
    }
  }
}

function paintWater(
  raster: Raster,
  offsetX: number,
  offsetY: number,
  seed: number,
  palette: Rgba[],
  ripples: number,
): void {
  const base = palette[2] ?? INK;
  const crest: Rgba = palette[3] ?? base;
  const trough: Rgba = palette[1] ?? base;

  paintDiamond(raster, offsetX, offsetY, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT, (x, y) => {
    // Swell lines repeat every 16px, which is also the neighbour offset, so
    // the water surface stays continuous across tiles.
    const band = (y + 16) % 16;
    if (band < 3 && hash(Math.floor(x / 5), band, seed + 11) > 0.62) {
      return withAlpha(crest, 42);
    }
    if (band === 10 && hash(Math.floor(x / 7), band, seed + 12) > 0.72) {
      return withAlpha(trough, 90);
    }
    if (hash(x, y, seed + 3) > 0.975) {
      return withAlpha(color(0x6f9aa0), 120);
    }
    return base;
  });

  for (let index = 0; index < ripples; index += 1) {
    const x = 6 + Math.floor(hash(index, seed, 81) * (TERRAIN_TILE_WIDTH - 16));
    const y = 6 + Math.floor(hash(index, seed, 83) * (TERRAIN_TILE_HEIGHT - 12));
    if (!insideDiamond(x, y, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT)) {
      continue;
    }
    const length = 3 + Math.floor(hash(index, seed, 87) * 4);
    for (let step = 0; step < length; step += 1) {
      raster.pixel(offsetX + x + step, offsetY + y, withAlpha(color(0x86b2b6), 110));
    }
  }
}

type EdgeDirection = 'ne' | 'nw' | 'se' | 'sw';

/**
 * Signed distance from a diamond edge, normalised so 1 is the centre line.
 * Used to paint ragged material transitions along one side of a tile.
 */
function edgeDistance(direction: EdgeDirection, x: number, y: number): number {
  const cx = (TERRAIN_TILE_WIDTH - 1) / 2;
  const cy = (TERRAIN_TILE_HEIGHT - 1) / 2;
  const u = (x - cx) / (TERRAIN_TILE_WIDTH / 2);
  const v = (y - cy) / (TERRAIN_TILE_HEIGHT / 2);
  // 0 on that edge, ~1 at the centre, ~2 at the opposite vertex.
  switch (direction) {
    case 'ne':
      return 1 - u + v;
    case 'nw':
      return 1 + u + v;
    case 'se':
      return 1 - u - v;
    case 'sw':
      return 1 + u - v;
  }
}

const EDGE_DIRECTIONS: EdgeDirection[] = ['ne', 'nw', 'se', 'sw'];

/** Dirt spilling over the grass boundary, with a soft ragged edge. */
function paintDirtEdge(
  raster: Raster,
  offsetX: number,
  offsetY: number,
  seed: number,
  direction: EdgeDirection,
): void {
  paintDiamond(raster, offsetX, offsetY, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT, (x, y) => {
    const distance = edgeDistance(direction, x, y);
    const ragged = 0.34 + noise(x, y, seed, 9) * 0.26;
    if (distance > ragged) {
      return null;
    }
    const tone = pickTone(DIRT, 0.3 + fbm(x, y, seed + 4, 6, 2) * 0.5);
    // Dither the outer few pixels so the spill fades instead of cutting.
    if (distance > ragged - 0.12) {
      const dither = hash(x, y, seed + 61);
      if (dither < 0.5) {
        return null;
      }
      return withAlpha(tone, dither < 0.8 ? 110 : 190);
    }
    return tone;
  });
}

/** Grass creeping over a dirt boundary. */
function paintGrassEdge(
  raster: Raster,
  offsetX: number,
  offsetY: number,
  seed: number,
  direction: EdgeDirection,
): void {
  for (let index = 0; index < 42; index += 1) {
    const x = Math.floor(hash(index, seed, 91) * TERRAIN_TILE_WIDTH);
    const y = Math.floor(hash(index, seed, 93) * TERRAIN_TILE_HEIGHT);
    if (!insideDiamond(x, y, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT)) {
      continue;
    }
    const distance = edgeDistance(direction, x, y);
    if (distance > 0.16 + hash(index, seed, 97) * 0.34) {
      continue;
    }
    const height = 1 + Math.floor(hash(index, seed, 99) * 2);
    raster.pixel(offsetX + x, offsetY + y, MEADOW[1] ?? INK);
    for (let step = 0; step < height; step += 1) {
      raster.pixel(offsetX + x, offsetY + y - step - 1, MEADOW[3] ?? INK);
    }
  }
}

/** Wet sand and foam where the water tile meets land. */
function paintShore(
  raster: Raster,
  offsetX: number,
  offsetY: number,
  seed: number,
  direction: EdgeDirection,
): void {
  paintDiamond(raster, offsetX, offsetY, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT, (x, y) => {
    const distance = edgeDistance(direction, x, y);
    const ragged = 0.12 + noise(x, y, seed, 5) * 0.1;
    if (distance > ragged) {
      return null;
    }
    if (distance > ragged - 0.05) {
      // Dithered wet-sand tip: no rule-straight shoreline.
      const dither = hash(x, y, seed + 67);
      if (dither < 0.5) {
        return null;
      }
      return withAlpha(mixColor(SAND, color(0x101618), 0.5), dither < 0.8 ? 150 : 210);
    }
    return mixColor(mixColor(SAND, color(0x101618), 0.3), color(0xffffff), distance < 0.03 ? 0.12 : 0.0);
  });

  for (let index = 0; index < 10; index += 1) {
    const x = Math.floor(hash(index, seed, 101) * TERRAIN_TILE_WIDTH);
    const y = Math.floor(hash(index, seed, 103) * TERRAIN_TILE_HEIGHT);
    if (!insideDiamond(x, y, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT)) {
      continue;
    }
    if (edgeDistance(direction, x, y) > 0.24 + hash(index, seed, 107) * 0.06) {
      continue;
    }
    raster.pixel(offsetX + x, offsetY + y, color(0x9fc0bd));
    raster.pixel(offsetX + x + 1, offsetY + y, withAlpha(color(0xb8d4d0), 180));
  }
}

function paintTufts(
  raster: Raster,
  offsetX: number,
  offsetY: number,
  seed: number,
  clusters: number,
): void {
  for (let cluster = 0; cluster < clusters; cluster += 1) {
    const cx = 8 + Math.floor(hash(cluster, seed, 111) * (TERRAIN_TILE_WIDTH - 16));
    const cy = 5 + Math.floor(hash(cluster, seed, 113) * (TERRAIN_TILE_HEIGHT - 10));
    const blades = 3 + Math.floor(hash(cluster, seed, 117) * 3);
    for (let blade = 0; blade < blades; blade += 1) {
      const x = cx + blade - Math.floor(blades / 2);
      const height = 2 + Math.floor(hash(blade, cluster + seed, 121) * 3);
      if (!insideDiamond(x, cy, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT)) {
        continue;
      }
      raster.pixel(offsetX + x, offsetY + cy, MEADOW[0] ?? INK);
      for (let step = 1; step <= height; step += 1) {
        raster.pixel(offsetX + x, offsetY + cy - step, step === height ? MEADOW[4] ?? INK : MEADOW[3] ?? INK);
      }
    }
  }
}

function paintFlowers(
  raster: Raster,
  offsetX: number,
  offsetY: number,
  seed: number,
  petal: Rgba,
): void {
  for (let flower = 0; flower < 6; flower += 1) {
    const x = 6 + Math.floor(hash(flower, seed, 131) * (TERRAIN_TILE_WIDTH - 12));
    const y = 4 + Math.floor(hash(flower, seed, 133) * (TERRAIN_TILE_HEIGHT - 8));
    if (!insideDiamond(x, y, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT)) {
      continue;
    }
    if (hash(flower, seed, 135) > 0.55) {
      raster.pixel(offsetX + x, offsetY + y + 1, MEADOW[1] ?? INK);
      raster.pixel(offsetX + x, offsetY + y, withAlpha(petal, 230));
      raster.pixel(offsetX + x + 1, offsetY + y, withAlpha(petal, 180));
    } else {
      raster.pixel(offsetX + x, offsetY + y + 1, MEADOW[1] ?? INK);
      raster.pixel(offsetX + x, offsetY + y, withAlpha(color(0xf2e9c8), 255));
    }
  }
}

function paintPebbles(
  raster: Raster,
  offsetX: number,
  offsetY: number,
  seed: number,
  stones: number,
): void {
  for (let stone = 0; stone < stones; stone += 1) {
    const x = 5 + Math.floor(hash(stone, seed, 141) * (TERRAIN_TILE_WIDTH - 10));
    const y = 4 + Math.floor(hash(stone, seed, 143) * (TERRAIN_TILE_HEIGHT - 8));
    if (!insideDiamond(x, y, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT)) {
      continue;
    }
    raster.pixel(offsetX + x, offsetY + y, color(0x8b8f8b));
    raster.pixel(offsetX + x + 1, offsetY + y, color(0x6f736f));
    raster.pixel(offsetX + x, offsetY + y + 1, color(0x4b4f4b));
    if (hash(stone, seed, 147) > 0.6) {
      raster.pixel(offsetX + x + 1, offsetY + y + 1, color(0x565a56));
    }
  }
}

function paintCracks(
  raster: Raster,
  offsetX: number,
  offsetY: number,
  seed: number,
): void {
  for (let crack = 0; crack < 3; crack += 1) {
    let x = 6 + Math.floor(hash(crack, seed, 151) * (TERRAIN_TILE_WIDTH - 12));
    let y = 4 + Math.floor(hash(crack, seed, 153) * (TERRAIN_TILE_HEIGHT - 8));
    const steps = 6 + Math.floor(hash(crack, seed, 157) * 8);
    for (let step = 0; step < steps; step += 1) {
      if (insideDiamond(x, y, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT)) {
        raster.pixel(offsetX + x, offsetY + y, withAlpha(color(0x2a2e30), 190));
      }
      x += hash(step, crack + seed, 163) > 0.55 ? 1 : 0;
      y += 1;
    }
  }
}

function paintLeaves(
  raster: Raster,
  offsetX: number,
  offsetY: number,
  seed: number,
): void {
  for (let leaf = 0; leaf < 22; leaf += 1) {
    const x = 4 + Math.floor(hash(leaf, seed, 171) * (TERRAIN_TILE_WIDTH - 8));
    const y = 3 + Math.floor(hash(leaf, seed, 173) * (TERRAIN_TILE_HEIGHT - 6));
    if (!insideDiamond(x, y, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT)) {
      continue;
    }
    const tone = hash(leaf, seed, 177) > 0.5 ? color(0x6b5228) : color(0x4f3f22);
    raster.pixel(offsetX + x, offsetY + y, withAlpha(tone, 220));
    if (hash(leaf, seed, 179) > 0.7) {
      raster.pixel(offsetX + x + 1, offsetY + y, withAlpha(tone, 160));
    }
  }
}

function paintMushrooms(
  raster: Raster,
  offsetX: number,
  offsetY: number,
  seed: number,
): void {
  for (let mushroom = 0; mushroom < 3; mushroom += 1) {
    const x = 8 + Math.floor(hash(mushroom, seed, 181) * (TERRAIN_TILE_WIDTH - 16));
    const y = 8 + Math.floor(hash(mushroom, seed, 183) * (TERRAIN_TILE_HEIGHT - 10));
    if (!insideDiamond(x, y, TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT)) {
      continue;
    }
    raster.pixel(offsetX + x, offsetY + y, color(0xe8dcc0));
    raster.pixel(offsetX + x, offsetY + y + 1, color(0xb9ab8c));
    raster.pixel(offsetX + x + 1, offsetY + y, color(0xb5453a));
    raster.pixel(offsetX + x + 1, offsetY + y + 1, color(0x8d332b));
    if (hash(mushroom, seed, 187) > 0.5) {
      raster.pixel(offsetX + x - 1, offsetY + y, color(0xb5453a));
    }
  }
}

function groundCell(paint: (cell: Raster) => void): Raster {
  const cell = new Raster(TERRAIN_TILE_WIDTH, TERRAIN_TILE_HEIGHT);
  paint(cell);
  return cell;
}

/**
 * gids 1-8 keep their Alpha 0.4 meanings so the two older maps stay valid;
 * everything after is the richer Alpha 0.5 material set.
 */
export const TERRAIN_TILES: TerrainTile[] = [
  { gid: 1, kind: 'ground', name: 'grass', colors: [0x4f6d39, 0x415c31] },
  { gid: 2, kind: 'ground', name: 'grass_dark', colors: [0x3a5030, 0x2f4227] },
  { gid: 3, kind: 'ground', name: 'dirt', colors: [0x806244, 0x5f472f] },
  { gid: 4, kind: 'ground', name: 'stone', colors: [0x6d7176, 0x4e5257] },
  { gid: 5, kind: 'ground', name: 'water', colors: [0x27505c, 0x17313b] },
  { gid: 6, kind: 'ground', name: 'wall', colors: [0x4e5257, 0x5d6167], sprite: 'props:9' },
  { gid: 7, kind: 'deco', name: 'tree', colors: [0x2f4d22, 0x22371c], sprite: 'props:1' },
  { gid: 8, kind: 'deco', name: 'flowers', colors: [0x4f6d39, 0xa8a83f] },
  { gid: 9, kind: 'ground', name: 'grass_2', colors: [0x50693a, 0x415c31] },
  { gid: 10, kind: 'ground', name: 'grass_3', colors: [0x4a6636, 0x3d5730] },
  { gid: 11, kind: 'ground', name: 'grass_4', colors: [0x54703d, 0x456033] },
  { gid: 12, kind: 'ground', name: 'grass_dark_2', colors: [0x3a5030, 0x2b3d23] },
  { gid: 13, kind: 'ground', name: 'grass_dark_3', colors: [0x35492c, 0x28381f] },
  { gid: 14, kind: 'ground', name: 'dirt_2', colors: [0x7a5f40, 0x5c452f] },
  { gid: 15, kind: 'ground', name: 'dirt_3', colors: [0x846647, 0x634b32] },
  { gid: 16, kind: 'ground', name: 'dirt_4', colors: [0x765a3c, 0x59422c] },
  { gid: 17, kind: 'ground', name: 'dirt_dark', colors: [0x5c452f, 0x3d2d1f] },
  { gid: 18, kind: 'ground', name: 'dirt_dark_2', colors: [0x584129, 0x39291c] },
  { gid: 19, kind: 'ground', name: 'stone_2', colors: [0x6a6e73, 0x4c5054] },
  { gid: 20, kind: 'ground', name: 'stone_3', colors: [0x63676c, 0x464a4e] },
  { gid: 21, kind: 'ground', name: 'stone_dark', colors: [0x55595e, 0x3b3f43] },
  { gid: 22, kind: 'ground', name: 'stone_dark_2', colors: [0x4f5358, 0x363a3e] },
  { gid: 23, kind: 'ground', name: 'water_2', colors: [0x2a5560, 0x17313b] },
  { gid: 24, kind: 'ground', name: 'water_3', colors: [0x2d5a66, 0x1a3742] },
  { gid: 25, kind: 'ground', name: 'water_deep', colors: [0x1d3c46, 0x122733] },
  { gid: 26, kind: 'ground', name: 'water_deep_2', colors: [0x20414c, 0x142b34] },
  { gid: 27, kind: 'deco', name: 'edge_dirt_ne', colors: [0x806244, 0x5f472f] },
  { gid: 28, kind: 'deco', name: 'edge_dirt_nw', colors: [0x806244, 0x5f472f] },
  { gid: 29, kind: 'deco', name: 'edge_dirt_se', colors: [0x806244, 0x5f472f] },
  { gid: 30, kind: 'deco', name: 'edge_dirt_sw', colors: [0x806244, 0x5f472f] },
  { gid: 31, kind: 'deco', name: 'edge_grass_ne', colors: [0x4f6d39, 0x415c31] },
  { gid: 32, kind: 'deco', name: 'edge_grass_nw', colors: [0x4f6d39, 0x415c31] },
  { gid: 33, kind: 'deco', name: 'edge_grass_se', colors: [0x4f6d39, 0x415c31] },
  { gid: 34, kind: 'deco', name: 'edge_grass_sw', colors: [0x4f6d39, 0x415c31] },
  { gid: 35, kind: 'deco', name: 'shore_ne', colors: [0x8f8058, 0x9fc0bd] },
  { gid: 36, kind: 'deco', name: 'shore_nw', colors: [0x8f8058, 0x9fc0bd] },
  { gid: 37, kind: 'deco', name: 'shore_se', colors: [0x8f8058, 0x9fc0bd] },
  { gid: 38, kind: 'deco', name: 'shore_sw', colors: [0x8f8058, 0x9fc0bd] },
  { gid: 39, kind: 'deco', name: 'tufts', colors: [0x5f8143, 0x415c31] },
  { gid: 40, kind: 'deco', name: 'tufts_dry', colors: [0x818a52, 0x5f6639] },
  { gid: 41, kind: 'deco', name: 'flowers_white', colors: [0xf2e9c8, 0x4f6d39] },
  { gid: 42, kind: 'deco', name: 'pebbles', colors: [0x8b8f8b, 0x4b4f4b] },
  { gid: 43, kind: 'deco', name: 'pebbles_dark', colors: [0x6f736f, 0x3b3f43] },
  { gid: 44, kind: 'deco', name: 'cracks', colors: [0x2a2e30, 0x6d7176] },
  { gid: 45, kind: 'deco', name: 'leaves', colors: [0x6b5228, 0x4f3f22] },
  { gid: 46, kind: 'deco', name: 'leaves_dark', colors: [0x5a4622, 0x3f3119] },
  { gid: 47, kind: 'deco', name: 'mushrooms', colors: [0xb5453a, 0xe8dcc0] },
  { gid: 48, kind: 'ground', name: 'grass_dry', colors: [0x6f7644, 0x5f6639] },
  { gid: 49, kind: 'deco', name: 'tree_dark', colors: [0x2b4420, 0x1e3018], sprite: 'props:2' },
  { gid: 50, kind: 'deco', name: 'tree_pine', colors: [0x27401f, 0x1b2e16], sprite: 'props:3' },
  { gid: 51, kind: 'deco', name: 'tree_dead', colors: [0x4a3a28, 0x2f2418], sprite: 'props:4' },
  { gid: 52, kind: 'deco', name: 'bush', colors: [0x3c5f2c, 0x2c4420], sprite: 'props:5' },
  { gid: 53, kind: 'deco', name: 'rock', colors: [0x7e8287, 0x4e5257], sprite: 'props:6' },
  { gid: 54, kind: 'deco', name: 'stump', colors: [0x5a4028, 0x8a6a44], sprite: 'props:7' },
  { gid: 55, kind: 'deco', name: 'pillar', colors: [0x7e8287, 0x4e5257], sprite: 'props:8' },
  { gid: 56, kind: 'deco', name: 'fence', colors: [0x5a4028, 0x3f2d1c], sprite: 'props:10' },
  { gid: 57, kind: 'deco', name: 'torch', colors: [0xf0a848, 0x5a4028], sprite: 'props:11' },
  { gid: 58, kind: 'deco', name: 'signpost', colors: [0x7a5c3a, 0x4a3624], sprite: 'props:12' },
  { gid: 59, kind: 'deco', name: 'tree_oak_2', colors: [0x203516, 0x0f180a], sprite: 'props:13' },
  { gid: 60, kind: 'deco', name: 'tree_dark_2', colors: [0x1a2a12, 0x0c1508], sprite: 'props:14' },
  { gid: 61, kind: 'deco', name: 'house_red', colors: [0x9c4f3b, 0x14120e], sprite: 'structures:1' },
  { gid: 62, kind: 'deco', name: 'house_blue', colors: [0x557a92, 0x14120e], sprite: 'structures:2' },
  { gid: 63, kind: 'deco', name: 'shop', colors: [0xa8443a, 0x14120e], sprite: 'structures:3' },
  { gid: 64, kind: 'deco', name: 'tower', colors: [0x878c91, 0x474b4f], sprite: 'structures:4' },
  { gid: 65, kind: 'deco', name: 'well', colors: [0x878c91, 0x16282e], sprite: 'structures:5' },
  { gid: 66, kind: 'deco', name: 'gate', colors: [0x878c91, 0x14120e], sprite: 'structures:6' },
];

export const TERRAIN_TILE_COUNT = TERRAIN_TILES.length;
export const TERRAIN_ROWS = Math.ceil(TERRAIN_TILE_COUNT / TERRAIN_COLUMNS);

function paintTile(tile: TerrainTile): Raster {
  const seed = tile.gid * 977;
  switch (tile.gid) {
    case 1:
      return groundCell((cell) => paintGrass(cell, 0, 0, seed, MEADOW, 6));
    case 2:
    case 12:
    case 13:
      return groundCell((cell) => paintGrass(cell, 0, 0, seed, FOREST_FLOOR, 4));
    case 9:
      return groundCell((cell) => paintGrass(cell, 0, 0, seed, MEADOW, 6, color(0x6f6a30), 0.0));
    case 10:
      return groundCell((cell) => paintGrass(cell, 0, 0, seed, MEADOW, 5, color(0x2f4a3a), 0.0));
    case 11:
      return groundCell((cell) => paintGrass(cell, 0, 0, seed, MEADOW, 7, color(0x7e9440), 0.0));
    case 48:
      return groundCell((cell) => paintGrass(cell, 0, 0, seed, DRY_GRASS, 5));
    case 3:
    case 14:
    case 15:
    case 16:
      return groundCell((cell) => paintDirt(cell, 0, 0, seed, DIRT, 5));
    case 17:
    case 18:
      return groundCell((cell) => paintDirt(cell, 0, 0, seed, DIRT_DARK, 4));
    case 4:
    case 19:
    case 20:
      return groundCell((cell) => paintStone(cell, 0, 0, seed, STONE, 3));
    case 21:
    case 22:
      return groundCell((cell) => paintStone(cell, 0, 0, seed, STONE_DARK, 3));
    case 5:
    case 23:
    case 24:
      return groundCell((cell) => paintWater(cell, 0, 0, seed, WATER, 4));
    case 25:
    case 26:
      return groundCell((cell) => paintWater(cell, 0, 0, seed, WATER_DEEP, 2));
    case 8:
      return groundCell((cell) => paintFlowers(cell, 0, 0, seed, color(0xa8a83f)));
    case 39:
      return groundCell((cell) => paintTufts(cell, 0, 0, seed, 3));
    case 40:
      return groundCell((cell) => paintTufts(cell, 0, 0, seed, 2));
    case 41:
      return groundCell((cell) => paintFlowers(cell, 0, 0, seed, color(0xeae2c4)));
    case 42:
      return groundCell((cell) => paintPebbles(cell, 0, 0, seed, 5));
    case 43:
      return groundCell((cell) => paintPebbles(cell, 0, 0, seed, 3));
    case 44:
      return groundCell((cell) => paintCracks(cell, 0, 0, seed));
    case 45:
      return groundCell((cell) => paintLeaves(cell, 0, 0, seed));
    case 46:
      return groundCell((cell) => paintLeaves(cell, 0, 0, seed + 11));
    case 47:
      return groundCell((cell) => paintMushrooms(cell, 0, 0, seed));
    case 27:
    case 28:
    case 29:
    case 30:
      return groundCell((cell) =>
        paintDirtEdge(cell, 0, 0, seed, EDGE_DIRECTIONS[tile.gid - 27] ?? 'ne'),
      );
    case 31:
    case 32:
    case 33:
    case 34:
      return groundCell((cell) =>
        paintGrassEdge(cell, 0, 0, seed, EDGE_DIRECTIONS[tile.gid - 31] ?? 'ne'),
      );
    case 35:
    case 36:
    case 37:
    case 38:
      return groundCell((cell) =>
        paintShore(cell, 0, 0, seed, EDGE_DIRECTIONS[tile.gid - 35] ?? 'ne'),
      );
    default:
      return groundCell((cell) => paintGrass(cell, 0, 0, seed, MEADOW, 5));
  }
}

export function paintTerrainAtlas(): Raster {
  const atlas = new Raster(
    TERRAIN_COLUMNS * TERRAIN_TILE_WIDTH,
    TERRAIN_ROWS * TERRAIN_TILE_HEIGHT,
  );
  for (const tile of TERRAIN_TILES) {
    if (tile.sprite !== undefined) {
      continue; // drawn from the props atlas at build time
    }
    const cell = paintTile(tile);
    const column = (tile.gid - 1) % TERRAIN_COLUMNS;
    const row = Math.floor((tile.gid - 1) / TERRAIN_COLUMNS);
    for (let y = 0; y < TERRAIN_TILE_HEIGHT; y += 1) {
      for (let x = 0; x < TERRAIN_TILE_WIDTH; x += 1) {
        const from = (y * TERRAIN_TILE_WIDTH + x) * 4;
        const alpha = cell.data[from + 3] ?? 0;
        if (alpha === 0) {
          continue;
        }
        const to = (
          (row * TERRAIN_TILE_HEIGHT + y) * atlas.width +
          column * TERRAIN_TILE_WIDTH +
          x
        ) * 4;
        atlas.data[to] = cell.data[from] ?? 0;
        atlas.data[to + 1] = cell.data[from + 1] ?? 0;
        atlas.data[to + 2] = cell.data[from + 2] ?? 0;
        atlas.data[to + 3] = alpha;
      }
    }
  }
  return atlas;
}
