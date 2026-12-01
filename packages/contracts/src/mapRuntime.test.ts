import { describe, expect, it } from 'vitest';

import rawAssetManifest from '../../../content/assets/manifest.json';
import { assetManifestSchema } from './assets';
import {
  ASHEN_ALTAR_MAP,
  MAP_MANIFESTS,
  RUINED_FIELDS_MAP,
  STARTER_TOWN_MAP,
  STARTER_TOWN_MAP_ID,
  STARTER_WILDS_MAP,
  findMapManifest,
} from './maps';
import {
  isPvpEnabled,
  mapIdFromRoomName,
  mapRuntimeManifestSchema,
  worldRoomNameFor,
} from './mapRuntime';
import { chatSendSchema, sessionTransferSchema } from './realtime';

describe('compiled maps', () => {
  it('loads every compiled map and resolves them by id', () => {
    expect(MAP_MANIFESTS.map((map) => map.mapId).sort()).toEqual([
      'ashen_altar',
      'ruined_fields',
      'starter_town',
      'starter_wilds',
    ]);
    expect(findMapManifest(STARTER_TOWN_MAP_ID)).toBe(STARTER_TOWN_MAP);
    expect(findMapManifest('missing_map')).toBeUndefined();
    expect(STARTER_TOWN_MAP.portals[0]?.targetMapId).toBe(STARTER_WILDS_MAP.mapId);
    expect(STARTER_WILDS_MAP.portals[0]?.targetMapId).toBe(STARTER_TOWN_MAP.mapId);
  });

  it('links the town to the ruins in both directions', () => {
    const townToRuins = STARTER_TOWN_MAP.portals.find(
      (portal) => portal.targetMapId === RUINED_FIELDS_MAP.mapId,
    );
    const ruinsToTown = RUINED_FIELDS_MAP.portals.find(
      (portal) => portal.targetMapId === STARTER_TOWN_MAP.mapId,
    );
    expect(townToRuins).toBeDefined();
    expect(ruinsToTown).toBeDefined();
    // Arrival sits next to the return portal so the player never lands on it.
    expect(ruinsToTown?.targetTile).not.toEqual(townToRuins?.tile);
    expect(
      Math.abs((ruinsToTown?.targetTile.x ?? 0) - (townToRuins?.tile.x ?? 0)) +
        Math.abs((ruinsToTown?.targetTile.y ?? 0) - (townToRuins?.tile.y ?? 0)),
    ).toBe(1);
    expect(RUINED_FIELDS_MAP.pvpMode).toBe('open');
    for (const portal of [...STARTER_TOWN_MAP.portals, ...RUINED_FIELDS_MAP.portals]) {
      expect(MAP_MANIFESTS.some((map) => map.mapId === portal.targetMapId)).toBe(true);
    }
  });

  it('compiles the town as a safe zone and the wilds as open pvp', () => {
    expect(STARTER_TOWN_MAP.pvpMode).toBe('none');
    expect(STARTER_WILDS_MAP.pvpMode).toBe('open');
    expect(isPvpEnabled(STARTER_TOWN_MAP)).toBe(false);
    expect(isPvpEnabled(STARTER_WILDS_MAP)).toBe(true);
  });

  it('compiles the altar as a dungeon with entry rules', () => {
    expect(ASHEN_ALTAR_MAP.kind).toBe('dungeon');
    expect(ASHEN_ALTAR_MAP.pvpMode).toBe('none');
    expect(ASHEN_ALTAR_MAP.dungeon).toEqual({
      entryMapId: 'starter_town',
      entryNpcId: 'trial_envoy',
      minLevel: 8,
      partyMin: 2,
      partyMax: 3,
    });
    const npc = STARTER_TOWN_MAP.npcPoints.find((point) => point.id === 'trial_envoy');
    expect(npc?.role).toBe('dungeon');
  });

  it('requires entry rules only on dungeon maps', () => {
    const altarWithoutRules = Object.fromEntries(
      Object.entries(ASHEN_ALTAR_MAP).filter(([key]) => key !== 'dungeon'),
    );
    expect(mapRuntimeManifestSchema.safeParse(altarWithoutRules).success).toBe(false);
    expect(
      mapRuntimeManifestSchema.safeParse({
        ...STARTER_TOWN_MAP,
        dungeon: ASHEN_ALTAR_MAP.dungeon,
      }).success,
    ).toBe(false);
  });

  it('rejects layer sizes that do not match the map', () => {
    const broken = {
      ...STARTER_TOWN_MAP,
      layers: {
        ...STARTER_TOWN_MAP.layers,
        ground: STARTER_TOWN_MAP.layers.ground.slice(0, -1),
      },
    };
    expect(mapRuntimeManifestSchema.safeParse(broken).success).toBe(false);
  });

  it('rejects a spawn point on a blocked tile', () => {
    const blockedSpawn = {
      ...STARTER_TOWN_MAP,
      spawnPoints: [{ x: 0, y: 0 }],
    };
    expect(mapRuntimeManifestSchema.safeParse(blockedSpawn).success).toBe(false);
  });

  it('rejects a checksum with the wrong shape', () => {
    const broken = { ...STARTER_TOWN_MAP, checksum: 'not-a-digest' };
    expect(mapRuntimeManifestSchema.safeParse(broken).success).toBe(false);
  });

  it('rejects an unknown pvp mode', () => {
    const broken = { ...STARTER_TOWN_MAP, pvpMode: 'duel-everywhere' };
    expect(mapRuntimeManifestSchema.safeParse(broken).success).toBe(false);
  });
});

