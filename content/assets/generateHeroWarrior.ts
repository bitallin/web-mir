/**
 * Hand-authored warrior "hero master" for the combat vertical slice.
 *
 * This is not a placeholder: the sheet is built from an explicit master
 * specification (docs/phase-reports/alpha-03/combat-sample/PROVENANCE.md) with
 * a fixed palette, one light direction, a silhouette outline pass and eight
 * direction rows. The build is deterministic: the same source produces the
 * same bytes, so `pnpm assets:generate` on a clean tree is a no-op.
 *
 * Frame grid (16 columns x 8 direction rows, 32x48 per cell):
 *   idle 0-1 | walk 2-5 | attack 6-9 | cast 10-12 | hurt 13 | death 14-15
 *
 * Row order must stay in sync with CHARACTER_DIRECTIONS (ADR-065).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  blitFrame,
  groundShadow,
  lightTopEdges,
  outlineSilhouette,
  shadeBottomEdges,
  shearTop,
  withAlpha,
} from './pixelArt';
import { encodePng, Raster, rgb, type Rgba } from './raster';

const FRAME_WIDTH = 32;
const FRAME_HEIGHT = 48;
const FRAME_COLUMNS = 16;
const DIRECTIONS = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const;

type Direction = (typeof DIRECTIONS)[number];
type Clip = 'idle' | 'walk' | 'attack' | 'cast' | 'hurt' | 'death';
type View = 'front' | 'side' | 'back';
type WeaponPose = 'rest' | 'raised' | 'strike' | 'follow' | 'guard';

const CLIP_FRAMES: Record<Clip, number[]> = {
  idle: [0, 1],
  walk: [2, 3, 4, 5],
  attack: [6, 7, 8, 9],
  cast: [10, 11, 12],
  hurt: [13],
  death: [14, 15],
};

const P = {
  outline: rgb(0x17120f),
  steelDark: rgb(0x4b5865),
  steel: rgb(0x7f8c99),
  steelLight: rgb(0xb9c6d2),
  steelHi: rgb(0xe8f0f6),
  gold: rgb(0xc9a24a),
  goldLight: rgb(0xf0d488),
  red: rgb(0x9e3b32),
  redLight: rgb(0xc25a48),
  redDeep: rgb(0x611f1a),
  skin: rgb(0xe6b78f),
  skinShade: rgb(0xc4926c),
  leather: rgb(0x4a3324),
  leatherLight: rgb(0x6d4c33),
  hair: rgb(0x3a2a1e),
  trail: withAlpha(rgb(0xffd9a0), 140),
  trailCore: withAlpha(rgb(0xfff4dc), 210),
  glow: withAlpha(rgb(0xffd27a), 180),
  glowCore: withAlpha(rgb(0xfff6d8), 235),
  shadow: withAlpha(rgb(0x05070a), 60),
} satisfies Record<string, Rgba>;

type Pose = {
  bodyY: number;
  leanX: number;
  /** Side-view stride; positive pushes the front leg east. */
  stride: number;
  /** Front-view leg lift in pixels. */
  stepL: number;
  stepR: number;
  /** Raised-arm swing in pixels (front view). */
  armSwing: number;
  weapon: WeaponPose;
  glow: boolean;
};

