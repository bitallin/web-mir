/**
 * Paints the scene props: trees, bushes, rocks, ruins, walls, fences, torches.
 *
 * Props carry the game's silhouette language, so they are painted rather than
 * rendered: a hard dark outline, three value bands and one light direction are
 * what make a 64x96 character read against a 64x32 tile at 1x.
 */
import { Raster, type Rgba } from './raster';
import {
  color,
  createMask,
  hash,
  maskEllipse,
  maskRect,
  mixColor,
  paintMasked,
  paintOutline,
  paintShadow,
  withAlpha,
  type Mask,
} from './artKit';

export const PROP_COLUMNS = 6;
export const PROP_WIDTH = 128;
export const PROP_HEIGHT = 192;

export type PropTile = {
  gid: number;
  name: string;
};

export const PROP_TILES: PropTile[] = [
  { gid: 1, name: 'tree_oak' },
  { gid: 2, name: 'tree_dark' },
  { gid: 3, name: 'tree_pine' },
  { gid: 4, name: 'tree_dead' },
  { gid: 5, name: 'bush' },
  { gid: 6, name: 'rock' },
  { gid: 7, name: 'stump' },
  { gid: 8, name: 'pillar' },
  { gid: 9, name: 'wall' },
  { gid: 10, name: 'fence' },
  { gid: 11, name: 'torch' },
  { gid: 12, name: 'signpost' },
  { gid: 13, name: 'tree_oak_2' },
  { gid: 14, name: 'tree_dark_2' },
];

export const PROP_ROWS = Math.ceil(PROP_TILES.length / PROP_COLUMNS);

const INK = color(0x14180f);
const TRUNK = [color(0x402e1e), color(0x523b27), color(0x654a30), color(0x7a5d3e)] as const;
const STONE_LIGHT = color(0x8b8f94);
const STONE_MID = color(0x6b7075);
const STONE_DARK = color(0x4d5257);
const STONE_SHADE = color(0x3a3e42);
const MOSS = color(0x44562f);

type CanopyPalette = {
  outline: Rgba;
  dark: Rgba;
  body: Rgba;
  light: Rgba;
  rim: Rgba;
};

const OAK: CanopyPalette = {
  outline: color(0x0f180a),
  dark: color(0x18280f),
  body: color(0x203516),
  light: color(0x283f1b),
  rim: color(0x2f4a20),
};

const DARK_TREE: CanopyPalette = {
  outline: color(0x0c1508),
  dark: color(0x131f0c),
  body: color(0x1a2a12),
  light: color(0x223618),
  rim: color(0x2b4520),
};

const PINE: CanopyPalette = {
  outline: color(0x0b1307),
  dark: color(0x13210e),
  body: color(0x1a2c13),
  light: color(0x223717),
  rim: color(0x2b451d),
};

/**
 * Paints a whole crown.
 *
 * The union is filled once and lit once: individual lobes only add a subtle
 * seam, so the canopy reads as one leafy mass with a single light direction
 * instead of a pile of shaded spheres.
 */