describe('room names', () => {
  it('round-trips the map id encoded in a room type', () => {
    const roomName = worldRoomNameFor('starter_town');
    expect(roomName).toBe('world_map:starter_town');
    expect(mapIdFromRoomName(roomName)).toBe('starter_town');
    expect(mapIdFromRoomName('world_map:')).toBeNull();
    expect(mapIdFromRoomName('diagnostics')).toBeNull();
    expect(mapIdFromRoomName('world_map:Bad Id')).toBeNull();
  });
});

describe('chat and transfer messages', () => {
  it('accepts a normal chat message and rejects invalid payloads', () => {
    const valid = {
      protocolVersion: 1,
      clientMessageId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
      message: '有人一起打怪吗？',
    };
    expect(chatSendSchema.safeParse(valid).success).toBe(true);
    expect(chatSendSchema.safeParse({ ...valid, message: 'x'.repeat(121) }).success).toBe(false);
    expect(chatSendSchema.safeParse({ ...valid, message: '   ' }).success).toBe(false);
    expect(chatSendSchema.safeParse({ ...valid, message: 'bad\u0000message' }).success).toBe(false);
    expect(chatSendSchema.safeParse({ ...valid, position: { x: 1, y: 1 } }).success).toBe(false);
  });

  it('accepts a server transfer instruction and rejects bad map ids', () => {
    expect(sessionTransferSchema.safeParse({ mapId: 'starter_wilds', serverTime: 1 }).success).toBe(
      true,
    );
    expect(sessionTransferSchema.safeParse({ mapId: 'Bad Map', serverTime: 1 }).success).toBe(
      false,
    );
    expect(sessionTransferSchema.safeParse({ mapId: 'starter_wilds' }).success).toBe(false);
  });
});

