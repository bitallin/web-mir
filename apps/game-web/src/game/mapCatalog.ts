import {
  assetManifestSchema,
  type AssetCharacter,
  type AssetManifest,
  type AssetTile,
  type AssetTileset,
  type CharacterLayerSlot,
  type MapRuntimeManifest,
} from '@web-legend/contracts';
import { MAP_MANIFESTS, STARTER_TOWN_MAP, findMapManifest } from '@web-legend/contracts/maps';

import rawAssetManifest from '../../../../content/assets/manifest.json';
import { characterForClass, generatedImageUrl, monsterSheets } from './presentation/assetRegistry';

const assetManifest: AssetManifest = assetManifestSchema.parse(rawAssetManifest);

function requireImage(fileName: string): string {
  const url = generatedImageUrl(fileName);
  if (url === null) {
    throw new Error(`asset manifest references a missing generated image: ${fileName}`);
  }
  return url;
}

const TERRAIN_IMAGE_URL = requireImage('starter_terrain.png');
export const ITEM_ICON_ATLAS_URL = requireImage('item_icons.png');
export const ITEM_ICON_TEXTURE_KEY = 'item-icons';

export type CharacterAsset = {
  /** Phaser texture key. */
  key: string;
  character: AssetCharacter;
  imageUrl: string;
};

export type AppearanceBundle = {
  layerOrder: NonNullable<AssetManifest['appearance']>['layerOrder'];
  sets: NonNullable<AssetManifest['appearance']>['sets'];
  weapons: NonNullable<AssetManifest['appearance']>['weapons'];
  /** Every layer sheet, keyed by manifest character id. */
  sheets: ReadonlyMap<string, CharacterAsset>;
};

export type MapBundle = {
  manifest: MapRuntimeManifest;
  tileset: AssetTileset;
  tilesByGid: ReadonlyMap<number, AssetTile>;
  terrainImageUrl: string;
  /** Shared fallback sheet, also used when a class sheet is missing. */
  fallbackCharacter: CharacterAsset;
  characters: ReadonlyMap<string, CharacterAsset>;
  /** Templates with an approved animated sheet; others keep the graphics body. */
  monsters: ReadonlyMap<string, CharacterAsset>;
  /** Layered appearance sheets; absent on manifests that predate ADR-072. */
  appearance: AppearanceBundle | undefined;
  /** Scene dressing sprites (trees, rocks, ruins) drawn by name. */
  propsTileset: AssetTileset;
  propsImageUrl: string;
  /** Buildings; drawn larger than props and anchored on their footprint. */
  structuresTileset: AssetTileset;
  structuresImageUrl: string;
};

function requireTileset(): AssetTileset {
  const tileset = assetManifest.tilesets.terrain;
  if (tileset === undefined) {
    throw new Error('asset manifest has no terrain tileset');
  }
  return tileset;
}

function requireStructuresTileset(): AssetTileset {
  const tileset = assetManifest.tilesets['structures'];
  if (tileset === undefined) {
    throw new Error('asset manifest has no structures tileset');
  }
  return tileset;
}

function requirePropsTileset(): AssetTileset {
  const tileset = assetManifest.tilesets.props;
  if (tileset === undefined) {
    throw new Error('asset manifest has no props tileset');
  }
  return tileset;
}

function requireFallbackCharacter(): CharacterAsset {
  const character = assetManifest.characters.player_placeholder;
  if (character === undefined) {
    throw new Error('asset manifest has no player character');
  }
  return { key: 'characters', character, imageUrl: requireImage(character.image) };
}

/**
 * Every sheet a layered appearance can reference. Loading them all keeps the
 * first equipment swap instant; the manifest is small and sheets are shared by
 * every actor wearing the same gear (ADR-072).
 */
function appearanceBundle(): AppearanceBundle | undefined {
  const appearance = assetManifest.appearance;
  if (appearance === undefined) {
    return undefined;
  }
  const sheetIds = new Set<string>();
  for (const set of Object.values(appearance.sets)) {
    sheetIds.add(set.body);
    for (const slot of ['cape', 'armor', 'shield', 'helm'] as const) {
      const sheetId = set[slot];
      if (sheetId !== undefined) {
        sheetIds.add(sheetId);
      }
    }
  }
  for (const sheetId of Object.values(appearance.weapons)) {
    sheetIds.add(sheetId);
  }
  const sheets = new Map<string, CharacterAsset>();
  for (const sheetId of sheetIds) {
    const character = assetManifest.characters[sheetId];
    if (character === undefined) {
      // The manifest schema already rejects this; keep the runtime guard so a
      // stale hand-edited manifest fails loudly instead of rendering nothing.
      throw new Error(`appearance references a missing character: ${sheetId}`);
    }
    sheets.set(sheetId, {
      key: `appearance-${sheetId}`,
      character,
      imageUrl: requireImage(character.image),
    });
  }
  return {
    layerOrder: appearance.layerOrder,
    sets: appearance.sets,
    weapons: appearance.weapons,
    sheets,
  };
}

