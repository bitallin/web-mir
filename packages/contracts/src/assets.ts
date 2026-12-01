import { z } from 'zod';

/**
 * Character atlas rows in declaration order. The first four values keep their
 * pre-eight-direction order so `FACING` numbers still address the same
 * directions; diagonals are appended. The presentation layer resolves a row by
 * direction name, not by treating the facing number as a row index.
 */
export const CHARACTER_DIRECTIONS = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const;

export const characterDirectionSchema = z.enum(CHARACTER_DIRECTIONS);

export type CharacterDirection = z.infer<typeof characterDirectionSchema>;

/**
 * Asset manifest shared by the content compiler and the browser. It describes
 * placeholder technical art until the phase-8 art pass replaces the PNG files;
 * the structure stays the same when real tilesets arrive.
 */
export const assetTileSchema = z
  .object({
    gid: z.number().int().min(1),
    kind: z.enum(['ground', 'deco']),
    name: z.string().min(1).max(32),
    /** Base and accent colour used for raised terrain such as walls. */
    colors: z.tuple([z.number().int().min(0).max(0xffffff), z.number().int().min(0).max(0xffffff)]),
    /**
     * Draw this tile as a sprite from another atlas instead of stamping the
     * flat tile: `<tilesetId>:<gid>`, e.g. `props:1`. Used by trees, walls and
     * other props that must sort against characters by their feet.
     */
    sprite: z
      .string()
      .regex(/^[a-z0-9_]+:[1-9]\d*$/, 'sprite must look like "props:1"')
      .optional(),
  })
  .strict();

export type AssetTile = z.infer<typeof assetTileSchema>;

export const assetTilesetSchema = z
  .object({
    id: z.string().min(1).max(32),
    image: z.string().min(1).max(200),
    tileWidth: z.number().int().min(8).max(256),
    tileHeight: z.number().int().min(8).max(256),
    columns: z.number().int().min(1).max(64),
    tileCount: z.number().int().min(1).max(1_024),
    tiles: z.array(assetTileSchema).min(1).max(1_024),
  })
  .strict()
  .superRefine((tileset, ctx) => {
    if (tileset.tiles.length !== tileset.tileCount) {
      ctx.addIssue({
        code: 'custom',
        path: ['tiles'],
        message: 'tiles must describe every tileset tile',
      });
    }
    tileset.tiles.forEach((tile, index) => {
      if (tile.gid !== index + 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['tiles', index, 'gid'],
          message: 'tile gids must be contiguous starting at 1',
        });
      }
    });
  });

export type AssetTileset = z.infer<typeof assetTilesetSchema>;

/**
 * Clips the browser can play for a character. Each clip lists column indices
 * into the character sheet; the sheet has one row per direction.
 */
export const characterClipSchema = z.enum([
  'idle',
  'walk',
  'run',
  'attack',
  'skill',
  /** Legacy clip kept for sheets that predate the skill attack (ADR-071). */
  'cast',
  'hurt',
  'death',
]);

export type CharacterClip = z.infer<typeof characterClipSchema>;

/**
 * A sheet holds up to 36 columns (ADR-071): idle 4, walk 6, run 6, attack 6,
 * skill 6, hurt 2, death 6. The older 32-column cap (ADR-069) could not fit
 * run and a skill attack.
 */
export const CHARACTER_SHEET_MAX_FRAMES = 36;

export const characterAnimationSchema = z
  .object({
    frames: z
      .array(z.number().int().min(0).max(CHARACTER_SHEET_MAX_FRAMES - 1))
      .min(1)
      .max(CHARACTER_SHEET_MAX_FRAMES),
    frameMs: z.number().int().min(40).max(2_000),
    loop: z.boolean(),
  })
  .strict();

export type CharacterAnimation = z.infer<typeof characterAnimationSchema>;

export const characterAnimationsSchema = z
  .object({
    idle: characterAnimationSchema.optional(),
    walk: characterAnimationSchema.optional(),
    run: characterAnimationSchema.optional(),
    attack: characterAnimationSchema.optional(),
    skill: characterAnimationSchema.optional(),
    cast: characterAnimationSchema.optional(),
    hurt: characterAnimationSchema.optional(),
    death: characterAnimationSchema.optional(),
  })
  .strict();

export type CharacterAnimations = z.infer<typeof characterAnimationsSchema>;