function paintCanopy(
  cell: Raster,
  mask: Mask,
  lobes: ReadonlyArray<readonly [number, number, number, number]>,
  palette: CanopyPalette,
  seed: number,
): void {
  paintMasked(cell, mask, 0, 0, () => palette.dark);
  const ordered = [...lobes].sort((a, b) => a[1] - b[1]);
  ordered.forEach(([cx, cy, rx, ry], index) => {
    paintMasked(cell, mask, 0, 0, (x, y) => {
      const nx = (x - cx) / (rx + 0.5);
      const ny = (y - cy) / (ry + 0.5);
      const distance = Math.hypot(nx, ny);
      if (distance > 1.02) {
        return null;
      }
      if (distance > 0.9) {
        return palette.outline;
      }
      const grain = hash(x, y, seed + index * 31);
      return grain > 0.86 ? palette.light : palette.body;
    });
  });

  // One global light pass from the upper left, plus a darker underside.
  let left = PROP_WIDTH;
  let right = 0;
  let top = PROP_HEIGHT;
  let bottom = 0;
  for (let y = 0; y < PROP_HEIGHT; y += 1) {
    for (let x = 0; x < PROP_WIDTH; x += 1) {
      if (mask.filled[y * PROP_WIDTH + x] === 1) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  const cx = (left + right) / 2;
  const cy = (top + bottom) / 2;
  const rx = Math.max(1, (right - left) / 2);
  const ry = Math.max(1, (bottom - top) / 2);

  paintMasked(cell, mask, 0, 0, (x, y) => {
    const nx = (x - cx) / rx;
    const ny = (y - cy) / ry;
    const grain = hash(x, y, seed + 77);
    // Diagonal light from the upper left; grain dithers the terminator so the
    // crown never shows a straight light/dark seam.
    const score = -nx * 0.72 - ny * 0.82 + (grain - 0.5) * 0.55;
    if (score > 0.52) {
      return palette.rim;
    }
    if (score > 0.16) {
      return palette.light;
    }
    if (score < -0.5) {
      return palette.dark;
    }
    return null;
  });

  // Sparse leaf glints keep the mass from going flat.
  paintMasked(cell, mask, 0, 0, (x, y) => {
    return hash(Math.floor(x / 2), Math.floor(y / 2), seed + 91) > 0.985 ? palette.light : null;
  });
  paintOutline(cell, mask, INK);
}

function paintTrunk(
  raster: Raster,
  mask: Mask,
  baseX: number,
  baseY: number,
  topX: number,
  topY: number,
  width: number,
): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(topX - baseX, topY - baseY)));
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const x = Math.round(baseX + (topX - baseX) * t);
    const y = Math.round(baseY + (topY - baseY) * t);
    const halfWidth = Math.max(1, Math.round((width / 2) * (1 - t * 0.35)));
    for (let offset = -halfWidth; offset <= halfWidth; offset += 1) {
      const nx = offset / halfWidth;
      const tone =
        nx < -0.4 ? TRUNK[3] : nx < 0.2 ? TRUNK[2] : nx < 0.7 ? TRUNK[1] : TRUNK[0];
      raster.pixel(x + offset, y, tone ?? INK);
      maskRect(mask, x + offset, y, 1, 1);
    }
  }
}

function canopyMask(circles: Array<[number, number, number, number]>): Mask {
  const mask = createMask(PROP_WIDTH, PROP_HEIGHT);
  for (const [cx, cy, rx, ry] of circles) {
    maskEllipse(mask, cx, cy, rx, ry);
  }
  return mask;
}

function paintTree(
  cell: Raster,
  palette: CanopyPalette,
  seed: number,
  variant: 'oak' | 'dark' | 'oak2' | 'dark2',
): void {
  const circles: Array<[number, number, number, number]> =
    variant === 'oak'
      ? [
          [64, 70, 40, 32],
          [40, 84, 24, 20],
          [88, 84, 24, 20],
          [52, 50, 24, 20],
          [78, 52, 22, 18],
          [64, 42, 20, 16],
          [36, 64, 18, 15],
          [92, 66, 18, 15],
        ]
      : variant === 'oak2'
        ? [
            [60, 74, 42, 30],
            [86, 64, 22, 18],
            [40, 62, 20, 16],
            [70, 46, 24, 18],
            [52, 44, 16, 13],
            [92, 84, 16, 13],
            [34, 86, 16, 13],
          ]
        : variant === 'dark2'
          ? [
              [68, 70, 40, 33],
              [46, 56, 22, 18],
              [90, 62, 20, 16],
              [60, 42, 20, 16],
              [30, 76, 16, 13],
            ]
          : [
              [64, 66, 44, 36],
              [44, 88, 24, 20],
              [86, 88, 24, 20],
              [46, 50, 22, 18],
              [82, 50, 22, 18],
              [64, 36, 22, 17],
            ];
  const scaleX = 0.92;
  const scaleY = 0.76;
  const scaled = circles.map(
    ([cx, cy, rx, ry]) => [64 + (cx - 64) * scaleX, 184 - (184 - cy) * scaleY, rx * scaleX, ry * scaleY] as [number, number, number, number],
  );
  const mask = canopyMask(scaled);
  paintShadow(cell, 70, 184, 31, 9, 110);
  paintTrunk(cell, mask, 64, 184, 63, 184 - (184 - 96) * scaleY, 12);
  paintCanopy(cell, mask, scaled, palette, seed);
}