export function layerSheetsFor(
  appearance: AppearanceBundle | undefined,
  set: string,
  weapon: string,
): { base: CharacterAsset; layers: { slot: CharacterLayerSlot; asset: CharacterAsset }[] } | null {
  if (appearance === undefined || set === '') {
    return null;
  }
  const definition = appearance.sets[set];
  if (definition === undefined) {
    return null;
  }
  const base = appearance.sheets.get(definition.body);
  if (base === undefined) {
    return null;
  }
  const ids: Partial<Record<CharacterLayerSlot, string>> = { body: definition.body };
  for (const slot of ['cape', 'armor', 'shield', 'helm'] as const) {
    const sheetId = definition[slot];
    if (sheetId !== undefined) {
      ids[slot] = sheetId;
    }
  }
  const weaponSheet = appearance.weapons[weapon];
  if (weaponSheet !== undefined) {
    ids.weapon = weaponSheet;
  }
  const layers: { slot: CharacterLayerSlot; asset: CharacterAsset }[] = [];
  for (const slot of ['cape', 'body', 'armor', 'shield', 'weapon', 'helm'] as const) {
    const sheetId = ids[slot];
    const asset = sheetId === undefined ? undefined : appearance.sheets.get(sheetId);
    if (asset !== undefined) {
      layers.push({ slot, asset });
    }
  }
  return layers.length > 0 ? { base, layers } : null;
}

/**
 * Class sheets resolve through `classSheets` in the manifest, so swapping a
 * reviewed hero master for a class never touches client code. The Phaser
 * texture key stays class-based to keep appearance diagnostics stable.
 */
function classCharacters(): ReadonlyMap<string, CharacterAsset> {
  const characters = new Map<string, CharacterAsset>();
  for (const classId of ['warrior', 'mage', 'taoist']) {
    const resolved = characterForClass(classId, assetManifest);
    if (resolved === null) {
      continue;
    }
    characters.set(classId, {
      key: `character-${classId}`,
      character: resolved.character,
      imageUrl: requireImage(resolved.character.image),
    });
  }
  return characters;
}

/** Any `monster_<templateId>` character with a generated image opts in. */
function monsterCharacters(): ReadonlyMap<string, CharacterAsset> {
  const characters = new Map<string, CharacterAsset>();
  for (const sheet of monsterSheets(assetManifest)) {
    const imageUrl = generatedImageUrl(sheet.character.image);
    if (imageUrl === null) {
      continue;
    }
    characters.set(sheet.templateId, {
      key: `monster-${sheet.templateId}`,
      character: sheet.character,
      imageUrl,
    });
  }
  return characters;
}

/**
 * Resolves the compiled map manifest and its tileset. An unknown map id falls
 * back to the starter town for rendering only; the server still rejects a
 * character whose persisted map this build does not run.
 */
export function mapBundleFor(mapId: string): MapBundle {
  const manifest = findMapManifest(mapId) ?? STARTER_TOWN_MAP;
  const tileset = requireTileset();
  return {
    manifest,
    tileset,
    tilesByGid: new Map(tileset.tiles.map((tile) => [tile.gid, tile])),
    terrainImageUrl: TERRAIN_IMAGE_URL,
    fallbackCharacter: requireFallbackCharacter(),
    characters: classCharacters(),
    monsters: monsterCharacters(),
    appearance: appearanceBundle(),
    propsTileset: requirePropsTileset(),
    propsImageUrl: requireImage(requirePropsTileset().image),
    structuresTileset: requireStructuresTileset(),
    structuresImageUrl: requireImage(requireStructuresTileset().image),
  };
}

export function mapNameFor(mapId: string): string {
  return findMapManifest(mapId)?.name ?? STARTER_TOWN_MAP.name;
}

export type NpcLocation = {
  mapId: string;
  mapName: string;
  npcName: string;
};

/**
 * Resolves where a quest giver lives. The world map is small enough that the
 * compiled manifests are already in the bundle; a quest from another map can
 * therefore still show its destination without a server round trip.
 */
export function locateNpc(npcId: string): NpcLocation | null {
  for (const map of MAP_MANIFESTS) {
    const npc = map.npcPoints.find((point) => point.id === npcId);
    if (npc !== undefined) {
      return { mapId: map.mapId, mapName: map.name, npcName: npc.name };
    }
  }
  return null;
}

export { assetManifest };
