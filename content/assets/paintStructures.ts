/**
 * Paints town buildings into their own atlas.
 *
 * Buildings are larger than props (192x256 vs 128x192), so they get their own
 * tileset rather than being squeezed into the prop grid. Each is anchored at
 * its front-centre so the client can drop it on a footprint tile and let the
 * normal feet-based depth sort handle occlusion.
 */
import { Raster, type Rgba } from './raster';
import {
  color,
  createMask,
  hash,
  maskRect,
  paintMasked,
  paintOutline,
  paintShadow,
  withAlpha,
} from './artKit';

export const STRUCTURE_COLUMNS = 3;
export const STRUCTURE_WIDTH = 192;
export const STRUCTURE_HEIGHT = 256;

export type StructureTile = { gid: number; name: string };

export const STRUCTURE_TILES: StructureTile[] = [
  { gid: 1, name: 'house_red' },
  { gid: 2, name: 'house_blue' },
  { gid: 3, name: 'shop' },
  { gid: 4, name: 'tower' },
  { gid: 5, name: 'well' },
  { gid: 6, name: 'gate' },
];

export const STRUCTURE_ROWS = Math.ceil(STRUCTURE_TILES.length / STRUCTURE_COLUMNS);

const INK = color(0x14120e);
const PLASTER = color(0x9c8a68);
const PLASTER_LIGHT = color(0xaf9d79);
const PLASTER_DARK = color(0x7f6f52);
const TIMBER = color(0x4a3320);
const TIMBER_LIGHT = color(0x604430);
const STONE = color(0x6b7075);
const STONE_LIGHT = color(0x878c91);
const STONE_DARK = color(0x474b4f);
const DOOR = color(0x2e2114);
const WINDOW = color(0x2a2016);
const GLOW = color(0xd9a453);

type RoofPalette = { ridge: Rgba; lit: Rgba; shade: Rgba; edge: Rgba };

const ROOF_RED: RoofPalette = {
  ridge: color(0x8a4132),
  lit: color(0x9c4f3b),
  shade: color(0x6f2f26),
  edge: color(0x4f1f1a),
};

const ROOF_BLUE: RoofPalette = {
  ridge: color(0x47677f),
  lit: color(0x557a92),
  shade: color(0x334f63),
  edge: color(0x243a4a),
};

