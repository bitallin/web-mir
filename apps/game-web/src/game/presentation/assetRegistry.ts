import type { AssetCharacter, AssetManifest } from '@web-legend/contracts';

/**
 * Every PNG under `content/assets/generated/` is resolved at build time, so a
 * new sheet only needs a manifest entry — no client import, switch or map to
 * edit. Vite rewrites the glob into static URLs for dev and production.
 */
const GENERATED_IMAGES: Record<string, string> = import.meta.glob(
  '../../../../../content/assets/generated/*.png',
  { eager: true, query: '?url', import: 'default' },
);

const BY_FILE_NAME = new Map<string, string>(
  Object.entries(GENERATED_IMAGES).map(([path, url]) => [
    path.slice(path.lastIndexOf('/') + 1),
    url,
  ]),
);

export const MONSTER_CHARACTER_PREFIX = 'monster_';

/** Resolves a manifest `image` filename to its bundled URL. */
export function generatedImageUrl(fileName: string): string | null {
  return BY_FILE_NAME.get(fileName) ?? null;
}

/**
 * Which sheet a class wears. `classSheets` is the reviewed override; without
 * one the class id is the sheet id. Both are data, never a scene import.
 */
export function sheetIdForClass(classId: string, manifest: AssetManifest): string {
  return manifest.classSheets?.[classId] ?? classId;
}

export function characterForClass(
  classId: string,
  manifest: AssetManifest,
): { id: string; character: AssetCharacter } | null {
  const sheetId = sheetIdForClass(classId, manifest);
  const character = manifest.characters[sheetId] ?? manifest.characters[classId];
  if (character === undefined) {
    return null;
  }
  return { id: sheetId, character };
}

/** `monster_forest_wolf` -> `forest_wolf`; other ids are player sheets. */
export function monsterTemplateId(characterId: string): string | null {
  return characterId.startsWith(MONSTER_CHARACTER_PREFIX)
    ? characterId.slice(MONSTER_CHARACTER_PREFIX.length)
    : null;
}

export type MonsterSheet = {
  characterId: string;
  templateId: string;
  character: AssetCharacter;
};

/** Monsters opt in by adding a `monster_<templateId>` character; no list to edit. */
export function monsterSheets(manifest: AssetManifest): MonsterSheet[] {
  const sheets: MonsterSheet[] = [];
  for (const [characterId, character] of Object.entries(manifest.characters)) {
    const templateId = monsterTemplateId(characterId);
    if (templateId !== null) {
      sheets.push({ characterId, templateId, character });
    }
  }
  return sheets;
}
