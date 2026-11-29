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

describe('dungeon seats', () => {
  const seat = {
    instanceId: 'dungeon-a',
    roomId: 'room-a',
    partyId: 'party-1',
    mapId: 'ashen_altar',
    characterId: 'character-1',
    displayName: 'Alice',
    tile: { x: 12, y: 10 },
    position: { x: 12_500, y: 10_500 },
    facing: 2,
    hp: 80,
    mp: 10,
  };

  function seatService(seatTtlMs = 1_000): {
    dungeons: DungeonService;
    tick: (ms: number) => void;
  } {
    let now = 1_000;
    const dungeons = new DungeonService((config) => Promise.resolve(`room-${config.instanceId}`), {
      now: () => now,
      seatTtlMs,
    });
    return {
      dungeons,
      tick: (ms) => {
        now += ms;
      },
    };
  }

  it('reserves a live seat that addresses the instance room', () => {
    const { dungeons } = seatService();
    const reserved = dungeons.reserveSeat(seat);

    expect(reserved.expiresAt).toBe(2_000);
    expect(dungeons.seatForCharacter(seat.characterId)).toEqual(reserved);
    expect(dungeons.seatForRoom(seat.roomId, seat.characterId)).toEqual(reserved);
    expect(dungeons.seatForRoom('room-b', seat.characterId)).toBeUndefined();
    expect(dungeons.seatsOf(seat.roomId)).toHaveLength(1);
  });

  it('stops routing once the rejoin window is over but keeps the row for the sweep', () => {
    const { dungeons, tick } = seatService();
    dungeons.reserveSeat(seat);
    tick(1_000);

    expect(dungeons.seatForCharacter(seat.characterId)).toBeUndefined();
    expect(dungeons.seatsOf(seat.roomId)).toHaveLength(0);
    expect(dungeons.seatsOf(seat.roomId, { includeExpired: true })).toHaveLength(1);
  });

  it('replaces a stale seat and drops it on release', () => {
    const { dungeons } = seatService();
    dungeons.reserveSeat(seat);
    const newer = dungeons.reserveSeat({ ...seat, hp: 20, tile: { x: 3, y: 4 } });
    expect(dungeons.seatForCharacter(seat.characterId)?.hp).toBe(20);

    expect(dungeons.releaseSeat(seat.characterId)).toEqual(newer);
    expect(dungeons.seatForCharacter(seat.characterId)).toBeUndefined();
    expect(dungeons.releaseSeat(seat.characterId)).toBeUndefined();
  });

  it('clears the seats of a disposed instance only', () => {
    const { dungeons } = seatService();
    dungeons.reserveSeat(seat);
    dungeons.reserveSeat({ ...seat, characterId: 'character-2', roomId: 'room-b' });

    dungeons.release(seat.roomId);

    expect(dungeons.seatForCharacter(seat.characterId)).toBeUndefined();
    expect(dungeons.seatForCharacter('character-2')).toBeDefined();
  });
});