function paintHouse(cell: Raster, roof: RoofPalette, seed: number, shop: boolean): void {
  const mask = createMask(STRUCTURE_WIDTH, STRUCTURE_HEIGHT);
  const cx = STRUCTURE_WIDTH / 2;
  const baseY = 248;
  const wallTop = 150;
  const wallLeft = 28;
  const wallRight = 164;

  paintShadow(cell, cx + 6, baseY - 2, 84, 14, 120);

  // Foundation.
  for (let y = baseY - 16; y <= baseY; y += 1) {
    for (let x = wallLeft - 4; x <= wallRight + 16; x += 1) {
      maskRect(mask, x, y, 1, 1);
      const course = Math.floor((y - (baseY - 16)) / 6) % 2;
      cell.pixel(x, y, (x + course * 8) % 16 < 2 ? STONE_DARK : y < baseY - 8 ? STONE : STONE_DARK);
    }
  }

  // Front wall.
  for (let y = wallTop; y < baseY - 16; y += 1) {
    for (let x = wallLeft; x <= wallRight; x += 1) {
      maskRect(mask, x, y, 1, 1);
      const grain = hash(Math.floor(x / 6), Math.floor(y / 6), seed);
      cell.pixel(x, y, grain > 0.75 ? PLASTER_LIGHT : grain > 0.3 ? PLASTER : PLASTER_DARK);
    }
  }
  // Timber frame.
  for (const beamX of [wallLeft, wallLeft + 34, wallRight - 34, wallRight]) {
    for (let y = wallTop; y < baseY - 16; y += 1) {
      for (let offset = 0; offset < 4; offset += 1) {
        maskRect(mask, beamX + offset, y, 1, 1);
        cell.pixel(beamX + offset, y, offset === 0 ? TIMBER_LIGHT : TIMBER);
      }
    }
  }
  for (const beamY of [wallTop, wallTop + 26, baseY - 40]) {
    for (let x = wallLeft; x <= wallRight; x += 1) {
      for (let offset = 0; offset < 4; offset += 1) {
        maskRect(mask, x, beamY + offset, 1, 1);
        cell.pixel(x, beamY + offset, offset === 0 ? TIMBER_LIGHT : TIMBER);
      }
    }
  }

  // Side wall (right) for depth.
  for (let y = wallTop + 6; y < baseY - 10; y += 1) {
    for (let x = wallRight + 1; x <= wallRight + 22; x += 1) {
      maskRect(mask, x, y, 1, 1);
      cell.pixel(x, y, x > wallRight + 16 ? STONE_DARK : PLASTER_DARK);
    }
  }

  // Door.
  const doorX = shop ? cx - 50 : cx - 16;
  for (let y = baseY - 60; y < baseY - 16; y += 1) {
    for (let x = doorX; x < doorX + 32; x += 1) {
      maskRect(mask, x, y, 1, 1);
      const plank = (x - doorX) % 8 < 1;
      cell.pixel(x, y, plank ? color(0x1f160d) : DOOR);
    }
  }
  for (let x = doorX - 3; x < doorX + 35; x += 1) {
    for (let y = baseY - 64; y < baseY - 60; y += 1) {
      maskRect(mask, x, y, 1, 1);
      cell.pixel(x, y, TIMBER_LIGHT);
    }
  }

  // Windows, warm-lit, with shutters.
  const windows: Array<[number, number]> = shop
    ? [[cx + 12, wallTop + 34], [cx + 48, wallTop + 34]]
    : [[wallLeft + 44, wallTop + 34], [wallRight - 44, wallTop + 34]];
  for (const [windowX, windowY] of windows) {
    for (let y = windowY; y < windowY + 22; y += 1) {
      for (let x = windowX - 12; x < windowX + 12; x += 1) {
        maskRect(mask, x, y, 1, 1);
        const frame = (x - windowX + 12) % 8 < 1 || (y - windowY) % 8 < 1;
        cell.pixel(x, y, frame ? TIMBER : WINDOW);
      }
    }
    for (let y = windowY + 2; y < windowY + 20; y += 1) {
      for (let x = windowX - 9; x < windowX + 9; x += 1) {
        maskRect(mask, x, y, 1, 1);
        cell.pixel(x, y, hash(x, y, seed + 3) > 0.5 ? GLOW : withAlpha(GLOW, 190));
      }
    }
  }

  // Roof: eave overhangs the walls, ridge above the centre.
  const eaveY = wallTop + 2;
  const ridgeY = 78;
  const eaveHalf = 88;
  const ridgeHalf = 34;
  for (let y = ridgeY; y <= eaveY; y += 1) {
    const t = (y - ridgeY) / (eaveY - ridgeY);
    const half = Math.round(ridgeHalf + (eaveHalf - ridgeHalf) * t);
    for (let x = Math.round(cx - half); x <= Math.round(cx + half); x += 1) {
      maskRect(mask, x, y, 1, 1);
      const nx = (x - cx) / Math.max(1, half);
      // Tile courses down the slope.
      const course = Math.floor((y - ridgeY) / 9);
      const seam = (y - ridgeY) % 9 < 1;
      const vertical = Math.abs(((x - cx) + course * 7) % 16) < 1;
      if (seam || vertical) {
        cell.pixel(x, y, roof.edge);
      } else if (nx < -0.15) {
        cell.pixel(x, y, roof.lit);
      } else if (nx > 0.35) {
        cell.pixel(x, y, roof.shade);
      } else {
        cell.pixel(x, y, roof.ridge);
      }
    }
  }
  // Ridge cap.
  for (let x = cx - ridgeHalf - 2; x <= cx + ridgeHalf + 2; x += 1) {
    for (let y = ridgeY - 4; y <= ridgeY + 3; y += 1) {
      maskRect(mask, x, y, 1, 1);
      cell.pixel(x, y, y <= ridgeY - 2 ? roof.lit : roof.edge);
    }
  }

  if (shop) {
    // Striped awning and hanging sign.
    for (let y = wallTop + 6; y < wallTop + 26; y += 1) {
      for (let x = wallLeft - 6; x <= wallRight + 10; x += 1) {
        maskRect(mask, x, y, 1, 1);
        const stripe = Math.floor((x - wallLeft + 6) / 10) % 2 === 0;
        cell.pixel(x, y, stripe ? color(0xa8443a) : color(0xd8c9a8));
      }
    }
    for (let y = wallTop + 26; y < wallTop + 32; y += 1) {
      for (let x = wallLeft - 6; x <= wallRight + 10; x += 1) {
        maskRect(mask, x, y, 1, 1);
        if ((x - wallLeft + 6) % 10 < 4) {
          cell.pixel(x, y, color(0x7d322a));
        }
      }
    }
    for (let y = wallTop + 40; y < wallTop + 72; y += 1) {
      for (let x = cx + 28; x <= cx + 74; x += 1) {
        maskRect(mask, x, y, 1, 1);
        cell.pixel(x, y, (x + y) % 12 < 2 ? TIMBER : color(0x6a4a2c));
      }
    }
    for (let x = cx + 34; x <= cx + 66; x += 1) {
      for (let y = wallTop + 48; y < wallTop + 56; y += 1) {
        cell.pixel(x, y, color(0x33230f));
      }
    }
  }

  paintOutline(cell, mask, INK);
}

