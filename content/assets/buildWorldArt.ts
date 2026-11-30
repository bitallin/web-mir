/**
 * Builds the world atlas pair (terrain + props) and rewrites their manifest
 * entries. One command keeps the PNGs and the manifest in sync:
 *
 *   pnpm exec tsx content/assets/buildWorldArt.ts
 *
 * Deterministic: the painters are pure functions of their seeds, so a rerun
 * with no source change produces identical bytes.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { encodePng } from './raster';
import {
  TERRAIN_COLUMNS,
  TERRAIN_ROWS,
  TERRAIN_TILE_COUNT,
  TERRAIN_TILE_HEIGHT,
  TERRAIN_TILE_WIDTH,
  TERRAIN_TILES,
  paintTerrainAtlas,
} from './paintTerrain';
import {
  STRUCTURE_COLUMNS,
  STRUCTURE_HEIGHT,
  STRUCTURE_TILES,
  STRUCTURE_WIDTH,
  paintStructuresAtlas,
} from './paintStructures';
import {
  PROP_COLUMNS,
  PROP_HEIGHT,
  PROP_ROWS,
  PROP_TILES,
  PROP_WIDTH,
  paintPropsAtlas,
} from './paintProps';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GENERATED = join(ROOT, 'content', 'assets', 'generated');
const MANIFEST = join(ROOT, 'content', 'assets', 'manifest.json');

const PROP_COLORS: Record<string, [number, number]> = {
  tree_oak: [0x2f4c20, 0x16210f],
  tree_dark: [0x22361a, 0x101a0b],
  tree_pine: [0x24391b, 0x10190c],
  tree_dead: [0x5d442c, 0x14180f],
  bush: [0x2f4c20, 0x16210f],
  rock: [0x6b7075, 0x3a3e42],
  stump: [0x6f5438, 0x3b2a1c],
  pillar: [0x6b7075, 0x3a3e42],
  wall: [0x6b7075, 0x3a3e42],
  fence: [0x5d442c, 0x3b2a1c],
  torch: [0xf0a848, 0x3c4044],
  signpost: [0x7a5c3a, 0x3a2a18],
  tree_oak_2: [0x203516, 0x0f180a],
  tree_dark_2: [0x1a2a12, 0x0c1508],
};

function main(): void {
  const terrain = paintTerrainAtlas();
  const props = paintPropsAtlas();
  const structures = paintStructuresAtlas();
  writeFileSync(join(GENERATED, 'starter_terrain.png'), encodePng(terrain));
  writeFileSync(join(GENERATED, 'props.png'), encodePng(props));
  writeFileSync(join(GENERATED, 'structures.png'), encodePng(structures));

  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as {
    version: string;
    tilesets: Record<string, unknown>;
    [key: string]: unknown;
  };

  manifest.tilesets['terrain'] = {
    id: 'terrain',
    image: 'starter_terrain.png',
    tileWidth: TERRAIN_TILE_WIDTH,
    tileHeight: TERRAIN_TILE_HEIGHT,
    columns: TERRAIN_COLUMNS,
    tileCount: TERRAIN_TILE_COUNT,
    tiles: TERRAIN_TILES.map((tile) => ({
      gid: tile.gid,
      kind: tile.kind,
      name: tile.name,
      colors: tile.colors,
      ...(tile.sprite === undefined ? {} : { sprite: tile.sprite }),
    })),
  };

  manifest.tilesets['props'] = {
    id: 'props',
    image: 'props.png',
    tileWidth: PROP_WIDTH,
    tileHeight: PROP_HEIGHT,
    columns: PROP_COLUMNS,
    tileCount: PROP_TILES.length,
    tiles: PROP_TILES.map((prop) => ({
      gid: prop.gid,
      kind: 'deco',
      name: prop.name,
      colors: PROP_COLORS[prop.name] ?? [0x6b7075, 0x3a3e42],
    })),
  };

  manifest.tilesets['structures'] = {
    id: 'structures',
    image: 'structures.png',
    tileWidth: STRUCTURE_WIDTH,
    tileHeight: STRUCTURE_HEIGHT,
    columns: STRUCTURE_COLUMNS,
    tileCount: STRUCTURE_TILES.length,
    tiles: STRUCTURE_TILES.map((structure) => ({
      gid: structure.gid,
      kind: 'deco',
      name: structure.name,
      colors: {
        house_red: [0x9c4f3b, 0x14120e],
        house_blue: [0x557a92, 0x14120e],
        shop: [0xa8443a, 0x14120e],
        tower: [0x878c91, 0x474b4f],
        well: [0x878c91, 0x16282e],
        gate: [0x878c91, 0x14120e],
      }[structure.name] ?? [0x878c91, 0x474b4f],
    })),
  };

  const version = manifest.version.startsWith('alpha0.10.0')
    ? 'alpha0.11.0'
    : manifest.version;
  manifest.version = version;

  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  process.stdout.write(
    `terrain ${String(terrain.width)}x${String(terrain.height)} (${String(TERRAIN_TILE_COUNT)} tiles, ` +
      `${String(TERRAIN_ROWS)} rows), props ${String(props.width)}x${String(props.height)} ` +
      `(${String(PROP_TILES.length)} props, ${String(PROP_ROWS)} rows), structures ${String(structures.width)}x${String(structures.height)}, manifest ${version}\n`,
  );
}

main();
