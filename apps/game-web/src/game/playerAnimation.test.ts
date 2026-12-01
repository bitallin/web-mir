import { describe, expect, it } from 'vitest';

import type { CharacterAnimations } from '@web-legend/contracts';

import {
  animationFor,
  directionRowFor,
  frameIndexFor,
  oneShotMs,
  resolveClip,
} from './playerAnimation';

const animations: CharacterAnimations = {
  idle: { frames: [0], frameMs: 400, loop: true },
  walk: { frames: [1, 2], frameMs: 100, loop: true },
  attack: { frames: [3, 4], frameMs: 120, loop: false },
  death: { frames: [8, 9], frameMs: 240, loop: false },
};

describe('player animation clips', () => {
  it('prefers death over movement and one-shot clips', () => {
    expect(
      resolveClip({ alive: false, moving: true, oneShot: { clip: 'attack', endMs: 10_000 } }, 0),
    ).toBe('death');
  });

  it('plays a one-shot clip until it ends, then returns to the walk', () => {
    const oneShot = { clip: 'attack' as const, endMs: 500 };
    expect(resolveClip({ alive: true, moving: true, oneShot }, 100)).toBe('attack');
    expect(resolveClip({ alive: true, moving: true, oneShot }, 500)).toBe('walk');
  });

  it('stands idle when no clip is active and the player is still', () => {
    expect(resolveClip({ alive: true, moving: false, oneShot: null }, 0)).toBe('idle');
  });

  it('breaks into run only after the caller meets the sprint threshold', () => {
    expect(resolveClip({ alive: true, moving: true, running: true, oneShot: null }, 0)).toBe(
      'run',
    );
    expect(resolveClip({ alive: true, moving: true, running: false, oneShot: null }, 0)).toBe(
      'walk',
    );
  });

  it('recovers from death when the snapshot reports the player alive again', () => {
    // Respawn events are private to the revived player, so onlookers only see
    // the authoritative snapshot flip back to alive.
    expect(resolveClip({ alive: true, moving: false, oneShot: null }, 60_000)).toBe('idle');
  });

  it('loops a walking clip across its frames', () => {
    const walk = animations.walk;
    if (walk === undefined) {
      throw new Error('walk clip is missing');
    }
    expect(frameIndexFor(walk, 0)).toBe(1);
    expect(frameIndexFor(walk, 99)).toBe(1);
    expect(frameIndexFor(walk, 100)).toBe(2);
    expect(frameIndexFor(walk, 200)).toBe(1);
  });

  it('holds the last frame of a one-shot clip instead of wrapping', () => {
    const attack = animations.attack;
    if (attack === undefined) {
      throw new Error('attack clip is missing');
    }
    expect(frameIndexFor(attack, 0)).toBe(3);
    expect(frameIndexFor(attack, 120)).toBe(4);
    expect(frameIndexFor(attack, 10_000)).toBe(4);
  });

  it('returns a single frame without waiting for its frame time', () => {
    const idle = animations.idle;
    if (idle === undefined) {
      throw new Error('idle clip is missing');
    }
    expect(frameIndexFor(idle, 0)).toBe(0);
    expect(frameIndexFor(idle, 1_000)).toBe(0);
  });

  it('reports the full one-shot duration and zero for a missing clip', () => {
    expect(oneShotMs(animations, 'attack')).toBe(240);
    expect(oneShotMs(animations, 'cast')).toBe(0);
    expect(animationFor(animations, 'cast')).toBeUndefined();
  });
});

describe('character direction rows', () => {
  const directions = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const;

  it('maps all eight facings to their declared rows', () => {
    for (let facing = 0; facing < directions.length; facing += 1) {
      expect(directionRowFor(facing, directions)).toBe(facing);
    }
  });

  it('resolves by direction name when the manifest reorders rows', () => {
    const reordered = ['s', 'n', 'e', 'w', 'ne', 'se', 'sw', 'nw'] as const;
    expect(directionRowFor(2, reordered)).toBe(0);
    expect(directionRowFor(0, reordered)).toBe(1);
  });

  it('falls back to the first row when a direction is missing', () => {
    expect(directionRowFor(4, ['n', 'e', 's', 'w'])).toBe(0);
  });
});