function paintPineTree(cell: Raster, seed: number): void {
  const mask = createMask(PROP_WIDTH, PROP_HEIGHT);
  paintShadow(cell, 70, 184, 26, 8, 100);
  paintTrunk(cell, mask, 64, 184, 64, 132, 9);
  const tiers: Array<[number, number, number, number]> = [
    [62, 142, 34, 13],
    [66, 126, 29, 12],
    [60, 111, 24, 11],
    [65, 97, 19, 10],
    [63, 84, 14, 9],
  ];
  for (let index = 0; index < tiers.length; index += 1) {
    const tier = tiers[index];
    if (tier === undefined) continue;
    const [cx, cy, rx, ry] = tier;
    const tierMask = createMask(PROP_WIDTH, PROP_HEIGHT);
    // Sawtooth lower edge: branches stick out at slightly different lengths,
    // which is what keeps a painted pine from reading as a stacked triangle.
    for (let y = cy - ry; y <= cy + ry; y += 1) {
      const t = (y - (cy - ry)) / (ry * 2);
      const spike = 0.82 + hash(Math.floor(y / 2), index, seed) * 0.34;
      const halfWidth = Math.round(rx * Math.min(1, t * 2.0) * spike);
      for (let x = cx - halfWidth; x <= cx + halfWidth; x += 1) {
        if (x < 0 || y < 0 || x >= PROP_WIDTH || y >= PROP_HEIGHT) continue;
        tierMask.filled[y * PROP_WIDTH + x] = 1;
        mask.filled[y * PROP_WIDTH + x] = 1;
      }
    }
    paintMasked(cell, tierMask, 0, 0, (x, y) => {
      const nx = (x - cx) / rx;
      const grain = hash(x, y, seed + index * 17);
      if (nx > 0.5) return PINE.dark;
      if (nx < -0.2 && grain > 0.35) return PINE.light;
      if (grain < 0.07) return PINE.dark;
      return PINE.body;
    });
    // Needle shadow under each tier.
    for (let x = cx - rx; x <= cx + rx; x += 1) {
      const y = cy + ry;
      if (x < 0 || y < 0 || x >= PROP_WIDTH || y >= PROP_HEIGHT) continue;
      if (tierMask.filled[y * PROP_WIDTH + x] === 1) {
        cell.pixel(x, y, PINE.outline);
      }
    }
  }
  paintOutline(cell, mask, INK);
}

function paintDeadTree(cell: Raster): void {
  const mask = createMask(PROP_WIDTH, PROP_HEIGHT);
  paintShadow(cell, 70, 184, 26, 8, 80);
  const branch = (x0: number, y0: number, x1: number, y1: number, width: number): void => {
    const steps = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0)));
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const x = Math.round(x0 + (x1 - x0) * t);
      const y = Math.round(y0 + (y1 - y0) * t);
      for (let offset = -Math.floor(width / 2); offset <= Math.ceil(width / 2); offset += 1) {
        cell.pixel(x + offset, y, offset <= 0 ? TRUNK[2] ?? INK : TRUNK[0] ?? INK);
        maskRect(mask, x + offset, y, 1, 1);
      }
    }
  };
  branch(64, 184, 62, 100, 12);
  branch(62, 130, 40, 96, 6);
  branch(63, 118, 88, 78, 6);
  branch(40, 96, 30, 66, 4);
  branch(88, 78, 100, 52, 4);
  branch(62, 102, 56, 62, 5);
  branch(56, 62, 44, 40, 3);
  branch(56, 64, 70, 34, 3);
  paintOutline(cell, mask, INK);
}