function poseFor(clip: Clip, frame: number): Pose {
  const base: Pose = {
    bodyY: 0,
    leanX: 0,
    stride: 0,
    stepL: 0,
    stepR: 0,
    armSwing: 0,
    weapon: 'rest',
    glow: false,
  };
  switch (clip) {
    case 'idle':
      return { ...base, bodyY: frame === 0 ? 0 : 1, armSwing: frame === 0 ? 0 : 1 };
    case 'walk': {
      const strides = [3, 1, -3, -1];
      const lifts: Array<[number, number]> = [
        [1, 0],
        [0, 0],
        [0, 1],
        [0, 0],
      ];
      const lift = lifts[frame] ?? [0, 0];
      return {
        ...base,
        bodyY: frame % 2 === 0 ? 0 : -1,
        stride: strides[frame] ?? 0,
        stepL: lift[0],
        stepR: lift[1],
        armSwing: frame % 2 === 0 ? 1 : 0,
      };
    }
    case 'attack': {
      const weapons: WeaponPose[] = ['raised', 'strike', 'follow', 'rest'];
      const leans = [-1, 1, 1, 0];
      return { ...base, leanX: leans[frame] ?? 0, weapon: weapons[frame] ?? 'rest' };
    }
    case 'cast': {
      const weapons: WeaponPose[] = ['raised', 'guard', 'guard'];
      return {
        ...base,
        weapon: weapons[frame] ?? 'guard',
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

function drawPauldron(raster: Raster, x: number, y: number): void {
  raster.rect(x, y + 2, 6, 5, P.steelDark);
  raster.rect(x + 1, y, 4, 6, P.steel);
  raster.rect(x + 1, y, 3, 1, P.steelLight);
  raster.rect(x + 2, y + 1, 1, 1, P.steelHi);
  raster.rect(x, y + 6, 6, 1, P.gold);
}

function drawFrontLegs(raster: Raster, pose: Pose): void {
  const leftLift = pose.stepL;
  const rightLift = pose.stepR;
  raster.rect(11, 32, 4, 13 - leftLift, P.steelDark);
  raster.rect(10, 43 - leftLift, 6, 3, P.leather);
  raster.rect(10, 43 - leftLift, 6, 1, P.leatherLight);
  raster.rect(18, 32, 4, 13 - rightLift, P.steel);
  raster.rect(18, 32, 1, 13 - rightLift, P.steelLight);
  raster.rect(17, 43 - rightLift, 6, 3, P.leather);
  raster.rect(17, 43 - rightLift, 6, 1, P.leatherLight);
}

function drawHeadFront(raster: Raster, pose: Pose): void {
  const hx = 16 + pose.leanX;
  const hy = 3 + pose.bodyY;
  const eyeShift = pose.leanX;
  // Crest, then dome, then a gold brow band.
  raster.rect(hx - 1, hy - 2, 3, 3, P.red);
  raster.rect(hx - 1, hy - 3, 3, 1, P.goldLight);
  raster.ellipse(hx, hy + 5, 5, 4, P.steel);
  raster.ellipse(hx - 1, hy + 4, 3, 2, P.steelLight);
  raster.rect(hx - 5, hy + 7, 11, 2, P.steelDark);
  raster.rect(hx - 5, hy + 7, 11, 1, P.gold);
  raster.rect(hx - 5, hy + 9, 2, 4, P.steel);
  raster.rect(hx + 4, hy + 9, 2, 4, P.steel);
  raster.rect(hx - 3, hy + 8, 7, 6, P.skin);
  raster.rect(hx - 3, hy + 12, 7, 2, P.skinShade);
  raster.pixel(hx - 2 + eyeShift, hy + 10, P.hair);
  raster.pixel(hx + 2 + eyeShift, hy + 10, P.hair);
  raster.rect(hx - 1, hy + 8, 2, 5, P.steelLight);
  raster.rect(hx - 1, hy + 12, 2, 1, P.steelDark);
  raster.rect(hx - 2, hy + 13, 5, 1, P.hair);
}

function drawHeadSide(raster: Raster, pose: Pose): void {
  const hx = 16 + pose.leanX;
  const hy = 3 + pose.bodyY;
  // Back of the helmet, dome, then a face that juts one pixel forward.
  raster.rect(hx - 1, hy - 2, 2, 3, P.red);
  raster.rect(hx - 1, hy - 3, 2, 1, P.goldLight);
  raster.ellipse(hx - 1, hy + 5, 4, 4, P.steel);
  raster.ellipse(hx - 2, hy + 4, 2, 2, P.steelLight);
  raster.rect(hx - 5, hy + 7, 10, 2, P.steelDark);
  raster.rect(hx - 5, hy + 7, 10, 1, P.gold);
  raster.rect(hx - 5, hy + 9, 2, 4, P.steel);
  raster.rect(hx - 2, hy + 8, 8, 6, P.skin);
  raster.rect(hx - 2, hy + 12, 8, 2, P.skinShade);
  raster.rect(hx + 6, hy + 10, 2, 2, P.skin);
  raster.rect(hx - 1, hy + 8, 2, 5, P.steelLight);
  raster.pixel(hx + 3, hy + 10, P.hair);
  raster.rect(hx - 3, hy + 13, 7, 1, P.hair);
}

/** Draws a two-pixel blade from the guard to the tip plus a gold cross-guard. */
function drawBlade(
  raster: Raster,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  guardAngle: WeaponPose,
): void {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const length = Math.max(1, Math.hypot(dx, dy));
  const sideX = Math.round((-dy / length) * 1);
  const sideY = Math.round((dx / length) * 1);
  raster.line(fromX, fromY, toX, toY, P.steelLight);
  raster.line(fromX + sideX, fromY + sideY, toX + sideX, toY + sideY, P.steelHi);
  raster.line(fromX, fromY, toX, toY, P.steelLight);
  raster.pixel(toX, toY, P.steelHi);
  // Cross-guard perpendicular to the blade at the hand.
  const guard = guardAngle === 'strike' || guardAngle === 'follow' ? 4 : 3;
  raster.line(
    fromX - Math.round((dx / length) * 1) - guard,
    fromY - Math.round((dy / length) * 1),
    fromX - Math.round((dx / length) * 1) + guard,
    fromY - Math.round((dy / length) * 1),
    P.gold,
  );
}

function drawWeapon(raster: Raster, pose: Pose, view: View, handX: number, handY: number): void {
  const shoulderX = view === 'side' ? 20 : 23;
  const shoulderY = 19 + pose.bodyY;
  raster.line(shoulderX, shoulderY, handX, handY, P.steel);
  raster.line(shoulderX + 1, shoulderY, handX + 1, handY, P.steelLight);
  raster.rect(handX - 1, handY - 1, 4, 3, P.leatherLight);
  raster.rect(handX - 1, handY, 4, 1, P.gold);

  const angles: Record<WeaponPose, [number, number]> = {
    rest: [0.28, 1],
    raised: [0.25, -1],
    strike: [1, -0.75],
    follow: [-0.85, 1],
    guard: [0.05, -1],
  };
  const lengths: Record<WeaponPose, number> = {
    rest: 11,
    raised: 14,
    strike: 8,
    follow: 10,
    guard: 14,
  };
  const [angleX, angleY] = angles[pose.weapon];
  const length = lengths[pose.weapon];
  const fromX = handX + Math.round(angleX * 2);
  const fromY = handY + Math.round(angleY * 2);
  const toX = handX + Math.round(angleX * length);
  const toY = handY + Math.round(angleY * length);
  drawBlade(raster, fromX, fromY, toX, toY, pose.weapon);

  if (pose.weapon === 'strike') {
    // One clean crescent sells the swing at 32px; the damage itself is still
    // the server's decision, this is only presentation.
    for (let index = 0; index <= 8; index += 1) {
      const t = index / 8;
      const angle = -1.45 + t * 1.2;
      const radius = 8 + t * 3;
      const x = Math.round(handX - 2 + Math.cos(angle) * radius);
      const y = Math.round(handY - 3 + Math.sin(angle) * radius);
      raster.pixel(x, y, P.trailCore);
      raster.pixel(x - 1, y + 1, P.trail);
    }
  }

  if (pose.glow) {
    const glowX = toX + Math.round(angleX * 2);
    const glowY = toY + Math.round(angleY * 2);
    raster.ellipse(glowX, glowY, 2, 2, P.glow);
    raster.pixel(glowX, glowY, P.glowCore);
    raster.ellipse(handX, handY - 3, 1, 1, P.glow);
  }
}

function drawFront(raster: Raster, pose: Pose): void {
  const by = pose.bodyY;
  const lx = pose.leanX;
  // Cape edges behind the shoulders.
  raster.rect(8, 16 + by, 3, 15, P.redDeep);
  raster.rect(21, 16 + by, 3, 15, P.redDeep);
  drawFrontLegs(raster, pose);

  // Tassets and torso; the hem stops above the knee so the walk reads.
  raster.rect(9, 29 + by, 15, 4, P.red);
  raster.rect(9, 29 + by, 2, 4, P.redDeep);
  raster.rect(9, 33 + by, 15, 1, P.gold);
  raster.rect(10 + lx, 17 + by, 13, 13, P.steel);
  raster.rect(10 + lx, 17 + by, 3, 13, P.steelDark);
  raster.rect(11 + lx, 18 + by, 2, 9, P.steelLight);
  raster.rect(14 + lx, 18 + by, 5, 11, P.red);
  raster.rect(14 + lx, 18 + by, 1, 11, P.redDeep);
  raster.rect(15 + lx, 20 + by, 2, 2, P.gold);
  raster.rect(10 + lx, 28 + by, 13, 2, P.leather);
  raster.rect(15 + lx, 28 + by, 3, 2, P.gold);

  raster.rect(14 + lx, 15 + by, 5, 3, P.skinShade);
  drawPauldron(raster, 6, 13 + by);
  drawPauldron(raster, 20, 13 + by);

  raster.rect(7, 19 + by + pose.armSwing, 4, 10, P.steel);
  raster.rect(7, 19 + by + pose.armSwing, 1, 10, P.steelDark);
  raster.rect(7, 27 + by + pose.armSwing, 4, 3, P.leatherLight);

  drawHeadFront(raster, pose);

  const hand: Record<WeaponPose, [number, number]> = {
    rest: [24, 27],
    raised: [23, 20],
    strike: [22, 24],
    follow: [21, 26],
    guard: [23, 23],
  };
  const [handX, handY] = hand[pose.weapon];
  drawWeapon(raster, pose, 'front', handX, handY + by);
}

function drawBack(raster: Raster, pose: Pose): void {
  const by = pose.bodyY;
  const lx = pose.leanX;
  drawFrontLegs(raster, pose);

  // Cloak over the back, split by the belt line.
  raster.rect(8, 15 + by, 17, 20, P.redDeep);
  raster.rect(9, 15 + by, 15, 19, P.red);
  raster.rect(12, 16 + by, 9, 18, P.redDeep);
  raster.rect(9, 33 + by, 15, 2, P.gold);
  raster.rect(15, 18 + by, 3, 14, P.redLight);

  drawPauldron(raster, 6, 13 + by);
  drawPauldron(raster, 20, 13 + by);
  raster.rect(7, 19 + by + pose.armSwing, 4, 10, P.steel);
  raster.rect(7, 19 + by + pose.armSwing, 1, 10, P.steelDark);
  raster.rect(7, 27 + by + pose.armSwing, 4, 3, P.leatherLight);
  raster.rect(23, 19 + by, 4, 10, P.steel);
  raster.rect(23, 27 + by, 4, 3, P.leatherLight);

  const hx = 16 + lx;
  const hy = 3 + by;
  raster.rect(hx - 1, hy - 2, 3, 3, P.red);
  raster.rect(hx - 1, hy - 3, 3, 1, P.goldLight);
  raster.ellipse(hx, hy + 5, 6, 5, P.steel);
  raster.ellipse(hx - 1, hy + 4, 3, 3, P.steelLight);
  raster.rect(hx - 6, hy + 8, 13, 2, P.steelDark);
  raster.rect(hx - 6, hy + 8, 13, 1, P.gold);
  raster.rect(hx - 6, hy + 10, 13, 3, P.steel);
  raster.rect(hx - 2, hy + 10, 4, 3, P.steelDark);
  raster.rect(hx - 4, hy + 13, 8, 1, P.hair);

  const hand: Record<WeaponPose, [number, number]> = {
    rest: [24, 27],
    raised: [23, 20],
    strike: [22, 24],
    follow: [21, 26],
    guard: [23, 23],
  };
  const [handX, handY] = hand[pose.weapon];
  drawWeapon(raster, pose, 'back', handX, handY + by);
}

function drawSide(raster: Raster, pose: Pose): void {
  const by = pose.bodyY;
  const lx = pose.leanX;
  // Cape trailing behind the motion.
  raster.rect(7, 16 + by, 5, 17, P.redDeep);
  raster.rect(7, 31 + by, 5, 2, P.red);
  raster.rect(8, 17 + by, 2, 12, P.red);

  const frontX = 17 + pose.stride;
  const backX = 11 - pose.stride;
  raster.rect(backX, 32, 4, 12 - pose.stepL, P.steelDark);
  raster.rect(backX - 1, 43 - pose.stepL, 6, 2, P.leather);
  raster.rect(frontX, 32, 4, 13 - pose.stepR, P.steel);
  raster.rect(frontX, 32, 1, 13 - pose.stepR, P.steelLight);
  raster.rect(frontX - 1, 44 - pose.stepR, 6, 2, P.leather);

  raster.rect(12 + lx, 17 + by, 9, 13, P.steel);
  raster.rect(12 + lx, 17 + by, 2, 13, P.steelDark);
  raster.rect(14 + lx, 18 + by, 4, 11, P.red);
  raster.rect(12 + lx, 28 + by, 9, 2, P.leather);
  raster.rect(14 + lx, 28 + by, 2, 2, P.gold);

  raster.rect(10 + lx, 19 + by + pose.armSwing, 3, 10, P.steelDark);
  raster.rect(10 + lx, 27 + by + pose.armSwing, 3, 3, P.leatherLight);
  drawPauldron(raster, 15, 13 + by);

  drawHeadSide(raster, pose);

  const hand: Record<WeaponPose, [number, number]> = {
    rest: [23, 27],
    raised: [23, 21],
    strike: [24, 24],
    follow: [21, 26],
    guard: [23, 24],
  };
  const [handX, handY] = hand[pose.weapon];
  drawWeapon(raster, pose, 'side', handX, handY + by);
}

function drawDeath(raster: Raster, frame: number): void {
  if (frame === 0) {
    // Knees buckle; the silhouette compresses toward the ground.
    raster.rect(12, 32, 9, 12, P.steel);
    raster.rect(12, 32, 2, 12, P.steelDark);
    raster.rect(11, 41, 12, 4, P.redDeep);
    raster.rect(16, 30, 9, 10, P.red);
    raster.rect(19, 22, 8, 8, P.steel);
    raster.rect(19, 20, 8, 3, P.hair);
    raster.rect(22, 21, 2, 6, P.hair);
    raster.rect(9, 33, 4, 8, P.steelDark);
    raster.rect(24, 34, 3, 8, P.steel);
    raster.rect(5, 38, 12, 2, P.steelLight);
    return;
  }
  // Lying flat, anchored to the ground with the sword dropped beside.
  raster.rect(6, 41, 17, 5, P.red);
  raster.rect(6, 44, 17, 2, P.redDeep);
  raster.rect(11, 40, 8, 2, P.steel);
  raster.rect(22, 39, 7, 6, P.steel);
  raster.rect(23, 38, 6, 2, P.hair);
  raster.rect(27, 40, 2, 1, P.skin);
  raster.rect(2, 42, 5, 3, P.steelDark);
  raster.rect(2, 44, 5, 1, P.leather);
  raster.rect(4, 46, 12, 1, P.steelLight);
  raster.rect(14, 38, 8, 1, P.gold);
}

function drawBase(view: View, clip: Clip, frame: number): Raster {
  const raster = new Raster(FRAME_WIDTH, FRAME_HEIGHT);
  if (clip === 'death') {
    drawDeath(raster, frame);
    lightTopEdges(raster, 1.14);
    shadeBottomEdges(raster, 0.86);
    outlineSilhouette(raster, P.outline);
    groundShadow(raster, 16, 46, 7, 2, P.shadow);
    return raster;
  }
  const pose = poseFor(clip, frame);
  if (view === 'front') {
    drawFront(raster, pose);
  } else if (view === 'back') {
    drawBack(raster, pose);
  } else {
    drawSide(raster, pose);
  }
  lightTopEdges(raster, 1.14);
  shadeBottomEdges(raster, 0.86);
  outlineSilhouette(raster, P.outline);
  groundShadow(raster, 16, 46, 7, 2, P.shadow);
  return raster;
}

function viewFor(direction: Direction): { view: View; shear: number; mirror: boolean } {
  switch (direction) {
    case 's':
      return { view: 'front', shear: 0, mirror: false };
    case 'se':
      return { view: 'front', shear: 1, mirror: false };
    case 'sw':
      return { view: 'front', shear: 1, mirror: true };
    case 'n':
      return { view: 'back', shear: 0, mirror: false };
    case 'ne':
      return { view: 'back', shear: 1, mirror: false };
    case 'nw':
      return { view: 'back', shear: 1, mirror: true };
    case 'e':
      return { view: 'side', shear: 0, mirror: false };
    case 'w':
    default:
      return { view: 'side', shear: 0, mirror: true };
  }
}

function renderFrame(direction: Direction, clip: Clip, frame: number): Raster {
  const { view, shear, mirror } = viewFor(direction);
  const raster = drawBase(view, clip, frame);
  if (shear !== 0) {
    shearTop(raster, 24, shear);
  }
  if (!mirror) {
    return raster;
  }
  const mirrored = new Raster(FRAME_WIDTH, FRAME_HEIGHT);
  mirrored.mirrorFrom(raster);
  return mirrored;
}

function clipForColumn(column: number): { clip: Clip; frame: number } {
  for (const [clip, frames] of Object.entries(CLIP_FRAMES)) {
    const index = frames.indexOf(column);
    if (index >= 0) {
      return { clip: clip as Clip, frame: index };
    }
  }
  throw new Error(`no clip owns column ${String(column)}`);
}

function renderSheet(): Raster {
  const sheet = new Raster(FRAME_WIDTH * FRAME_COLUMNS, FRAME_HEIGHT * DIRECTIONS.length);
  DIRECTIONS.forEach((direction, row) => {
    for (let column = 0; column < FRAME_COLUMNS; column += 1) {
      const { clip, frame } = clipForColumn(column);
      blitFrame(sheet, renderFrame(direction, clip, frame), row, column, FRAME_COLUMNS);
    }
  });
  return sheet;
}

const outputDirectory = join(dirname(fileURLToPath(import.meta.url)), 'generated');
mkdirSync(outputDirectory, { recursive: true });
const file = join(outputDirectory, 'hero_warrior.png');
writeFileSync(file, encodePng(renderSheet()));
process.stdout.write(`wrote ${file}\n`);

export { renderFrame, FRAME_COLUMNS, FRAME_HEIGHT, FRAME_WIDTH, DIRECTIONS };