describe('asset manifest', () => {
  it('validates the checked-in placeholder assets', () => {
    const manifest = assetManifestSchema.parse(rawAssetManifest);
    // Alpha 0.5 world art: 66 painted tiles in an 8-column atlas.
    expect(manifest.tilesets.terrain?.tileCount).toBe(66);
    expect(manifest.tilesets.terrain?.columns).toBe(8);
    expect(manifest.tilesets.structures?.tileCount).toBe(6);
    // Sprite tiles must resolve inside the manifest (schema superRefine).
    expect(manifest.tilesets.terrain?.tiles.find((tile) => tile.name === 'tree')?.sprite).toBe(
      'props:1',
    );
    expect(manifest.characters.player_placeholder?.frames).toBe(2);
    expect(manifest.characters.player_placeholder?.directions).toEqual([
      'n',
      'e',
      's',
      'w',
      'ne',
      'se',
      'sw',
      'nw',
    ]);
    expect(Object.keys(manifest.maps).sort()).toEqual([
      'ashen_altar',
      'ruined_fields',
      'starter_town',
      'starter_wilds',
    ]);
  });

  it('gives every class its own sheet and clip table', () => {
    const manifest = assetManifestSchema.parse(rawAssetManifest);
    for (const classId of ['warrior', 'mage', 'taoist']) {
      const character = manifest.characters[classId];
      expect(character?.image).toBe(`class_${classId}.png`);
      expect(character?.directions).toHaveLength(8);
      expect(character?.animations?.walk?.frames).toEqual([1, 2]);
      expect(character?.animations?.death?.frames).toEqual([8, 9]);
      expect(character?.animations?.death?.loop).toBe(false);
    }
  });

  it('keeps the hand-authored slice sheets on the eight-direction grid', () => {
    const manifest = assetManifestSchema.parse(rawAssetManifest);
    const hero = manifest.characters.hero_warrior;
    expect(hero?.kind).toBe('hand-authored');
    expect(hero?.frames).toBe(16);
    expect(hero?.directions).toHaveLength(8);
    expect(hero?.animations?.attack?.frames).toEqual([6, 7, 8, 9]);
    expect(hero?.animations?.death?.loop).toBe(false);

    const mage = manifest.characters.hero_mage;
    expect(mage?.kind).toBe('hand-authored');
    expect(mage?.frames).toBe(16);
    expect(mage?.animations?.cast?.frames).toEqual([10, 11, 12]);

    const taoist = manifest.characters.hero_taoist;
    expect(taoist?.kind).toBe('hand-authored');
    expect(taoist?.frames).toBe(16);
    expect(taoist?.animations?.attack?.frames).toEqual([6, 7, 8, 9]);

    const wolf = manifest.characters.monster_forest_wolf;
    expect(wolf?.kind).toBe('hand-authored');
    expect(wolf?.frameWidth).toBe(96);
    expect(wolf?.frameHeight).toBe(80);
    expect(wolf?.frames).toBe(12);
    expect(wolf?.animations?.attack?.frames).toEqual([6, 7, 8]);
    expect(wolf?.animations?.cast).toBeUndefined();

    // Blender-rendered masters (ADR-066) keep the same row layout at the
    // larger frame size, so scene animation code needs no branch.
    const heroV3 = manifest.characters.hero_warrior_v3;
    expect(heroV3?.kind).toBe('hand-authored');
    expect(heroV3?.frameWidth).toBe(64);
    expect(heroV3?.frameHeight).toBe(96);
    // ADR-069: 32 columns, clip table follows docs/ART_BASELINE.md.
    expect(heroV3?.frames).toBe(32);
    expect(heroV3?.animations?.idle?.frames).toEqual([0, 1, 2, 3]);
    expect(heroV3?.animations?.walk?.frames).toEqual([4, 5, 6, 7, 8, 9]);
    expect(heroV3?.animations?.death?.frames).toEqual([24, 25, 26, 27, 28, 29]);
    // The second reviewed look reuses the same row/clip layout (ADR-067).
    expect(manifest.characters.hero_warrior_v3_azure?.animations?.attack?.frames).toEqual([
      10, 11, 12, 13, 14, 15,
    ]);

    for (const id of ['hero_mage_v2', 'hero_taoist_v2'] as const) {
      const sheet = manifest.characters[id];
      expect(sheet?.frameWidth).toBe(64);
      expect(sheet?.frameHeight).toBe(96);
      expect(sheet?.animations?.cast?.frames).toEqual([10, 11, 12]);
    }

    const slime = manifest.characters.monster_wild_slime;
    expect(slime?.frameWidth).toBe(64);
    expect(slime?.frameHeight).toBe(64);
    expect(slime?.frames).toBe(10);
    expect(slime?.animations?.death?.frames).toEqual([9]);
  });

  it('exposes scene props as a manifest tileset', () => {
    const manifest = assetManifestSchema.parse(rawAssetManifest);
    const props = manifest.tilesets.props;
    expect(props?.tileWidth).toBe(128);
    expect(props?.tileHeight).toBe(192);
    expect(props?.tiles.map((tile) => tile.name)).toEqual([
      'tree_oak',
      'tree_dark',
      'tree_pine',
      'tree_dead',
      'bush',
      'rock',
      'stump',
      'pillar',
      'wall',
      'fence',
      'torch',
      'signpost',
      'tree_oak_2',
      'tree_dark_2',
    ]);
  });

  it('maps a class to an override sheet and rejects dangling references', () => {
    const manifest = assetManifestSchema.parse(rawAssetManifest);
    expect(manifest.classSheets?.warrior).toBe('hero_base_v1_body');
    expect(manifest.classSheets?.mage).toBe('hero_base_v1_body');
    expect(manifest.classSheets?.taoist).toBe('hero_base_v1_body');
    const broken = {
      ...manifest,
      classSheets: { warrior: 'hero_missing' },
    };
    expect(assetManifestSchema.safeParse(broken).success).toBe(false);
  });

  it('rejects a clip that points past the sheet width', () => {
    const manifest = assetManifestSchema.parse(rawAssetManifest);
    const warrior = manifest.characters.warrior;
    if (warrior === undefined) {
      throw new Error('warrior character is missing');
    }
    const broken = {
      ...manifest,
      characters: {
        ...manifest.characters,
        warrior: {
          ...warrior,
          animations: { ...warrior.animations, idle: { frames: [10], frameMs: 100, loop: true } },
        },
      },
    };
    expect(assetManifestSchema.safeParse(broken).success).toBe(false);
  });

  it('rejects a clip that repeats a frame', () => {
    const manifest = assetManifestSchema.parse(rawAssetManifest);
    const mage = manifest.characters.mage;
    if (mage === undefined) {
      throw new Error('mage character is missing');
    }
    const broken = {
      ...manifest,
      characters: {
        ...manifest.characters,
        mage: {
          ...mage,
          animations: { ...mage.animations, walk: { frames: [1, 1], frameMs: 100, loop: true } },
        },
      },
    };
    expect(assetManifestSchema.safeParse(broken).success).toBe(false);
  });

  it('accepts a 36-column sheet and rejects frame numbers past it', () => {
    const manifest = assetManifestSchema.parse(rawAssetManifest);
    const hero = manifest.characters.hero_warrior_v3;
    if (hero === undefined) {
      throw new Error('hero_warrior_v3 is missing');
    }
    // The widest allowed sheet (ADR-071: idle/walk/run/attack/skill/hurt/death).
    expect(
      assetManifestSchema.safeParse({
        ...manifest,
        characters: {
          ...manifest.characters,
          hero_warrior_v3: { ...hero, frames: 36 },
        },
      }).success,
    ).toBe(true);

    const tooWide = {
      ...manifest,
      characters: {
        ...manifest.characters,
        hero_warrior_v3: { ...hero, frames: 37 },
      },
    };
    expect(assetManifestSchema.safeParse(tooWide).success).toBe(false);

    const outOfRange = {
      ...manifest,
      characters: {
        ...manifest.characters,
        hero_warrior_v3: {
          ...hero,
          animations: { ...hero.animations, idle: { frames: [36], frameMs: 100, loop: true } },
        },
      },
    };
    expect(assetManifestSchema.safeParse(outOfRange).success).toBe(false);
  });

  it('resolves layered appearance sheets and rejects missing references', () => {
    const manifest = assetManifestSchema.parse(rawAssetManifest);
    const order = ['cape', 'body', 'armor', 'shield', 'helm', 'weapon'];
    const appearance = {
      layerOrder: {
        n: order,
        e: order,
        s: order,
        w: order,
        ne: order,
        se: order,
        sw: order,
        nw: order,
      },
      sets: {
        test_set: { body: 'hero_warrior_v3' },
      },
      weapons: { test_weapon: 'hero_warrior_v3' },
    };
    expect(assetManifestSchema.safeParse({ ...manifest, appearance }).success).toBe(true);
    expect(
      assetManifestSchema.safeParse({
        ...manifest,
        appearance: {
          ...appearance,
          sets: { test_set: { body: 'missing_sheet' } },
        },
      }).success,
    ).toBe(false);
    expect(
      assetManifestSchema.safeParse({
        ...manifest,
        appearance: {
          ...appearance,
          layerOrder: {
            ...appearance.layerOrder,
            n: ['body', 'body', 'body', 'body', 'body', 'body'],
          },
        },
      }).success,
    ).toBe(false);
  });

  it('maps every baseline item and kind inside the icon atlas', () => {
    const manifest = assetManifestSchema.parse(rawAssetManifest);
    const icons = manifest.itemIcons;
    expect(icons.style).toBe('procedural-placeholder');
    const cells = icons.columns * icons.rows;
    const frames = [
      ...Object.values(icons.templates),
      ...Object.values(icons.kinds),
      icons.fallback,
    ];
    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) {
      expect(frame).toBeGreaterThanOrEqual(0);
      expect(frame).toBeLessThan(cells);
    }
    expect(icons.templates.warrior_sword).toBeTypeOf('number');
    expect(Object.keys(icons.kinds).sort()).toEqual(['armor', 'consumable', 'material', 'weapon']);
  });

  it('rejects an item icon frame outside the atlas', () => {
    const manifest = assetManifestSchema.parse(rawAssetManifest);
    const broken = {
      ...manifest,
      itemIcons: {
        ...manifest.itemIcons,
        fallback: manifest.itemIcons.columns * manifest.itemIcons.rows,
      },
    };
    expect(assetManifestSchema.safeParse(broken).success).toBe(false);
  });

  it('requires a fallback icon for every item kind', () => {
    const manifest = assetManifestSchema.parse(rawAssetManifest);
    const broken = {
      ...manifest,
      itemIcons: {
        ...manifest.itemIcons,
        kinds: { weapon: 0, armor: 1, consumable: 2 },
      },
    };
    expect(assetManifestSchema.safeParse(broken).success).toBe(false);
  });

  it('rejects a tileset whose gids are not contiguous', () => {
    const manifest = assetManifestSchema.parse(rawAssetManifest);
    const terrain = manifest.tilesets.terrain;
    if (terrain === undefined) {
      throw new Error('terrain tileset is missing');
    }
    const broken = {
      ...manifest,
      tilesets: {
        ...manifest.tilesets,
        terrain: { ...terrain, tiles: terrain.tiles.slice(1) },
      },
    };
    expect(assetManifestSchema.safeParse(broken).success).toBe(false);
  });
});
