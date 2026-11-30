import { describe, expect, it } from 'vitest';
import type { AssetCharacter, AssetManifest } from '@web-legend/contracts';

import {
  characterForClass,
  monsterSheets,
  monsterTemplateId,
  sheetIdForClass,
} from './assetRegistry';

const DIRECTIONS = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const;

function character(id: string, image: string, kind: AssetCharacter['kind']): AssetCharacter {
  return {
    id,
    image,
    frameWidth: 32,
    frameHeight: 48,
    directions: [...DIRECTIONS],
    frames: 2,
    kind,
  };
}

function manifest(overrides: Partial<AssetManifest> = {}): AssetManifest {
  return {
    version: 'test',
    tilesets: {},
    characters: {
      warrior: character('warrior', 'class_warrior.png', 'procedural-placeholder'),
      mage: character('mage', 'class_mage.png', 'procedural-placeholder'),
      hero_warrior: character('hero_warrior', 'hero_warrior.png', 'hand-authored'),
      monster_forest_wolf: character(
        'monster_forest_wolf',
        'monster_forest_wolf.png',
        'hand-authored',
      ),
    },
    itemIcons: {
      image: 'item_icons.png',
      style: 'procedural-placeholder',
      size: 32,
      columns: 1,
      rows: 1,
      templates: {},
      kinds: { weapon: 0, armor: 0, consumable: 0, material: 0 },
      fallback: 0,
    },
    maps: {},
    ...overrides,
  };
}

describe('class sheet resolution', () => {
  it('uses the manifest override for a class that has a reviewed master', () => {
    const value = manifest({ classSheets: { warrior: 'hero_warrior' } });
    expect(sheetIdForClass('warrior', value)).toBe('hero_warrior');
    expect(characterForClass('warrior', value)?.character.kind).toBe('hand-authored');
  });

  it('falls back to the class id when no override is declared', () => {
    const value = manifest();
    expect(sheetIdForClass('mage', value)).toBe('mage');
    expect(characterForClass('mage', value)?.character.image).toBe('class_mage.png');
  });

  it('falls back to the class sheet when an override points at a missing character', () => {
    // The schema rejects this manifest, but the resolver stays defensive so a
    // partially deployed asset bundle cannot blank every player of a class.
    const value = manifest({ classSheets: { mage: 'hero_mage' } });
    expect(characterForClass('mage', value)?.character.image).toBe('class_mage.png');
  });

  it('returns null for a class with no sheet at all', () => {
    expect(characterForClass('priest', manifest())).toBeNull();
  });
});

describe('monster sheet discovery', () => {
  it('recognises the monster prefix and ignores player sheets', () => {
    expect(monsterTemplateId('monster_forest_wolf')).toBe('forest_wolf');
    expect(monsterTemplateId('hero_warrior')).toBeNull();
  });

  it('lists every animated monster without a hard-coded roster', () => {
    expect(monsterSheets(manifest())).toEqual([
      expect.objectContaining({ templateId: 'forest_wolf' }),
    ]);
  });
});
