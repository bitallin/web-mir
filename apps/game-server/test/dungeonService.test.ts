import { describe, expect, it, vi } from 'vitest';

import { ASHEN_ALTAR_MAP, STARTER_TOWN_MAP } from '@web-legend/contracts/maps';

import {
  DungeonActiveError,
  DungeonService,
  type DungeonInstanceConfig,
} from '../src/world/dungeonService';

const exitTile = { x: 24, y: 8 };

function service(factory?: (config: DungeonInstanceConfig) => Promise<string>): {
  dungeons: DungeonService;
  create: ReturnType<typeof vi.fn>;
} {
  const create = vi.fn(
    factory ?? ((config: DungeonInstanceConfig) => Promise.resolve(`room-${config.instanceId}`)),
  );
  return { dungeons: new DungeonService(create), create };
}

describe('dungeon service', () => {
  it('creates one instance per party and addresses it by room id', async () => {
    const { dungeons, create } = service();
    const instance = await dungeons.open({
      partyId: 'party-1',
      manifest: ASHEN_ALTAR_MAP,
      exitTile,
    });

    expect(create).toHaveBeenCalledTimes(1);
    expect(instance.roomId).toMatch(/^room-dungeon-/u);
    expect(instance.mapId).toBe('ashen_altar');
    expect(instance.entryMapId).toBe('starter_town');
    expect(instance.partyMax).toBe(3);
    expect(dungeons.instanceForParty('party-1')).toBe(instance);
    expect(dungeons.instanceForRoom(instance.roomId)).toBe(instance);
  });

  it('refuses a second instance while the first is open', async () => {
    const { dungeons } = service();
    await dungeons.open({ partyId: 'party-1', manifest: ASHEN_ALTAR_MAP, exitTile });

    await expect(
      dungeons.open({ partyId: 'party-1', manifest: ASHEN_ALTAR_MAP, exitTile }),
    ).rejects.toBeInstanceOf(DungeonActiveError);
  });

  it('reserves the party while its room is being created', async () => {
    let resolveCreate: ((roomId: string) => void) | undefined;
    const { dungeons } = service(() => new Promise<string>((resolve) => (resolveCreate = resolve)));

    const opening = dungeons.open({ partyId: 'party-1', manifest: ASHEN_ALTAR_MAP, exitTile });
    await expect(
      dungeons.open({ partyId: 'party-1', manifest: ASHEN_ALTAR_MAP, exitTile }),
    ).rejects.toBeInstanceOf(DungeonActiveError);

    resolveCreate?.('room-1');
    await expect(opening).resolves.toMatchObject({ roomId: 'room-1' });
  });

  it('frees the party after the room disposes, and ignores duplicate releases', async () => {
    const { dungeons } = service();
    const first = await dungeons.open({
      partyId: 'party-1',
      manifest: ASHEN_ALTAR_MAP,
      exitTile,
    });
    dungeons.release(first.roomId);
    dungeons.release(first.roomId);

    expect(dungeons.instanceForParty('party-1')).toBeUndefined();
    const second = await dungeons.open({
      partyId: 'party-1',
      manifest: ASHEN_ALTAR_MAP,
      exitTile,
    });
    expect(second.roomId).not.toBe(first.roomId);
  });

  it('does not leak the party reservation when room creation fails', async () => {
    let attempt = 0;
    const { dungeons } = service(() => {
      attempt += 1;
      return attempt === 1 ? Promise.reject(new Error('boom')) : Promise.resolve('room-ok');
    });

    await expect(
      dungeons.open({ partyId: 'party-1', manifest: ASHEN_ALTAR_MAP, exitTile }),
    ).rejects.toThrow('boom');

    await expect(
      dungeons.open({ partyId: 'party-1', manifest: ASHEN_ALTAR_MAP, exitTile }),
    ).resolves.toMatchObject({ roomId: 'room-ok' });
  });

  it('rejects a manifest that is not a dungeon', async () => {
    const { dungeons } = service();
    await expect(
      dungeons.open({ partyId: 'party-1', manifest: STARTER_TOWN_MAP, exitTile }),
    ).rejects.toThrow('not a dungeon');
  });
});