export const assetCharacterSchema = z
  .object({
    id: z.string().min(1).max(32),
    image: z.string().min(1).max(200),
    frameWidth: z.number().int().min(8).max(256),
    frameHeight: z.number().int().min(8).max(256),
    directions: z.array(characterDirectionSchema).length(CHARACTER_DIRECTIONS.length),
    frames: z.number().int().min(1).max(CHARACTER_SHEET_MAX_FRAMES),
    /**
     * `procedural-placeholder` is grey-box art for tests; `hand-authored` is a
     * reviewed master that still ships through the deterministic build. Neither
     * claims to be final production art.
     */
    kind: z.enum(['procedural-placeholder', 'hand-authored']),
    /** Optional clip table; sheets without one fall back to a 2-frame walk. */
    animations: characterAnimationsSchema.optional(),
  })
  .strict()
  .superRefine((character, ctx) => {
    if (character.animations === undefined) {
      return;
    }
    for (const [clip, animation] of Object.entries(character.animations)) {
      if (animation === undefined) {
        continue;
      }
      animation.frames.forEach((frame, index) => {
        if (frame >= character.frames) {
          ctx.addIssue({
            code: 'custom',
            path: ['animations', clip, 'frames', index],
            message: `clip "${clip}" frame ${String(frame)} exceeds the ${String(character.frames)}-column sheet`,
          });
        }
      });
      if (new Set(animation.frames).size !== animation.frames.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['animations', clip, 'frames'],
          message: `clip "${clip}" repeats a frame`,
        });
      }
    }
  });

export type AssetCharacter = z.infer<typeof assetCharacterSchema>;

export const assetMapEntrySchema = z
  .object({
    source: z.string().min(1),
    compiled: z.string().min(1),
  })
  .strict();

/**
 * Item icons live in one square-cell atlas shared by the bag, the equipment
 * slots and the merchant. Template ids map to explicit frames; content that
 * arrives without an icon falls back to its kind and then to `fallback`, so a
 * content release can never render an empty square.
 */
export const assetItemIconsSchema = z
  .object({
    image: z.string().min(1).max(200),
    /** Marks the atlas as generated placeholder art, not production icons. */
    style: z.literal('procedural-placeholder'),
    size: z.number().int().min(8).max(128),
    columns: z.number().int().min(1).max(64),
    rows: z.number().int().min(1).max(64),
    templates: z.record(z.string().min(1).max(64), z.number().int().min(0)),
    kinds: z
      .object({
        weapon: z.number().int().min(0),
        armor: z.number().int().min(0),
        consumable: z.number().int().min(0),
        material: z.number().int().min(0),
      })
      .strict(),
    fallback: z.number().int().min(0),
  })
  .strict()
  .superRefine((icons, ctx) => {
    const cells = icons.columns * icons.rows;
    const requireCell = (frame: number, path: (string | number)[]): void => {
      if (frame >= cells) {
        ctx.addIssue({
          code: 'custom',
          path,
          message: `icon frame ${String(frame)} exceeds the ${String(cells)}-cell atlas`,
        });
      }
    };
    for (const [templateId, frame] of Object.entries(icons.templates)) {
      requireCell(frame, ['templates', templateId]);
    }
    for (const [kind, frame] of Object.entries(icons.kinds)) {
      requireCell(frame, ['kinds', kind]);
    }
    requireCell(icons.fallback, ['fallback']);
  });

export type AssetItemIcons = z.infer<typeof assetItemIconsSchema>;

/**
 * One drawable slot of a layered actor. The order in `layerOrder` is
 * back-to-front and is authoritative for every direction; the client never
 * hard-codes an `if (direction === ...)` branch (ADR-071).
 */
export const CHARACTER_LAYER_SLOTS = [
  'cape',
  'body',
  'armor',
  'shield',
  'weapon',
  'helm',
] as const;

export const characterLayerSlotSchema = z.enum(CHARACTER_LAYER_SLOTS);
export type CharacterLayerSlot = z.infer<typeof characterLayerSlotSchema>;

const appearanceSheetIdSchema = z.string().min(1).max(64);

export const assetAppearanceSetSchema = z
  .object({
    body: appearanceSheetIdSchema,
    cape: appearanceSheetIdSchema.optional(),
    armor: appearanceSheetIdSchema.optional(),
    shield: appearanceSheetIdSchema.optional(),
    helm: appearanceSheetIdSchema.optional(),
  })
  .strict();

export type AssetAppearanceSet = z.infer<typeof assetAppearanceSetSchema>;

const layerOrderSchema = z
  .object({
    n: z.array(characterLayerSlotSchema).length(CHARACTER_LAYER_SLOTS.length),
    e: z.array(characterLayerSlotSchema).length(CHARACTER_LAYER_SLOTS.length),
    s: z.array(characterLayerSlotSchema).length(CHARACTER_LAYER_SLOTS.length),
    w: z.array(characterLayerSlotSchema).length(CHARACTER_LAYER_SLOTS.length),
    ne: z.array(characterLayerSlotSchema).length(CHARACTER_LAYER_SLOTS.length),
    se: z.array(characterLayerSlotSchema).length(CHARACTER_LAYER_SLOTS.length),
    sw: z.array(characterLayerSlotSchema).length(CHARACTER_LAYER_SLOTS.length),
    nw: z.array(characterLayerSlotSchema).length(CHARACTER_LAYER_SLOTS.length),
  })
  .strict();

/**
 * Layered appearance data. A set names the sheet for each body-side slot; the
 * weapon is independent so any weapon can pair with any armour (ADR-072).
 */
