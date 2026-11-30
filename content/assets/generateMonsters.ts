/**
 * Hand-authored monster sheets for the combat vertical slice.
 *
 * Only the forest wolf is a "complete" eight-direction monster (idle, walk,
 * attack, hurt, death). Every other template keeps the graphics silhouette in
 * `MonsterVisual` until its own master is approved, so this file never turns
 * the whole monster roster into half-finished art.
 *
 * Frame grid (12 columns x 8 rows, 40x40):
 *   idle 0-1 | walk 2-5 | attack 6-8 | hurt 9 | death 10-11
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

const FRAME_WIDTH = 40;
const FRAME_HEIGHT = 40;
const FRAME_COLUMNS = 12;
const DIRECTIONS = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const;

type Direction = (typeof DIRECTIONS)[number];
type Clip = 'idle' | 'walk' | 'attack' | 'hurt' | 'death';
type View = 'front' | 'side' | 'back';

const CLIP_FRAMES: Record<Clip, number[]> = {
  idle: [0, 1],
  walk: [2, 3, 4, 5],
  attack: [6, 7, 8],
  hurt: [9],
  death: [10, 11],
};

const P = {
  outline: rgb(0x14161a),
  furDark: rgb(0x3d444b),
  fur: rgb(0x6b737b),
  furLight: rgb(0x9aa3ab),
  belly: rgb(0xc3c8cc),
  eye: rgb(0xe8b23c),
  eyeDark: rgb(0x2a2214),
  mouth: rgb(0x6e2a26),
  tooth: rgb(0xf1ead9),
  nose: rgb(0x1a1c20),
  shadow: withAlpha(rgb(0x05070a), 60),
} satisfies Record<string, Rgba>;

type Pose = {
  bodyY: number;
  /** Side-view horizontal offset of the head, in pixels. */
  headDX: number;
  /** Side-view stride for the near/far leg pairs. */
  strideFront: number;
  strideBack: number;
  liftFront: number;
  liftBack: number;
  jawOpen: boolean;
  earsBack: boolean;
};

function poseFor(clip: Clip, frame: number): Pose {
  const base: Pose = {
    bodyY: 0,
    headDX: 0,
    strideFront: 0,
    strideBack: 0,
    liftFront: 0,
    liftBack: 0,
    jawOpen: false,
    earsBack: false,
  };
  switch (clip) {
    case 'idle':
      return { ...base, bodyY: frame === 0 ? 0 : 1 };
    case 'walk': {
      const strides = [3, 1, -3, -1];
      return {
        ...base,
        bodyY: frame % 2 === 0 ? 0 : -1,
        strideFront: strides[frame] ?? 0,
        strideBack: -(strides[frame] ?? 0),
        liftFront: frame === 2 ? 1 : 0,
        liftBack: frame === 0 ? 1 : 0,
      };
    }
    case 'attack':
      if (frame === 0) {
        return { ...base, bodyY: 1, headDX: -1 };
      }
      if (frame === 1) {
        return { ...base, bodyY: -1, headDX: 2, jawOpen: true, strideFront: 2 };
      }
      return { ...base, headDX: 1, jawOpen: true };
    case 'hurt':
      return { ...base, bodyY: 1, headDX: -2, earsBack: true };
    case 'death':
      return base;
    default:
      return base;
  }
}

function tail(raster: Raster, x: number, y: number, up: boolean): void {
  const dy = up ? -1 : 1;
  raster.line(x, y, x - 5, y + dy * 5, P.furDark);
  raster.line(x, y + 1, x - 4, y + dy * 5 + 1, P.fur);
  raster.line(x, y + 2, x - 6, y + dy * 5 + 2, P.furDark);
  raster.pixel(x - 6, y + dy * 5 + 1, P.furLight);
  raster.pixel(x - 7, y + dy * 5 + 2, P.fur);
}

