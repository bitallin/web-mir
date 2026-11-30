/**
 * Hand-authored taoist "hero master".
 *
 * Same 16-column x 8-direction grid as the warrior and mage. The taoist reads
 * through a narrow green robe, a headband with trailing ribbons, a topknot and
 * a slender straight sword; casting floats a paper talisman at the blade tip.
 * Family silhouette and palette are documented in `docs/ART_DIRECTION.md`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  groundShadow,
  lightTopEdges,
  outlineSilhouette,
  shadeBottomEdges,
  withAlpha,
} from './pixelArt';
import {
  HERO_FRAME_HEIGHT,
  HERO_FRAME_WIDTH,
  heroSheet,
  sheetFrame,
  type HeroClip,
  type HeroDirection,
  type HeroView,
} from './heroSheet';
import { encodePng, Raster, rgb, type Rgba } from './raster';

type SwordPose = 'rest' | 'raised' | 'strike' | 'follow' | 'guard';

const P = {
  outline: rgb(0x141a16),
  robeDark: rgb(0x2b4c3a),
  robe: rgb(0x3f7a55),
  robeLight: rgb(0x5a9a70),
  trim: rgb(0xd8c98a),
  trimLight: rgb(0xf2e6b8),
  sash: rgb(0xb8955c),
  skin: rgb(0xe8c49d),
  skinShade: rgb(0xc9a077),
  hair: rgb(0x2b2b2b),
  hairShade: rgb(0x1c1c1c),
  sword: rgb(0xcfd6d8),
  swordLight: rgb(0xf0f5f5),
  swordEdge: rgb(0x8a9699),
  hilt: rgb(0xb8955c),
  hiltDark: rgb(0x7a5a32),
  talisman: rgb(0xf2e6b8),
  trail: withAlpha(rgb(0xd8f0c0), 130),
  trailCore: withAlpha(rgb(0xf0ffe0), 200),
  glow: withAlpha(rgb(0xd8f0c0), 170),
  glowCore: withAlpha(rgb(0xf6ffe8), 230),
  shadow: withAlpha(rgb(0x05070a), 60),
} satisfies Record<string, Rgba>;

type Pose = {
  bodyY: number;
  leanX: number;
  stride: number;
  stepL: number;
  stepR: number;
  armSwing: number;
  sword: SwordPose;
  glow: boolean;
};

function poseFor(clip: HeroClip, frame: number): Pose {
  const base: Pose = {
    bodyY: 0,
    leanX: 0,
    stride: 0,
    stepL: 0,
    stepR: 0,
    armSwing: 0,
    sword: 'rest',
    glow: false,
  };
  switch (clip) {
    case 'idle':
      return { ...base, bodyY: frame === 0 ? 0 : 1, armSwing: frame === 0 ? 0 : 1 };
    case 'walk': {
      const strides = [2, 0, -2, 0];
      return {
        ...base,
        bodyY: frame % 2 === 0 ? 0 : -1,
        stride: strides[frame] ?? 0,
        armSwing: frame % 2 === 0 ? 1 : 0,
      };
    }
    case 'attack': {
      const poses: SwordPose[] = ['raised', 'strike', 'follow', 'rest'];
      const leans = [-1, 1, 1, 0];
      return { ...base, leanX: leans[frame] ?? 0, sword: poses[frame] ?? 'rest' };
    }
    case 'cast': {
      const poses: SwordPose[] = ['raised', 'guard', 'guard'];
      return {
        ...base,
        sword: poses[frame] ?? 'guard',
        glow: frame >= 1,
        bodyY: frame === 2 ? -1 : 0,
      };
    }
    case 'hurt':
      return { ...base, bodyY: 1, leanX: -1, armSwing: 1 };
    case 'death':
      return base;
    default:
      return base;
  }
}

function drawBoots(raster: Raster): void {
  raster.rect(11, 43, 4, 3, P.robeDark);
  raster.rect(18, 43, 4, 3, P.robeDark);
}

function drawRobeFront(raster: Raster, pose: Pose): void {
  const by = pose.bodyY;
  const lx = pose.leanX;
  // Narrow skirt with two trim bands and a pale hem.
  raster.rect(10 + lx, 29 + by, 12, 6, P.robe);
  raster.rect(9 + lx, 34 + by, 14, 8, P.robe);
  raster.rect(9 + lx, 29 + by, 2, 13, P.robeDark);
  raster.rect(15 + lx, 30 + by, 3, 12, P.robeLight);
  raster.rect(9 + lx, 41 + by, 14, 2, P.robeDark);
  raster.rect(10 + lx, 42 + by, 12, 1, P.trim);
  raster.rect(12 + lx, 35 + by, 1, 6, P.robeDark);
  raster.rect(19 + lx, 35 + by, 1, 6, P.robeDark);
  // Torso, high collar, sash.
  raster.rect(10 + lx, 16 + by, 12, 14, P.robe);
  raster.rect(10 + lx, 16 + by, 3, 14, P.robeDark);
  raster.rect(14 + lx, 17 + by, 4, 12, P.robeLight);
  raster.rect(14 + lx, 17 + by, 1, 12, P.robeDark);
  raster.rect(12 + lx, 16 + by, 8, 2, P.trim);
  raster.rect(10 + lx, 25 + by, 12, 2, P.sash);
  raster.rect(15 + lx, 25 + by, 2, 2, P.trimLight);
  raster.rect(15 + lx, 27 + by, 2, 6, P.trim);
  // Sleeves; cuffs are the lightest part of the arm.
  const swing = pose.armSwing;
  raster.rect(7 + lx, 18 + by + swing, 4, 9, P.robeDark);
  raster.rect(6 + lx, 26 + by + swing, 5, 3, P.robe);
  raster.rect(7 + lx, 27 + by + swing, 3, 2, P.skin);
  raster.rect(21 + lx, 18 + by, 4, 8, P.robe);
  raster.rect(21 + lx, 18 + by, 1, 8, P.robeDark);
  raster.rect(21 + lx, 26 + by, 6, 3, P.robe);
  raster.rect(22 + lx, 27 + by, 3, 2, P.skin);
}

function drawHeadFront(raster: Raster, pose: Pose): void {
  const hx = 16 + pose.leanX;
  const hy = 4 + pose.bodyY;
  // Tapered topknot, headband, short side ribbons.
  raster.rect(hx, hy - 5, 1, 2, P.hair);
  raster.rect(hx - 1, hy - 3, 3, 3, P.hair);
  raster.rect(hx - 1, hy - 1, 3, 1, P.trim);
  raster.rect(hx - 4, hy + 1, 9, 2, P.trim);
  raster.rect(hx - 4, hy + 1, 9, 1, P.trimLight);
  raster.rect(hx - 3, hy - 1, 7, 3, P.hair);
  raster.rect(hx - 3, hy + 3, 7, 8, P.skin);
  raster.rect(hx - 3, hy + 9, 7, 2, P.skinShade);
  raster.rect(hx - 4, hy + 3, 1, 8, P.hair);
  raster.rect(hx + 4, hy + 3, 1, 8, P.hair);
  raster.rect(hx - 6, hy + 2, 2, 3, P.trim);
  raster.rect(hx + 4, hy + 2, 2, 3, P.trim);
  raster.pixel(hx - 2, hy + 5, P.outline);
  raster.pixel(hx + 2, hy + 5, P.outline);
  raster.pixel(hx, hy + 6, P.skinShade);
  raster.rect(hx - 1, hy + 9, 3, 1, P.hairShade);
  raster.pixel(hx - 1, hy + 10, P.hairShade);
  raster.pixel(hx + 1, hy + 10, P.hairShade);
}

function drawHeadSide(raster: Raster, pose: Pose): void {
  const hx = 17 + pose.leanX;
  const hy = 4 + pose.bodyY;
  raster.rect(hx - 1, hy - 3, 2, 3, P.hair);
  raster.rect(hx - 4, hy + 1, 9, 2, P.trim);
  raster.rect(hx - 4, hy + 1, 9, 1, P.trimLight);
  raster.rect(hx - 4, hy - 1, 6, 3, P.hair);
  raster.rect(hx - 3, hy + 3, 9, 8, P.skin);
  raster.rect(hx - 3, hy + 9, 9, 2, P.skinShade);
  raster.rect(hx + 5, hy + 5, 2, 2, P.skin);
  raster.rect(hx - 5, hy + 3, 2, 8, P.hair);
  raster.rect(hx - 5, hy + 4, 2, 6, P.trim);
  // Ribbon tails trail behind the head.
  raster.rect(hx - 6, hy + 5, 2, 4, P.trim);
  raster.rect(hx - 8, hy + 7, 2, 3, P.trimLight);
  raster.pixel(hx + 3, hy + 5, P.outline);
  raster.rect(hx - 1, hy + 9, 4, 1, P.hairShade);
  raster.rect(hx - 1, hy + 10, 4, 2, P.hair);
}

function drawHeadBack(raster: Raster, pose: Pose): void {
  const hx = 16 + pose.leanX;
  const hy = 4 + pose.bodyY;
  raster.rect(hx - 1, hy - 3, 3, 3, P.hair);
  raster.rect(hx - 4, hy + 1, 9, 2, P.trim);
  raster.rect(hx - 4, hy + 1, 9, 1, P.trimLight);
  raster.rect(hx - 4, hy - 1, 9, 3, P.hair);
  raster.rect(hx - 4, hy + 3, 9, 9, P.hair);
  raster.rect(hx - 4, hy + 3, 2, 9, P.hairShade);
  raster.rect(hx + 3, hy + 3, 2, 9, P.hairShade);
  raster.rect(hx - 5, hy + 6, 2, 5, P.trim);
  raster.rect(hx + 4, hy + 6, 2, 5, P.trim);
}

type Point = { x: number; y: number };

type SwordLine = { tip: Point; hilt: Point; hand: Point };

const SWORD: Record<SwordPose, SwordLine> = {
  rest: { tip: { x: 29, y: 38 }, hilt: { x: 25, y: 27 }, hand: { x: 24, y: 26 } },
  raised: { tip: { x: 28, y: 4 }, hilt: { x: 23, y: 19 }, hand: { x: 23, y: 20 } },
  strike: { tip: { x: 31, y: 16 }, hilt: { x: 24, y: 23 }, hand: { x: 23, y: 24 } },
  follow: { tip: { x: 15, y: 37 }, hilt: { x: 21, y: 27 }, hand: { x: 21, y: 26 } },
  guard: { tip: { x: 26, y: 7 }, hilt: { x: 24, y: 22 }, hand: { x: 23, y: 23 } },
};

function drawSword(raster: Raster, pose: Pose, view: HeroView): void {
  const shift = view === 'side' ? 1 : 0;
  const line = SWORD[pose.sword];
  const tip = { x: line.tip.x + shift, y: line.tip.y + pose.bodyY };
  const hilt = { x: line.hilt.x + shift, y: line.hilt.y + pose.bodyY };
  const hand = { x: line.hand.x + shift, y: line.hand.y + pose.bodyY };

  // Grip runs from the hand to the guard, then the blade leaves the guard.
  raster.line(hand.x, hand.y, hilt.x, hilt.y, P.hilt);
  raster.rect(hilt.x - 2, hilt.y, 5, 1, P.hilt);
  raster.rect(hilt.x - 2, hilt.y, 5, 1, P.hilt);
  const vertical = Math.abs(tip.y - hilt.y) >= Math.abs(tip.x - hilt.x);
  const offsetX = vertical ? 1 : 0;
  const offsetY = vertical ? 0 : 1;
  raster.line(hilt.x, hilt.y, tip.x, tip.y, P.swordEdge);
  raster.line(hilt.x + offsetX, hilt.y + offsetY, tip.x + offsetX, tip.y + offsetY, P.swordLight);
  raster.pixel(tip.x, tip.y, P.swordLight);
  // Hand covers the grip; the tassel hangs below the guard.
  raster.rect(hand.x - 1, hand.y - 1, 2, 2, P.skin);
  raster.rect(hilt.x - 2, hilt.y - 1, 5, 2, P.hiltDark);
  raster.pixel(hilt.x, hilt.y - 1, P.trim);
  raster.rect(hilt.x, hilt.y + 1, 1, 3, P.trim);
  raster.pixel(hilt.x, hilt.y + 4, P.trimLight);

  if (pose.sword === 'strike') {
    for (let index = 0; index <= 8; index += 1) {
      const t = index / 8;
      const angle = -1.45 + t * 1.2;
      const radius = 8 + t * 3;
      const x = Math.round(line.hand.x + shift - 2 + Math.cos(angle) * radius);
      const y = Math.round(line.hand.y + pose.bodyY - 3 + Math.sin(angle) * radius);
      raster.pixel(x, y, P.trailCore);
      raster.pixel(x - 1, y + 1, P.trail);
    }
  }

  if (pose.glow) {
    // Floating paper talisman beside the blade plus a warm halo.
    const tx = tip.x + (tip.x >= 26 ? -3 : 2);
    const ty = tip.y + 2;
    raster.ellipse(tx + 1, ty + 2, 3, 3, P.glow);
    raster.rect(tx, ty, 2, 4, P.talisman);
    raster.rect(tx, ty, 2, 1, P.glowCore);
    raster.pixel(tx + 1, ty + 2, P.outline);
    raster.pixel(tx + 1, ty + 3, P.outline);
  }
}

function drawDeath(raster: Raster, frame: number): void {
  if (frame === 0) {
    // Knees fold; the headband tail and sword drop with him.
    raster.rect(11, 30, 11, 14, P.robe);
    raster.rect(11, 30, 2, 14, P.robeDark);
    raster.rect(9, 40, 15, 4, P.robeDark);
    raster.rect(10, 43, 13, 1, P.trim);
    raster.rect(13, 18, 7, 8, P.skin);
    raster.rect(12, 15, 9, 3, P.hair);
    raster.rect(11, 18, 11, 1, P.trim);
    raster.rect(24, 30, 1, 14, P.sword);
    return;
  }
  raster.rect(5, 40, 16, 5, P.robe);
  raster.rect(5, 44, 16, 2, P.robeDark);
  raster.rect(6, 40, 14, 1, P.trim);
  raster.ellipse(24, 41, 4, 3, P.skin);
  raster.rect(23, 37, 7, 3, P.hair);
  raster.rect(3, 37, 6, 2, P.trim);
  raster.rect(4, 39, 4, 1, P.trimLight);
  raster.line(15, 46, 30, 44, P.sword);
  raster.rect(29, 43, 2, 1, P.hilt);
}

function drawBase(view: HeroView, clip: HeroClip, frame: number): Raster {
  const raster = new Raster(HERO_FRAME_WIDTH, HERO_FRAME_HEIGHT);
  if (clip === 'death') {
    drawDeath(raster, frame);
  } else {
    const pose = poseFor(clip, frame);
    if (view === 'front') {
      drawBoots(raster);
      drawRobeFront(raster, pose);
      drawHeadFront(raster, pose);
      drawSword(raster, pose, view);
    } else if (view === 'side') {
      drawBoots(raster);
      drawRobeFront(raster, pose);
      drawHeadSide(raster, pose);
      drawSword(raster, pose, view);
    } else {
      drawBoots(raster);
      drawRobeFront(raster, pose);
      drawHeadBack(raster, pose);
      drawSword(raster, pose, view);
    }
  }
  lightTopEdges(raster, 1.14);
  shadeBottomEdges(raster, 0.86);
  outlineSilhouette(raster, P.outline);
  groundShadow(raster, 16, 46, 7, 2, P.shadow);
  return raster;
}

function renderFrame(direction: HeroDirection, clip: HeroClip, frame: number): Raster {
  return sheetFrame(direction, clip, frame, drawBase);
}

const outputDirectory = join(dirname(fileURLToPath(import.meta.url)), 'generated');
mkdirSync(outputDirectory, { recursive: true });
const file = join(outputDirectory, 'hero_taoist.png');
writeFileSync(file, encodePng(heroSheet(drawBase)));
process.stdout.write(`wrote ${file}\n`);

export { HERO_DIRECTIONS } from './heroSheet';
export { renderFrame as renderTaoistFrame };