export const assetAppearanceSchema = z
  .object({
    layerOrder: layerOrderSchema,
    sets: z.record(z.string().min(1).max(64), assetAppearanceSetSchema),
    weapons: z.record(z.string().min(1).max(64), appearanceSheetIdSchema),
    /** Class fallback used when the server sends no appearance id. */
    defaults: z
      .record(
        z.string().min(1).max(32),
        z.object({ set: z.string().min(1).max(64), weapon: z.string().min(1).max(64) }).strict(),
      )
      .optional(),
  })
  .strict()
  .superRefine((appearance, ctx) => {
    for (const [direction, order] of Object.entries(appearance.layerOrder)) {
      if (new Set(order).size !== CHARACTER_LAYER_SLOTS.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['layerOrder', direction],
          message: 'layer order must name every slot exactly once',
        });
      }
    }
  });

export type AssetAppearance = z.infer<typeof assetAppearanceSchema>;

export const assetManifestSchema = z
  .object({
    version: z.string().min(1).max(64),
    tilesets: z.record(z.string(), assetTilesetSchema),
    characters: z.record(z.string(), assetCharacterSchema),
    /**
     * Optional class-to-sheet override. `warrior` can point at a reviewed hero
     * master while the placeholder `warrior` entry stays for fallback, so the
     * client never hard-codes which file a class wears.
     */
    classSheets: z.record(z.string().min(1).max(32), z.string().min(1).max(32)).optional(),
    /**
     * Optional layered appearance. A manifest without it keeps rendering the
     * composed class sheet, so older assets and servers still work (ADR-072).
     */
    appearance: assetAppearanceSchema.optional(),
    itemIcons: assetItemIconsSchema,
    maps: z.record(z.string(), assetMapEntrySchema),
  })
  .strict()
  .superRefine((manifest, ctx) => {
    for (const [classId, characterId] of Object.entries(manifest.classSheets ?? {})) {
      if (manifest.characters[characterId] === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['classSheets', classId],
          message: `class sheet "${characterId}" is not a manifest character`,
        });
      }
    }
    // Layered appearance must resolve to real sheets; a typo would otherwise
    // drop a slot silently at runtime (ADR-072).
    if (manifest.appearance !== undefined) {
      const requireSheet = (sheetId: string, path: (string | number)[]): void => {
        if (manifest.characters[sheetId] === undefined) {
          ctx.addIssue({
            code: 'custom',
            path,
            message: `appearance sheet "${sheetId}" is not a manifest character`,
          });
        }
      };
      for (const [setId, set] of Object.entries(manifest.appearance.sets)) {
        requireSheet(set.body, ['appearance', 'sets', setId, 'body']);
        for (const slot of ['cape', 'armor', 'shield', 'helm'] as const) {
          const sheetId = set[slot];
          if (sheetId !== undefined) {
            requireSheet(sheetId, ['appearance', 'sets', setId, slot]);
          }
        }
      }
      for (const [weaponId, sheetId] of Object.entries(manifest.appearance.weapons)) {
        requireSheet(sheetId, ['appearance', 'weapons', weaponId]);
      }
      for (const [classId, fallback] of Object.entries(manifest.appearance.defaults ?? {})) {
        if (manifest.appearance.sets[fallback.set] === undefined) {
          ctx.addIssue({
            code: 'custom',
            path: ['appearance', 'defaults', classId, 'set'],
            message: `default appearance set "${fallback.set}" is not declared`,
          });
        }
        if (manifest.appearance.weapons[fallback.weapon] === undefined) {
          ctx.addIssue({
            code: 'custom',
            path: ['appearance', 'defaults', classId, 'weapon'],
            message: `default weapon appearance "${fallback.weapon}" is not declared`,
          });
        }
      }
    }
    // A sprite reference must resolve inside the same manifest, so a renamed
    // prop cannot silently become an invisible tile.
    for (const [tilesetId, tileset] of Object.entries(manifest.tilesets)) {
      tileset.tiles.forEach((tile, index) => {
        if (tile.sprite === undefined) {
          return;
        }
        const [targetId, rawGid] = tile.sprite.split(':');
        const target = targetId === undefined ? undefined : manifest.tilesets[targetId];
        const spriteGid = Number(rawGid);
        if (target === undefined) {
          ctx.addIssue({
            code: 'custom',
            path: ['tilesets', tilesetId, 'tiles', index, 'sprite'],
            message: `sprite references unknown tileset "${String(targetId)}"`,
          });
          return;
        }
        if (!Number.isInteger(spriteGid) || spriteGid > target.tileCount) {
          ctx.addIssue({
            code: 'custom',
            path: ['tilesets', tilesetId, 'tiles', index, 'sprite'],
            message: `sprite tile ${String(rawGid)} is outside tileset "${String(targetId)}"`,
          });
        }
      });
    }
  });

export type AssetManifest = z.infer<typeof assetManifestSchema>;