function drawSide(raster: Raster, pose: Pose): void {
  const by = pose.bodyY;
  const fx = pose.strideFront;
  const bx = pose.strideBack;
  tail(raster, 11, 26 + by, true);

  // Far legs first, then the body, then the near legs.
  raster.rect(12 + bx, 31, 3, 7 - pose.liftBack, P.furDark);
  raster.rect(11 + bx, 37 - pose.liftBack, 5, 2, P.furDark);
  raster.rect(25 + fx, 31, 3, 7 - pose.liftFront, P.furDark);
  raster.rect(24 + fx, 37 - pose.liftFront, 5, 2, P.furDark);

  raster.rect(9, 24 + by, 22, 7, P.fur);
  raster.ellipse(9, 27 + by, 3, 4, P.fur);
  raster.ellipse(30, 27 + by, 3, 4, P.fur);
  raster.rect(10, 29 + by, 20, 3, P.belly);
  raster.rect(10, 24 + by, 18, 1, P.furLight);

  raster.rect(15 + bx, 31, 4, 7 - pose.liftBack, P.fur);
  raster.rect(14 + bx, 37 - pose.liftBack, 6, 2, P.furLight);
  raster.rect(28 + fx, 31, 4, 7 - pose.liftFront, P.fur);
  raster.rect(27 + fx, 37 - pose.liftFront, 6, 2, P.furLight);

  // Shoulder ruff and the neck that carries the head forward.
  raster.ellipse(30, 25 + by, 4, 5, P.furLight);
  const hx = 33 + pose.headDX;
  raster.rect(hx - 2, 22 + by, 4, 5, P.fur);
  raster.ellipse(hx + 1, 21 + by, 4, 4, P.fur);
  raster.rect(hx + 3, 22 + by, 3, 3, P.furLight);
  raster.pixel(hx + 5, 22 + by, P.nose);
  if (pose.jawOpen) {
    raster.rect(hx + 3, 25 + by, 3, 1, P.mouth);
    raster.pixel(hx + 4, 25 + by, P.tooth);
  } else {
    raster.rect(hx + 3, 25 + by, 3, 1, P.fur);
  }
  if (pose.earsBack) {
    raster.rect(hx - 3, 18 + by, 4, 2, P.furDark);
    raster.rect(hx + 1, 18 + by, 4, 2, P.furDark);
  } else {
    raster.rect(hx - 3, 17 + by, 3, 4, P.furDark);
    raster.rect(hx - 2, 15 + by, 1, 3, P.furDark);
    raster.rect(hx + 1, 18 + by, 3, 3, P.furDark);
    raster.rect(hx + 2, 16 + by, 1, 3, P.furDark);
  }
  raster.pixel(hx + 2, 20 + by, P.eye);
}

function drawFront(raster: Raster, pose: Pose): void {
  const by = pose.bodyY;
  const lx = pose.headDX;
  tail(raster, 27, 30 + by, true);

  raster.rect(12, 33, 3, 5, P.furDark);
  raster.rect(11, 37, 5, 2, P.furDark);
  raster.rect(25, 33, 3, 5, P.furDark);
  raster.rect(24, 37, 5, 2, P.furDark);

  raster.ellipse(20, 28 + by, 8, 7, P.furDark);
  raster.rect(13, 25 + by, 14, 8, P.fur);
  raster.ellipse(20, 31 + by, 6, 4, P.belly);
  raster.rect(13, 25 + by, 14, 1, P.furLight);

  raster.rect(15 + pose.liftFront, 32, 4, 7 - pose.liftFront, P.fur);
  raster.rect(14 + pose.liftFront, 37 - pose.liftFront, 6, 2, P.furLight);
  raster.rect(21 + pose.liftBack, 32, 4, 7 - pose.liftBack, P.fur);
  raster.rect(20 + pose.liftBack, 37 - pose.liftBack, 6, 2, P.furLight);

  raster.ellipse(20 + lx, 25 + by, 6, 5, P.furLight);

  const hx = 20 + lx;
  raster.rect(hx - 4, 15 + by, 9, 9, P.fur);
  raster.ellipse(hx, 15 + by, 4, 3, P.fur);
  raster.ellipse(hx, 14 + by, 3, 2, P.furLight);
  if (pose.earsBack) {
    raster.rect(hx - 6, 11 + by, 4, 2, P.furDark);
    raster.rect(hx + 2, 11 + by, 4, 2, P.furDark);
  } else {
    raster.rect(hx - 6, 10 + by, 3, 5, P.furDark);
    raster.rect(hx - 5, 8 + by, 1, 3, P.furDark);
    raster.rect(hx + 3, 10 + by, 3, 5, P.furDark);
    raster.rect(hx + 4, 8 + by, 1, 3, P.furDark);
  }
  raster.ellipse(hx, 22 + by, 3, 2, P.furLight);
  raster.pixel(hx, 21 + by, P.nose);
  raster.pixel(hx - 2, 17 + by, P.eye);
  raster.pixel(hx + 2, 17 + by, P.eye);
  if (pose.jawOpen) {
    raster.rect(hx - 2, 24 + by, 5, 1, P.mouth);
    raster.pixel(hx - 1, 24 + by, P.tooth);
    raster.pixel(hx + 1, 24 + by, P.tooth);
  }
}