function paintBush(cell: Raster, seed: number): void {
  const circles: Array<[number, number, number, number]> = [
    [56, 170, 20, 14],
    [76, 172, 18, 13],
    [66, 156, 18, 13],
    [48, 162, 13, 10],
    [84, 160, 12, 10],
  ];
  const mask = canopyMask(circles);
  paintShadow(cell, 70, 184, 26, 7, 90);
  paintCanopy(cell, mask, circles, OAK, seed);
}

function paintRock(cell: Raster, seed: number): void {
  const mask = createMask(PROP_WIDTH, PROP_HEIGHT);
  maskEllipse(mask, 64, 162, 42, 24);
  maskEllipse(mask, 50, 146, 26, 19);
  maskEllipse(mask, 84, 150, 24, 17);
  paintShadow(cell, 72, 184, 38, 8, 100);

  // Faceted boulder: flat polygonal planes rather than pixel noise. Each
  // facet takes one tone; the boundaries between them carry the form.
  const facets: Array<[number, number, Rgba]> = [
    [44, 136, STONE_LIGHT],
    [66, 138, STONE_MID],
    [88, 146, STONE_DARK],
    [54, 160, STONE_MID],
    [78, 168, STONE_SHADE],
    [34, 158, STONE_DARK],
  ];
  paintMasked(cell, mask, 0, 0, (x, y) => {
    let best = 0;
    let bestDistance = Infinity;
    for (let index = 0; index < facets.length; index += 1) {
      const facet = facets[index];
      if (facet === undefined) continue;
      const distance = (x - facet[0]) ** 2 + (y - facet[1]) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    }
    const tone = facets[best]?.[2] ?? STONE_MID;
    // 1px darker seam between facets.
    for (const facet of facets) {
      const other = facets[best];
      if (other === undefined) continue;
      void facet;
    }
    const g = hash(Math.floor(x / 3), Math.floor(y / 3), seed);
    return g > 0.93 ? mixColor(tone, color(0xffffff), 0.12) : tone;
  });
  // Seams: darken pixels on a facet boundary.
  const facetAt = (x: number, y: number): number => {
    let best = 0;
    let bestDistance = Infinity;
    for (let index = 0; index < facets.length; index += 1) {
      const facet = facets[index];
      if (facet === undefined) continue;
      const distance = (x - facet[0]) ** 2 + (y - facet[1]) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    }
    return best;
  };
  for (let y = 0; y < PROP_HEIGHT; y += 1) {
    for (let x = 0; x < PROP_WIDTH; x += 1) {
      if (mask.filled[y * PROP_WIDTH + x] !== 1) continue;
      const here = facetAt(x, y);
      if (facetAt(x + 1, y) !== here || facetAt(x, y + 1) !== here) {
        cell.pixel(x, y, withAlpha(STONE_SHADE, 200));
      }
    }
  }
  paintMasked(cell, mask, 0, 0, (x, y) => {
    if (y > 150 && hash(x, y, seed + 3) > 0.94) return MOSS;
    return null;
  });
  paintOutline(cell, mask, INK);
}

function paintStump(cell: Raster, seed: number): void {
  const mask = createMask(PROP_WIDTH, PROP_HEIGHT);
  for (let y = 148; y <= 178; y += 1) {
    const t = (y - 148) / 30;
    const halfWidth = Math.round(13 + t * 4);
    for (let x = 64 - halfWidth; x <= 64 + halfWidth; x += 1) {
      maskRect(mask, x, y, 1, 1);
      const nx = (x - 64) / halfWidth;
      cell.pixel(x, y, nx < -0.3 ? TRUNK[3] ?? INK : nx < 0.4 ? TRUNK[1] ?? INK : TRUNK[0] ?? INK);
    }
  }
  paintShadow(cell, 70, 182, 24, 6, 90);
  // Cut top with growth rings.
  for (let y = 144; y <= 152; y += 1) {
    for (let x = 48; x <= 80; x += 1) {
      const nx = (x - 64) / 16;
      const ny = (y - 148) / 5;
      if (nx * nx + ny * ny > 1) continue;
      maskRect(mask, x, y, 1, 1);
      const ring = Math.round(Math.hypot(nx, ny) * 3) % 2 === 0;
      cell.pixel(x, y, ring ? color(0x8a6a44) : color(0x6f5438));
    }
  }
  paintMasked(cell, mask, 0, 0, (x, y) => {
    if (hash(x, y, seed) > 0.97) return MOSS;
    return null;
  });
  paintOutline(cell, mask, INK);
}