function paintTower(cell: Raster, seed: number): void {
  const mask = createMask(STRUCTURE_WIDTH, STRUCTURE_HEIGHT);
  const cx = STRUCTURE_WIDTH / 2;
  const baseY = 248;
  paintShadow(cell, cx + 4, baseY - 2, 56, 12, 120);

  for (let y = 70; y <= baseY; y += 1) {
    for (let x = cx - 44; x <= cx + 44; x += 1) {
      maskRect(mask, x, y, 1, 1);
      const nx = (x - cx) / 44;
      if (y > 226) {
        cell.pixel(x, y, STONE_DARK);
        continue;
      }
      const course = Math.floor((y - 70) / 12);
      const mortar = (y - 70) % 12 < 1 || ((x + course * 9) % 18 < 1);
      if (mortar) {
        cell.pixel(x, y, STONE_DARK);
      } else {
        cell.pixel(x, y, nx < -0.2 ? STONE_LIGHT : nx > 0.45 ? STONE_DARK : STONE);
      }
    }
  }
  // Arrow slits.
  for (const slitX of [cx - 18, cx + 12]) {
    for (let y = 130; y < 156; y += 1) {
      for (let x = slitX; x < slitX + 8; x += 1) {
        maskRect(mask, x, y, 1, 1);
        cell.pixel(x, y, color(0x1a1c1e));
      }
    }
  }
  // Crenellations.
  for (let x = cx - 48; x <= cx + 48; x += 1) {
    const block = Math.floor((x - (cx - 48)) / 12) % 2 === 0;
    const top = block ? 58 : 66;
    for (let y = top; y < 70; y += 1) {
      maskRect(mask, x, y, 1, 1);
      cell.pixel(x, y, block ? STONE_LIGHT : STONE);
    }
  }
  paintMasked(cell, mask, 0, 0, (x, y) => {
    if (y > 200 && hash(x, y, seed) > 0.94) return color(0x44562f);
    return null;
  });
  paintOutline(cell, mask, INK);
}

function paintWell(cell: Raster, seed: number): void {
  const mask = createMask(STRUCTURE_WIDTH, STRUCTURE_HEIGHT);
  const cx = STRUCTURE_WIDTH / 2;
  const cy = 226;
  paintShadow(cell, cx, cy + 16, 44, 10, 110);
  // Stone ring.
  for (let y = cy - 22; y <= cy + 18; y += 1) {
    for (let x = cx - 42; x <= cx + 42; x += 1) {
      const nx = (x - cx) / 42;
      const ny = (y - cy) / 22;
      if (nx * nx + ny * ny > 1) continue;
      if (nx * nx + ny * ny < 0.42) continue;
      maskRect(mask, x, y, 1, 1);
      const grain = hash(Math.floor(x / 8), Math.floor(y / 6), seed);
      cell.pixel(x, y, ny < -0.2 ? STONE_LIGHT : grain > 0.5 ? STONE : STONE_DARK);
    }
  }
  // Water inside.
  for (let y = cy - 10; y <= cy + 8; y += 1) {
    for (let x = cx - 26; x <= cx + 26; x += 1) {
      const nx = (x - cx) / 26;
      const ny = (y - cy) / 12;
      if (nx * nx + ny * ny > 1) continue;
      cell.pixel(x, y, color(0x16282e));
      maskRect(mask, x, y, 1, 1);
    }
  }
  // Posts and roof.
  for (const postX of [cx - 30, cx + 30]) {
    for (let y = 140; y <= cy - 8; y += 1) {
      for (let x = postX - 3; x <= postX + 3; x += 1) {
        maskRect(mask, x, y, 1, 1);
        cell.pixel(x, y, x < postX ? TIMBER_LIGHT : TIMBER);
      }
    }
  }
  for (let y = 120; y < 148; y += 1) {
    const t = (y - 120) / 28;
    const half = Math.round(18 + t * 26);
    for (let x = cx - half; x <= cx + half; x += 1) {
      maskRect(mask, x, y, 1, 1);
      if ((y - 120) % 6 < 1) {
        cell.pixel(x, y, ROOF_RED.edge);
      } else if (x < cx - 4) {
        cell.pixel(x, y, ROOF_RED.lit);
      } else if (x > cx + 4) {
        cell.pixel(x, y, ROOF_RED.shade);
      } else {
        cell.pixel(x, y, ROOF_RED.ridge);
      }
    }
  }
  // Eave board under the little roof.
  for (let x = cx - 44; x <= cx + 44; x += 1) {
    maskRect(mask, x, 148, 1, 2);
    cell.pixel(x, 148, TIMBER_LIGHT);
    cell.pixel(x, 149, TIMBER);
  }
  paintOutline(cell, mask, INK);
}

