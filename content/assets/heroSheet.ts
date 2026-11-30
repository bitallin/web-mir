/**
 * Shared frame grid and direction assembly for hand-authored hero sheets.
 *
 * Each class owns its drawing code (`drawBase`); this module owns the parts
 * that must never drift between classes: the 16-column clip table, the eight
 * direction rows, and the front/back/side + shear + mirror transform that
 * turns three drawn views into eight directions.
 */
import { blitFrame, shearTop } from './pixelArt';
import { Raster } from './raster';

export const HERO_FRAME_WIDTH = 32;
export const HERO_FRAME_HEIGHT = 48;
export const HERO_FRAME_COLUMNS = 16;

export const HERO_DIRECTIONS = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const;

export type HeroDirection = (typeof HERO_DIRECTIONS)[number];
export type HeroClip = 'idle' | 'walk' | 'attack' | 'cast' | 'hurt' | 'death';
export type HeroView = 'front' | 'side' | 'back';

/** Column owners. Keep in sync with the manifest clip table. */
export const HERO_CLIP_FRAMES: Record<HeroClip, number[]> = {
  idle: [0, 1],
  walk: [2, 3, 4, 5],
  attack: [6, 7, 8, 9],
  cast: [10, 11, 12],
  hurt: [13],
  death: [14, 15],
};

type DirectionView = {
  view: HeroView;
  /** Rows above `shearY` shift by `shear` pixels to suggest a turned torso. */
  shear: number;
  mirror: boolean;
};

export const HERO_SHEAR_Y = 24;

export function heroViewFor(direction: HeroDirection): DirectionView {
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

export type DrawBase = (view: HeroView, clip: HeroClip, frame: number) => Raster;

/** Draws one view, then applies the direction's shear/mirror. */
export function sheetFrame(
  direction: HeroDirection,
  clip: HeroClip,
  frame: number,
  drawBase: DrawBase,
): Raster {
  const { view, shear, mirror } = heroViewFor(direction);
  const raster = drawBase(view, clip, frame);
  if (shear !== 0) {
    shearTop(raster, HERO_SHEAR_Y, shear);
  }
  if (!mirror) {
    return raster;
  }
  const mirrored = new Raster(HERO_FRAME_WIDTH, HERO_FRAME_HEIGHT);
  mirrored.mirrorFrom(raster);
  return mirrored;
}

export function heroClipForColumn(column: number): { clip: HeroClip; frame: number } {
  for (const [clip, frames] of Object.entries(HERO_CLIP_FRAMES)) {
    const index = frames.indexOf(column);
    if (index >= 0) {
      return { clip: clip as HeroClip, frame: index };
    }
  }
  throw new Error(`no clip owns column ${String(column)}`);
}

export function heroSheet(drawBase: DrawBase): Raster {
  const sheet = new Raster(
    HERO_FRAME_WIDTH * HERO_FRAME_COLUMNS,
    HERO_FRAME_HEIGHT * HERO_DIRECTIONS.length,
  );
  HERO_DIRECTIONS.forEach((direction, row) => {
    for (let column = 0; column < HERO_FRAME_COLUMNS; column += 1) {
      const { clip, frame } = heroClipForColumn(column);
      blitFrame(
        sheet,
        sheetFrame(direction, clip, frame, drawBase),
        row,
        column,
        HERO_FRAME_COLUMNS,
      );
    }
  });
  return sheet;
}