function paintPillar(cell: Raster, seed: number): void {
  const mask = createMask(PROP_WIDTH, PROP_HEIGHT);
  // Broken column: a lit left face, a shaded right face, chipped capital.
  for (let y = 78; y <= 178; y += 1) {
    for (let x = 50; x <= 78; x += 1) {
      maskRect(mask, x, y, 1, 1);
      const nx = (x - 50) / 28;
      const grain = hash(Math.floor(x / 3), Math.floor(y / 5), seed);
      if (nx < 0.25) cell.pixel(x, y, grain > 0.8 ? STONE_LIGHT : STONE_MID);
      else if (nx < 0.62) cell.pixel(x, y, STONE_MID);
      else cell.pixel(x, y, grain > 0.75 ? STONE_DARK : STONE_SHADE);
    }
  }
  // Base plinth.
  for (let y = 166; y <= 180; y += 1) {
    for (let x = 40; x <= 88; x += 1) {
      maskRect(mask, x, y, 1, 1);
      cell.pixel(x, y, y < 172 ? STONE_MID : STONE_DARK);
    }
  }
  // Chipped capital.
  for (let x = 42; x <= 86; x += 1) {
    const top = 70 + (hash(x, 0, seed) > 0.6 ? 3 : 0);
    for (let y = top; y <= 82; y += 1) {
      maskRect(mask, x, y, 1, 1);
      cell.pixel(x, y, x < 58 ? STONE_LIGHT : STONE_DARK);
    }
  }
  paintMasked(cell, mask, 0, 0, (x, y) => {
    if (y > 120 && hash(x, y, seed + 5) > 0.9) return MOSS;
    return null;
  });
  paintOutline(cell, mask, INK);
}

function paintWall(cell: Raster, seed: number): void {
  const mask = createMask(PROP_WIDTH, PROP_HEIGHT);
  const cx = 64;
  const halfWidth = 58;
  const halfTop = halfWidth / 2; // 2:1 diamond
  const bodyHeight = 44;
  const topCenterY = 182 - bodyHeight - halfTop;

  const inTopFace = (dx: number, dy: number): boolean =>
    Math.abs(dx) / halfWidth + Math.abs(dy) / halfTop <= 1;

  // Faces are the vertical extrusion of the diamond's lower half, clipped by
  // the silhouette's own slope — the hexagon an iso box actually shows.
  const inFace = (dx: number, dy: number): boolean => {
    if (dy < 0 || dy > bodyHeight + halfTop) {
      return false;
    }
    const slopeAt = Math.max(0, dy - bodyHeight);
    const halfFace = halfWidth * (1 - slopeAt / halfTop);
    return Math.abs(dx) <= halfFace;
  };

  for (let y = 0; y < PROP_HEIGHT; y += 1) {
    for (let x = 0; x < PROP_WIDTH; x += 1) {
      const dx = x - cx;
      const dy = y - topCenterY;
      if (!inTopFace(dx, dy) && !inFace(dx, dy)) {
        continue;
      }
      maskRect(mask, x, y, 1, 1);
      if (inTopFace(dx, dy)) {
        const slabX = ((x + Math.floor(y / 2) * 2) % 20 + 20) % 20;
        const slabY = (y + 4) % 10;
        if (slabX < 1 || slabY < 1) {
          cell.pixel(x, y, STONE_DARK);
          continue;
        }
        const grain = hash(Math.floor(x / 20), Math.floor(y / 10), seed);
        if (grain > 0.94) {
          cell.pixel(x, y, MOSS);
        } else if (grain > 0.5) {
          cell.pixel(x, y, STONE_MID);
        } else {
          cell.pixel(x, y, STONE_LIGHT);
        }
        continue;
      }
      // Front faces: block courses with mortar, left face catches the light.
      const faceY = dy - halfTop;
      const course = Math.floor(faceY / 12);
      const offset = course % 2 === 0 ? 0 : 14;
      const mortarY = faceY >= 0 && faceY % 12 < 2;
      const mortarX = ((x - 6 + offset) % 28 + 28) % 28 < 2;
      if (mortarY || mortarX) {
        cell.pixel(x, y, STONE_SHADE);
      } else {
        const grain = hash(Math.floor(((x - 6 + offset) % 28 + 28) / 28) + Math.floor((x - 6 + offset) / 28), course, seed);
        const base = dx < 0 ? (grain > 0.5 ? STONE_MID : STONE_DARK) : (grain > 0.5 ? STONE_DARK : STONE_SHADE);
        cell.pixel(x, y, base);
      }
    }
  }
  paintMasked(cell, mask, 0, 0, (x, y) => {
    if (y > topCenterY + 30 && hash(x, y, seed + 9) > 0.93) return MOSS;
    return null;
  });
  paintOutline(cell, mask, INK);
}

