/**
 * Hand-authored mage "hero master".
 *
 * Same 16-column x 8-direction grid as the warrior, drawn from a distinct
 * silhouette: long robe (no legs), wide sleeves, pointed hat, staff with a
 * cold orb. The robe/hat/orb palette is the mage family signature documented
 * in `docs/ART_DIRECTION.md`; the sheet assembly is shared via `heroSheet.ts`.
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

type StaffPose = 'rest' | 'raised' | 'strike' | 'follow' | 'guard';

const P = {
  outline: rgb(0x16151a),
  robeDark: rgb(0x2c3f78),
  robe: rgb(0x415ea8),
  robeLight: rgb(0x5a78c2),
  trim: rgb(0xc9a24a),
  trimLight: rgb(0xf0d488),
  skin: rgb(0xeacbb0),
  skinShade: rgb(0xcda684),
  hair: rgb(0xd9d4c4),
  hairShade: rgb(0xb7b2a2),
  boot: rgb(0x2a2f3d),
  wood: rgb(0x6b4a2f),
  woodLight: rgb(0x8a6543),
  orb: rgb(0x9fd8ff),
  orbCore: rgb(0xeaf7ff),
  trail: withAlpha(rgb(0xbfe6ff), 140),
  trailCore: withAlpha(rgb(0xeef9ff), 210),
  glow: withAlpha(rgb(0x9fd8ff), 180),
  glowCore: withAlpha(rgb(0xeaf7ff), 235),
  shadow: withAlpha(rgb(0x05070a), 60),
} satisfies Record<string, Rgba>;

type Pose = {
  bodyY: number;
  leanX: number;
  stride: number;
  stepL: number;
  stepR: number;
  armSwing: number;
  staff: StaffPose;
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
    staff: 'rest',
    glow: false,
  };
  switch (clip) {
    case 'idle':
      return { ...base, bodyY: frame === 0 ? 0 : 1, armSwing: frame === 0 ? 0 : 1 };
    case 'walk': {
      const swings = [1, 0, 1, 0];
      return { ...base, bodyY: frame % 2 === 0 ? 0 : -1, armSwing: swings[frame] ?? 0 };
    }
    case 'attack': {
      const poses: StaffPose[] = ['raised', 'strike', 'follow', 'rest'];
      const leans = [-1, 1, 1, 0];
      return { ...base, leanX: leans[frame] ?? 0, staff: poses[frame] ?? 'rest' };
    }
    case 'cast': {
      const poses: StaffPose[] = ['raised', 'guard', 'guard'];
      return {
        ...base,
        staff: poses[frame] ?? 'guard',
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
  raster.rect(11, 43, 4, 3, P.boot);
  raster.rect(18, 43, 4, 3, P.boot);
  raster.rect(11, 43, 4, 1, P.boot);
}

function drawRobeFront(raster: Raster, pose: Pose): void {
  const by = pose.bodyY;
  const lx = pose.leanX;
  // Skirt flares from the waist and the gold hem stops above the boots.
  raster.rect(9 + lx, 29 + by, 14, 6, P.robe);
  raster.rect(8 + lx, 34 + by, 16, 8, P.robe);
  raster.rect(8 + lx, 29 + by, 2, 13, P.robeDark);
  raster.rect(15 + lx, 30 + by, 3, 12, P.robeLight);
  raster.rect(8 + lx, 41 + by, 16, 2, P.robeDark);
  raster.rect(9 + lx, 42 + by, 14, 1, P.trim);
  raster.rect(11 + lx, 35 + by, 1, 6, P.robeDark);
  raster.rect(20 + lx, 35 + by, 1, 6, P.robeDark);
  // Torso panel, collar and sash.
  raster.rect(10 + lx, 16 + by, 13, 14, P.robe);
  raster.rect(10 + lx, 16 + by, 3, 14, P.robeDark);
  raster.rect(14 + lx, 17 + by, 4, 12, P.robeLight);
  raster.rect(14 + lx, 17 + by, 1, 12, P.robeDark);
  raster.rect(13 + lx, 16 + by, 6, 2, P.trim);
  raster.rect(10 + lx, 25 + by, 13, 2, P.trim);
  raster.rect(15 + lx, 25 + by, 2, 2, P.trimLight);
  // Wide sleeves; the right hand grips the staff.
  const swing = pose.armSwing;
  raster.rect(6 + lx, 18 + by + swing, 5, 9, P.robeDark);
  raster.rect(5 + lx, 26 + by + swing, 6, 3, P.robe);
  raster.rect(7 + lx, 27 + by + swing, 3, 2, P.skin);
  raster.rect(21 + lx, 18 + by, 5, 8, P.robe);
  raster.rect(21 + lx, 18 + by, 1, 8, P.robeDark);
  raster.rect(21 + lx, 26 + by, 6, 3, P.robe);
  raster.rect(22 + lx, 27 + by, 3, 2, P.skin);
}

function drawRobeSide(raster: Raster, pose: Pose): void {
  const by = pose.bodyY;
  const lx = pose.leanX;
  const hemShift = pose.stride;
  raster.rect(13 + lx, 16 + by, 8, 14, P.robe);
  raster.rect(13 + lx, 16 + by, 2, 14, P.robeDark);
  raster.rect(16 + lx, 17 + by, 3, 12, P.robeLight);
  raster.rect(10 + lx, 29 + by, 12, 6, P.robe);
  raster.rect(9 + lx, 34 + by, 14 + hemShift, 8, P.robe);
  raster.rect(9 + lx, 41 + by, 14 + hemShift, 2, P.robeDark);
  raster.rect(10 + lx, 42 + by, 12 + hemShift, 1, P.trim);
  raster.rect(15 + lx, 35 + by, 1, 6, P.robeDark);
  raster.rect(13 + lx, 25 + by, 8, 2, P.trim);
  // Back sleeve trails, front sleeve reaches for the staff.
  raster.rect(10 + lx, 18 + by + pose.armSwing, 3, 9, P.robeDark);
  raster.rect(9 + lx, 26 + by + pose.armSwing, 4, 2, P.skinShade);
  raster.rect(18 + lx, 18 + by, 4, 8, P.robe);
  raster.rect(21 + lx, 25 + by, 3, 3, P.robe);
  raster.rect(22 + lx, 26 + by, 2, 2, P.skin);
}

function drawRobeBack(raster: Raster, pose: Pose): void {
  const by = pose.bodyY;
  const lx = pose.leanX;
  raster.rect(9 + lx, 16 + by, 14, 15, P.robe);
  raster.rect(9 + lx, 16 + by, 3, 15, P.robeDark);
  raster.rect(12 + lx, 17 + by, 8, 13, P.robeDark);
  raster.rect(15 + lx, 18 + by, 2, 11, P.robeLight);
  raster.rect(8 + lx, 31 + by, 16, 11, P.robe);
  raster.rect(8 + lx, 31 + by, 2, 11, P.robeDark);
  raster.rect(8 + lx, 41 + by, 16, 2, P.robeDark);
  raster.rect(9 + lx, 42 + by, 14, 1, P.trim);
  raster.rect(10 + lx, 25 + by, 13, 2, P.trim);
  raster.rect(6 + lx, 18 + by + pose.armSwing, 5, 9, P.robeDark);
  raster.rect(21 + lx, 18 + by, 5, 9, P.robe);
  raster.rect(22 + lx, 27 + by, 3, 2, P.skin);
}

function drawHeadFront(raster: Raster, pose: Pose): void {
  const hx = 16 + pose.leanX;
  const hy = 5 + pose.bodyY;
  // Pointed hat: one-pixel tip, widening crown, brim and gold band.
  raster.rect(hx, hy - 5, 1, 3, P.robeDark);
  raster.rect(hx - 1, hy - 3, 3, 3, P.robeDark);
  raster.rect(hx - 2, hy - 2, 5, 2, P.robeDark);
  raster.rect(hx - 1, hy - 2, 2, 2, P.robe);
  raster.rect(hx - 6, hy + 1, 13, 2, P.robeDark);
  raster.rect(hx - 5, hy + 2, 11, 1, P.robe);
  raster.rect(hx - 2, hy + 1, 5, 1, P.trim);
  // Face, sideburns and beard.
  raster.rect(hx - 3, hy + 3, 7, 7, P.skin);
  raster.rect(hx - 3, hy + 8, 7, 2, P.skinShade);
  raster.rect(hx - 4, hy + 2, 2, 8, P.hair);
  raster.rect(hx + 3, hy + 2, 2, 8, P.hair);
  raster.pixel(hx - 1, hy + 5, P.outline);
  raster.pixel(hx + 2, hy + 5, P.outline);
  raster.pixel(hx, hy + 6, P.skinShade);
  raster.rect(hx - 2, hy + 9, 5, 2, P.hair);
  raster.rect(hx - 1, hy + 11, 3, 3, P.hairShade);
}

function drawHeadSide(raster: Raster, pose: Pose): void {
  const hx = 17 + pose.leanX;
  const hy = 5 + pose.bodyY;
  raster.rect(hx, hy - 5, 1, 3, P.robeDark);
  raster.rect(hx - 1, hy - 3, 3, 3, P.robeDark);
  raster.rect(hx - 6, hy + 1, 12, 2, P.robeDark);
  raster.rect(hx - 5, hy + 2, 10, 1, P.robe);
  raster.rect(hx - 1, hy + 1, 4, 1, P.trim);
  raster.rect(hx - 3, hy + 3, 9, 7, P.skin);
  raster.rect(hx - 3, hy + 8, 9, 2, P.skinShade);
  raster.rect(hx + 5, hy + 5, 2, 2, P.skin);
  raster.rect(hx - 4, hy + 2, 2, 8, P.hair);
  raster.pixel(hx + 3, hy + 5, P.outline);
  raster.rect(hx - 2, hy + 9, 6, 2, P.hair);
  raster.rect(hx + 1, hy + 11, 3, 3, P.hairShade);
}

function drawHeadBack(raster: Raster, pose: Pose): void {
  const hx = 16 + pose.leanX;
  const hy = 5 + pose.bodyY;
  raster.rect(hx, hy - 5, 1, 3, P.robeDark);
  raster.rect(hx - 1, hy - 3, 3, 3, P.robeDark);
  raster.rect(hx - 2, hy - 2, 5, 2, P.robeDark);
  raster.rect(hx - 6, hy + 1, 13, 2, P.robeDark);
  raster.rect(hx - 5, hy + 2, 11, 1, P.robe);
  raster.rect(hx - 2, hy + 1, 5, 1, P.trim);
  // Hair falls from under the brim; the tapered end avoids a white block.
  raster.rect(hx - 4, hy + 3, 9, 8, P.hair);
  raster.rect(hx - 4, hy + 3, 2, 8, P.hairShade);
  raster.rect(hx + 3, hy + 3, 2, 8, P.hairShade);
  raster.rect(hx - 3, hy + 11, 7, 1, P.hairShade);
  raster.rect(hx - 2, hy + 12, 5, 1, P.hair);
}

type Point = { x: number; y: number };

type StaffLine = { top: Point; bottom: Point; hand: Point; orb: Point };

const STAFF: Record<StaffPose, StaffLine> = {
  rest: {
    top: { x: 26, y: 10 },
    bottom: { x: 24, y: 43 },
    hand: { x: 24, y: 27 },
    orb: { x: 26, y: 9 },
  },
  raised: {
    top: { x: 23, y: 6 },
    bottom: { x: 25, y: 42 },
    hand: { x: 23, y: 22 },
    orb: { x: 23, y: 5 },
  },
  strike: {
    top: { x: 30, y: 18 },
    bottom: { x: 19, y: 40 },
    hand: { x: 22, y: 24 },
    orb: { x: 31, y: 17 },
  },
  follow: {
    top: { x: 15, y: 35 },
    bottom: { x: 20, y: 43 },
    hand: { x: 20, y: 29 },
    orb: { x: 14, y: 34 },
  },
  guard: {
    top: { x: 23, y: 8 },
    bottom: { x: 24, y: 43 },
    hand: { x: 23, y: 25 },
    orb: { x: 23, y: 7 },
  },
};

function drawStaff(raster: Raster, pose: Pose, view: HeroView): void {
  const shift = view === 'side' ? 1 : 0;
  const line = STAFF[pose.staff];
  const top = { x: line.top.x + shift, y: line.top.y + pose.bodyY };
  const bottom = { x: line.bottom.x + shift, y: line.bottom.y + pose.bodyY };
  const orb = { x: line.orb.x + shift, y: line.orb.y + pose.bodyY };
  raster.line(top.x, top.y, bottom.x, bottom.y, P.wood);
  raster.line(top.x + 1, top.y, bottom.x + 1, bottom.y, P.woodLight);
  raster.line(top.x, top.y, bottom.x, bottom.y, P.wood);

  if (pose.staff === 'strike') {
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

  // Orb: two-tone core plus a soft halo when the pose is charged.
  raster.ellipse(orb.x, orb.y, 2, 2, P.orb);
  raster.pixel(orb.x, orb.y, P.orbCore);
  raster.pixel(orb.x - 1, orb.y - 1, P.orbCore);
  if (pose.glow) {
    raster.ellipse(orb.x, orb.y, 3, 3, P.glow);
    raster.ellipse(orb.x, orb.y, 2, 2, P.orb);
    raster.pixel(orb.x, orb.y, P.glowCore);
    raster.pixel(orb.x + 2, orb.y + 1, P.orbCore);
  }
}

function drawDeath(raster: Raster, frame: number): void {
  if (frame === 0) {
    // Knees buckle under the robe; the hat slips and the staff plants.
    raster.rect(11, 30, 12, 14, P.robe);
    raster.rect(11, 30, 2, 14, P.robeDark);
    raster.rect(9, 40, 16, 4, P.robeDark);
    raster.rect(10, 43, 14, 1, P.trim);
    raster.ellipse(17, 22, 5, 5, P.robe);
    raster.rect(13, 16, 7, 6, P.skin);
    raster.rect(12, 14, 9, 2, P.hair);
    raster.rect(8, 12, 8, 2, P.robeDark);
    raster.rect(19, 10, 6, 3, P.robeDark);
    raster.rect(24, 6, 2, 20, P.wood);
    return;
  }
  // Flat: robe spread, hat beside, staff dropped across the ground.
  raster.rect(5, 40, 17, 5, P.robe);
  raster.rect(5, 44, 17, 2, P.robeDark);
  raster.rect(6, 40, 15, 1, P.trim);
  raster.ellipse(23, 41, 4, 3, P.skin);
  raster.rect(22, 37, 7, 3, P.hair);
  raster.rect(3, 37, 7, 2, P.robeDark);
  raster.rect(4, 39, 5, 1, P.trim);
  raster.line(18, 46, 30, 44, P.wood);
  raster.ellipse(30, 43, 2, 2, P.orb);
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
      drawStaff(raster, pose, view);
    } else if (view === 'side') {
      drawBoots(raster);
      drawRobeSide(raster, pose);
      drawHeadSide(raster, pose);
      drawStaff(raster, pose, view);
    } else {
      drawBoots(raster);
      drawRobeBack(raster, pose);
      drawHeadBack(raster, pose);
      drawStaff(raster, pose, view);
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
const file = join(outputDirectory, 'hero_mage.png');
writeFileSync(file, encodePng(heroSheet(drawBase)));
process.stdout.write(`wrote ${file}\n`);

export { HERO_DIRECTIONS } from './heroSheet';
export { renderFrame as renderMageFrame };