function paintGate(cell: Raster): void {
  const mask = createMask(STRUCTURE_WIDTH, STRUCTURE_HEIGHT);
  const cx = STRUCTURE_WIDTH / 2;
  const baseY = 248;
  paintShadow(cell, cx, baseY - 2, 80, 12, 110);
  for (let side = -1; side <= 1; side += 2) {
    for (let y = 96; y <= baseY; y += 1) {
      for (let x = cx + side * 56 - 18; x <= cx + side * 56 + 18; x += 1) {
        maskRect(mask, x, y, 1, 1);
        const course = Math.floor((y - 96) / 12);
        const mortar = (y - 96) % 12 < 1 || (x + course * 7) % 16 < 1;
        if (mortar) cell.pixel(x, y, STONE_DARK);
        else cell.pixel(x, y, side < 0 || x < cx ? STONE_LIGHT : STONE);
      }
    }
  }
  // Arch.
  for (let y = 96; y <= 150; y += 1) {
    for (let x = cx - 40; x <= cx + 40; x += 1) {
      const nx = (x - cx) / 40;
      const ny = (y - 150) / 54;
      if (nx * nx + ny * ny > 1) continue;
      if (nx * nx + ny * ny < 0.72) continue;
      maskRect(mask, x, y, 1, 1);
      cell.pixel(x, y, nx < -0.2 ? STONE_LIGHT : STONE);
    }
  }
  // Wooden doors.
  for (let y = 150; y < baseY - 8; y += 1) {
    for (let x = cx - 32; x <= cx + 32; x += 1) {
      maskRect(mask, x, y, 1, 1);
      const plank = (x + 64) % 12 < 1;
      cell.pixel(x, y, plank ? color(0x1c130b) : x < cx ? color(0x4a3320) : color(0x3a2718));
    }
  }
  paintOutline(cell, mask, INK);
}

const PAINTERS: Record<string, (cell: Raster, seed: number) => void> = {
  house_red: (cell, seed) => paintHouse(cell, ROOF_RED, seed, false),
  house_blue: (cell, seed) => paintHouse(cell, ROOF_BLUE, seed + 71, false),
  shop: (cell, seed) => paintHouse(cell, ROOF_RED, seed + 149, true),
  tower: (cell, seed) => paintTower(cell, seed),
  well: (cell, seed) => paintWell(cell, seed),
  gate: (cell) => paintGate(cell),
};

export function paintStructuresAtlas(): Raster {
  const atlas = new Raster(
    STRUCTURE_COLUMNS * STRUCTURE_WIDTH,
    STRUCTURE_ROWS * STRUCTURE_HEIGHT,
  );
  for (const structure of STRUCTURE_TILES) {
    const cell = new Raster(STRUCTURE_WIDTH, STRUCTURE_HEIGHT);
    PAINTERS[structure.name]?.(cell, structure.gid * 733);
    const column = (structure.gid - 1) % STRUCTURE_COLUMNS;
    const row = Math.floor((structure.gid - 1) / STRUCTURE_COLUMNS);
    for (let y = 0; y < STRUCTURE_HEIGHT; y += 1) {
      for (let x = 0; x < STRUCTURE_WIDTH; x += 1) {
        const from = (y * STRUCTURE_WIDTH + x) * 4;
        const alpha = cell.data[from + 3] ?? 0;
        if (alpha === 0) continue;
        const to = ((row * STRUCTURE_HEIGHT + y) * atlas.width + column * STRUCTURE_WIDTH + x) * 4;
        atlas.data[to] = cell.data[from] ?? 0;
        atlas.data[to + 1] = cell.data[from + 1] ?? 0;
        atlas.data[to + 2] = cell.data[from + 2] ?? 0;
        atlas.data[to + 3] = alpha;
      }
    }
  }
  return atlas;
}