function paintFence(cell: Raster): void {
  const mask = createMask(PROP_WIDTH, PROP_HEIGHT);
  paintShadow(cell, 68, 184, 34, 6, 70);
  for (const postX of [34, 94]) {
    for (let y = 138; y <= 182; y += 1) {
      for (let x = postX - 4; x <= postX + 4; x += 1) {
        maskRect(mask, x, y, 1, 1);
        cell.pixel(x, y, x < postX ? TRUNK[3] ?? INK : x > postX + 2 ? TRUNK[0] ?? INK : TRUNK[1] ?? INK);
      }
    }
    cell.pixel(postX - 4, 138, TRUNK[2] ?? INK);
  }
  for (const railY of [150, 166]) {
    for (let x = 34; x <= 94; x += 1) {
      for (let y = railY; y <= railY + 4; y += 1) {
        maskRect(mask, x, y, 1, 1);
        cell.pixel(x, y, y === railY ? TRUNK[3] ?? INK : y === railY + 4 ? TRUNK[0] ?? INK : TRUNK[1] ?? INK);
      }
    }
  }
  paintOutline(cell, mask, INK);
}

function paintTorch(cell: Raster): void {
  const mask = createMask(PROP_WIDTH, PROP_HEIGHT);
  paintShadow(cell, 66, 184, 16, 5, 70);
  for (let y = 120; y <= 182; y += 1) {
    for (let x = 60; x <= 68; x += 1) {
      maskRect(mask, x, y, 1, 1);
      cell.pixel(x, y, x < 63 ? TRUNK[2] ?? INK : TRUNK[0] ?? INK);
    }
  }
  // Iron basket.
  for (let y = 108; y <= 122; y += 1) {
    for (let x = 54; x <= 74; x += 1) {
      if (y === 108 && (x < 57 || x > 71)) continue;
      maskRect(mask, x, y, 1, 1);
      cell.pixel(x, y, y <= 110 ? color(0x6a6f74) : color(0x3c4044));
    }
  }
  // Flame: teardrop tapering from the basket, hottest at the core.
  for (let y = 82; y <= 110; y += 1) {
    const t = (110 - y) / 28;
    const halfWidth = Math.max(1, Math.round(7 * (1 - t) + 1.5 * Math.sin(t * Math.PI)));
    for (let x = 64 - halfWidth; x <= 64 + halfWidth; x += 1) {
      const nx = (x - 64) / Math.max(1, halfWidth);
      const tone =
        Math.abs(nx) < 0.3 && t < 0.75
          ? color(0xffe08a)
          : Math.abs(nx) < 0.65
            ? color(0xf0a848)
            : color(0xc46a24);
      cell.pixel(x, y, withAlpha(tone, 235));
    }
  }
  paintOutline(cell, mask, INK);
}