function drawBack(raster: Raster, pose: Pose): void {
  const by = pose.bodyY;
  const lx = pose.headDX;
  tail(raster, 20, 26 + by, true);

  raster.rect(12, 33, 3, 5, P.furDark);
  raster.rect(11, 37, 5, 2, P.furDark);
  raster.rect(25, 33, 3, 5, P.furDark);
  raster.rect(24, 37, 5, 2, P.furDark);

  raster.ellipse(20, 28 + by, 8, 7, P.fur);
  raster.rect(13, 25 + by, 14, 8, P.furDark);
  raster.rect(14, 25 + by, 12, 1, P.fur);

  raster.rect(15 + pose.liftFront, 32, 4, 7 - pose.liftFront, P.furDark);
  raster.rect(14 + pose.liftFront, 37 - pose.liftFront, 6, 2, P.furDark);
  raster.rect(21 + pose.liftBack, 32, 4, 7 - pose.liftBack, P.furDark);
  raster.rect(20 + pose.liftBack, 37 - pose.liftBack, 6, 2, P.furDark);

  const hx = 20 + lx;
  raster.rect(hx - 4, 15 + by, 9, 9, P.furDark);
  raster.ellipse(hx, 15 + by, 4, 3, P.fur);
  if (pose.earsBack) {
    raster.rect(hx - 6, 11 + by, 4, 2, P.furDark);
    raster.rect(hx + 2, 11 + by, 4, 2, P.furDark);
  } else {
    raster.rect(hx - 6, 10 + by, 3, 5, P.furDark);
    raster.rect(hx - 5, 8 + by, 1, 3, P.furDark);
    raster.rect(hx + 3, 10 + by, 3, 5, P.furDark);
    raster.rect(hx + 4, 8 + by, 1, 3, P.furDark);
  }
  raster.ellipse(hx, 23 + by, 4, 3, P.fur);
}

function drawDeath(raster: Raster, frame: number): void {
  if (frame === 0) {
    // Collapse: the body folds, the head drops, the tail curls.
    raster.ellipse(20, 33, 12, 4, P.fur);
    raster.ellipse(19, 34, 10, 2, P.belly);
    raster.ellipse(30, 30, 4, 4, P.furDark);
    raster.rect(28, 30, 5, 2, P.mouth);
    raster.rect(13, 34, 3, 4, P.furDark);
    raster.rect(24, 34, 3, 4, P.furDark);
    raster.line(9, 33, 5, 32, P.furDark);
    return;
  }
  // Lying flat, head on the ground, legs stretched.
  raster.ellipse(20, 35, 14, 3, P.fur);
  raster.ellipse(18, 36, 11, 1, P.belly);
  raster.ellipse(33, 34, 4, 3, P.furDark);
  raster.pixel(36, 33, P.nose);
  raster.rect(30, 36, 4, 1, P.mouth);
  raster.line(11, 36, 8, 38, P.furDark);
  raster.line(16, 36, 14, 38, P.furDark);
  raster.line(22, 36, 21, 38, P.furDark);
  raster.line(27, 36, 27, 38, P.furDark);
  raster.line(7, 34, 3, 33, P.furLight);
}

function drawBase(view: View, clip: Clip, frame: number): Raster {
  const raster = new Raster(FRAME_WIDTH, FRAME_HEIGHT);
  if (clip === 'death') {
    drawDeath(raster, frame);
  } else {
    const pose = poseFor(clip, frame);
    if (view === 'front') {
      drawFront(raster, pose);
    } else if (view === 'back') {
      drawBack(raster, pose);
    } else {
      drawSide(raster, pose);
    }
  }
  lightTopEdges(raster, 1.12);
  shadeBottomEdges(raster, 0.85);
  outlineSilhouette(raster, P.outline);
  groundShadow(raster, 20, 38, 11, 2, P.shadow);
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
    shearTop(raster, 22, shear);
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
const file = join(outputDirectory, 'monster_forest_wolf.png');
writeFileSync(file, encodePng(renderSheet()));
process.stdout.write(`wrote ${file}\n`);

export { renderFrame, FRAME_COLUMNS, FRAME_HEIGHT, FRAME_WIDTH, DIRECTIONS };