function paintSignpost(cell: Raster): void {
  const mask = createMask(PROP_WIDTH, PROP_HEIGHT);
  paintShadow(cell, 64, 184, 18, 5, 70);
  for (let y = 130; y <= 182; y += 1) {
    for (let x = 60; x <= 68; x += 1) {
      maskRect(mask, x, y, 1, 1);
      cell.pixel(x, y, x < 63 ? TRUNK[3] ?? INK : TRUNK[0] ?? INK);
    }
  }
  for (let y = 108; y <= 138; y += 1) {
    for (let x = 38; x <= 92; x += 1) {
      maskRect(mask, x, y, 1, 1);
      const grain = hash(x, Math.floor(y / 4), 7);
      cell.pixel(x, y, y === 108 ? color(0x8a6a44) : grain > 0.7 ? color(0x7a5c3a) : color(0x6a4e30));
    }
  }
  // Carved arrow mark.
  for (let step = 0; step < 14; step += 1) {
    cell.pixel(50 + step, 122, color(0x3a2a18));
    cell.pixel(50 + step, 123, color(0x3a2a18));
  }
  for (let step = 0; step < 5; step += 1) {
    cell.pixel(60 + step, 118 + step, color(0x3a2a18));
    cell.pixel(60 + step, 126 - step, color(0x3a2a18));
  }
  paintOutline(cell, mask, INK);
}

const PAINTERS: Record<string, (cell: Raster, seed: number) => void> = {
  tree_oak: (cell, seed) => paintTree(cell, OAK, seed, 'oak'),
  tree_dark: (cell, seed) => paintTree(cell, DARK_TREE, seed, 'dark'),
  tree_oak_2: (cell, seed) => paintTree(cell, OAK, seed + 211, 'oak2'),
  tree_dark_2: (cell, seed) => paintTree(cell, DARK_TREE, seed + 307, 'dark2'),
  tree_pine: (cell, seed) => paintPineTree(cell, seed),
  tree_dead: (cell) => paintDeadTree(cell),
  bush: (cell, seed) => paintBush(cell, seed),
  rock: (cell, seed) => paintRock(cell, seed),
  stump: (cell, seed) => paintStump(cell, seed),
  pillar: (cell, seed) => paintPillar(cell, seed),
  wall: (cell, seed) => paintWall(cell, seed),
  fence: (cell) => paintFence(cell),
  torch: (cell) => paintTorch(cell),
  signpost: (cell) => paintSignpost(cell),
};

export function paintPropsAtlas(): Raster {
  const atlas = new Raster(PROP_COLUMNS * PROP_WIDTH, PROP_ROWS * PROP_HEIGHT);
  for (const prop of PROP_TILES) {
    const cell = new Raster(PROP_WIDTH, PROP_HEIGHT);
    PAINTERS[prop.name]?.(cell, prop.gid * 613);
    const column = (prop.gid - 1) % PROP_COLUMNS;
    const row = Math.floor((prop.gid - 1) / PROP_COLUMNS);
    for (let y = 0; y < PROP_HEIGHT; y += 1) {
      for (let x = 0; x < PROP_WIDTH; x += 1) {
        const from = (y * PROP_WIDTH + x) * 4;
        const alpha = cell.data[from + 3] ?? 0;
        if (alpha === 0) continue;
        const to = ((row * PROP_HEIGHT + y) * atlas.width + column * PROP_WIDTH + x) * 4;
        atlas.data[to] = cell.data[from] ?? 0;
        atlas.data[to + 1] = cell.data[from + 1] ?? 0;
        atlas.data[to + 2] = cell.data[from + 2] ?? 0;
        atlas.data[to + 3] = alpha;
      }
    }
  }
  return atlas;
}
