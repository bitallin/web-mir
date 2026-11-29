import { randomUUID } from 'node:crypto';
import { createServer as createNetServer } from 'node:net';

import { Client, type Room as SdkRoom } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  STARTER_TOWN_MAP_ID,
  TILE_UNITS,
  partyInviteViewSchema,
  partySnapshotSchema,
  sessionTransferSchema,
  worldRoomNameFor,
  type PartyInviteView,
  type PartySnapshot,
  type SessionTransfer,
} from '@web-legend/contracts';
import { ASHEN_ALTAR_MAP_ID } from '@web-legend/contracts/maps';
import { WorldState, type WorldStateInstance } from '@web-legend/contracts/world-state';
import { BASE_CONTENT_BUNDLE, contentChecksum } from '@web-legend/content-schema';
import { createLogger } from '@web-legend/observability';
import {
  characterDungeonEntries,
  createDatabase,
  type Database,
  type DatabaseHandle,
} from '@web-legend/persistence';
import { inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { GameServerEnv } from '../src/env';
import { createGameServer, type GameServerRuntime } from '../src/server';
import type { ContentProvider } from '../src/world/contentStore';
import { createActor, issueTicket, tileUnits, type TestActor } from './worldTestHelpers';

const databaseUrl = process.env.DATABASE_URL;
const LEADER_TILE = { x: 22, y: 8 };
const MEMBER_TILE = { x: 23, y: 9 };
const INSIDE_TILE = { x: 16, y: 10 };

function requireDatabaseUrl(): string {
  if (databaseUrl === undefined || databaseUrl.length === 0) {
    throw new Error('DATABASE_URL is required for game server integration tests');
  }
  return databaseUrl;
}

const logger = () =>
  createLogger({
    service: 'game-server',
    level: 'silent',
    destination: { write: () => undefined },
  });

async function reservePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      if (address === null || typeof address === 'string') {
        probe.close();
        reject(new Error('Failed to reserve a TCP port'));
        return;
      }
      const port = address.port;
      probe.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(port);
      });
    });
  });
}

function waitUntil(
  predicate: () => boolean,
  timeoutMs = 5_000,
  label = 'condition',
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
        return;
      }
      if (Date.now() - startedAt > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for ${label}`));
      }
    }, 10);
  });
}

function waitForMessage<T>(
  room: SdkRoom,
  type: string,
  parse: (payload: unknown) => T,
  timeoutMs = 5_000,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let unsubscribe: () => void = () => undefined;
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error(`Timed out waiting for "${type}"`));
    }, timeoutMs);
    unsubscribe = room.onMessage(type, (payload: unknown) => {
      clearTimeout(timer);
      unsubscribe();
      try {
        resolve(parse(payload));
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  });
}

function waitForParty(
  room: SdkRoom,
  predicate: (snapshot: PartySnapshot) => boolean,
  timeoutMs = 5_000,
): Promise<PartySnapshot> {
  return new Promise((resolve, reject) => {
    let unsubscribe: () => void = () => undefined;
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error('Timed out waiting for a matching party snapshot'));
    }, timeoutMs);
    unsubscribe = room.onMessage('party.snapshot', (payload: unknown) => {
      const parsed = partySnapshotSchema.parse(payload);
      if (!predicate(parsed)) {
        return;
      }
      clearTimeout(timer);
      unsubscribe();
      resolve(parsed);
    });
  });
}

type WorldRoom = SdkRoom<unknown, WorldStateInstance>;

function joinOptions(ticket: string): Record<string, unknown> {
  return { protocolVersion: PROTOCOL_VERSION, ticket };
}

/** Monsters die quickly so the reconnect test is about routing, not combat. */
function fastDungeonContent(): ContentProvider {
  const bundle = structuredClone(BASE_CONTENT_BUNDLE);
  for (const id of ['altar_warden', 'altar_guardian', 'altar_priest']) {
    const monster = bundle.monsters[id];
    if (monster !== undefined) {
      bundle.monsters[id] = { ...monster, maxHp: 1, attack: 1 };
    }
  }
  const content = { version: 'test-dungeon-reconnect', checksum: contentChecksum(bundle), bundle };
  return { snapshot: () => content, start: () => Promise.resolve(), stop: () => undefined };
}

describe.runIf(databaseUrl !== undefined)('dungeon reconnect', () => {
  let database: DatabaseHandle;
  let runtime: GameServerRuntime;
  let db: Database;
  let baseUrl: string;
  let sequence = 0;
  const cleanups: (() => Promise<void>)[] = [];
  const clients: Client[] = [];

  function nextSequence(): number {
    sequence += 1;
    return sequence;
  }

  function client(): Client {
    const instance = new Client(baseUrl);
    clients.push(instance);
    return instance;
  }

  async function joinTown(ticket: string, roomId?: string): Promise<WorldRoom> {
    const room = (await (roomId === undefined
      ? client().create(worldRoomNameFor(STARTER_TOWN_MAP_ID), joinOptions(ticket), WorldState)
      : client().joinById(roomId, joinOptions(ticket), WorldState))) as WorldRoom;
    cleanups.push(async () => {
      await room.leave();
    });
    return room;
  }

  async function joinInstance(roomId: string, actor: TestActor): Promise<WorldRoom> {
    const room = (await client().joinById(
      roomId,
      joinOptions(await issueTicket(db, actor)),
      WorldState,
    )) as WorldRoom;
    cleanups.push(async () => {
      await room.leave();
    });
    return room;
  }

  async function formParty(roomA: WorldRoom, roomB: WorldRoom, actorB: TestActor): Promise<void> {
    const invitePromise = waitForMessage<PartyInviteView>(roomB, 'party.invite', (payload) =>
      partyInviteViewSchema.parse(payload),
    );
    roomA.send('party.invite', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetPlayerId: actorB.character.id,
    });
    const invite = await invitePromise;

    const joined = waitForParty(roomB, (snapshot) => snapshot.party !== null);
    roomB.send('party.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      inviteId: invite.inviteId,
    });
    await joined;
  }

  function enter(room: WorldRoom): void {
    room.send('dungeon.enter', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      npcId: 'trial_envoy',
    });
  }

  function moveTo(room: WorldRoom, tile: { x: number; y: number }): void {
    room.send('move.to', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetTileX: tile.x,
      targetTileY: tile.y,
    });
  }

  async function actorAt(position: { x: number; y: number }): Promise<TestActor> {
    return createActor(db, 'Dung', {
      mapId: STARTER_TOWN_MAP_ID,
      position: tileUnits(position),
      level: 12,
    });
  }

  /** Forms a town party and moves both members into a fresh instance. */
  async function setupInstance(): Promise<{
    leader: TestActor;
    member: TestActor;
    leaderRoom: WorldRoom;
    memberRoom: WorldRoom;
    instanceRoomId: string;
  }> {
    const leader = await actorAt(LEADER_TILE);
    const member = await actorAt(MEMBER_TILE);
    const leaderTown = await joinTown(leader.ticket);
    await waitUntil(
      () => leaderTown.state.players.has(leader.character.id),
      10_000,
      'leader joined town',
    );
    const memberTown = await joinTown(member.ticket, leaderTown.roomId);
    await waitUntil(
      () => memberTown.state.players.has(member.character.id),
      10_000,
      'member joined town',
    );
    await waitUntil(
      () => leaderTown.state.players.has(member.character.id),
      10_000,
      'leader sees the member',
    );
    await formParty(leaderTown, memberTown, member);

    const transfers = [leaderTown, memberTown].map((room) =>
      waitForMessage<SessionTransfer>(room, 'session.transfer', (payload: unknown) =>
        sessionTransferSchema.parse(payload),
      ),
    );
    enter(leaderTown);
    const hops = await Promise.all(transfers);
    await Promise.all([leaderTown.leave(), memberTown.leave()]);
    const instanceRoomId = hops[0]?.roomId ?? '';
    expect(instanceRoomId).not.toBe('');
    const leaderRoom = await joinInstance(instanceRoomId, leader);
    const memberRoom = await joinInstance(instanceRoomId, member);
    await waitUntil(
      () => leaderRoom.state.players.has(member.character.id),
      10_000,
      'both players inside the instance',
    );
    return { leader, member, leaderRoom, memberRoom, instanceRoomId };
  }

  function drop(room: WorldRoom): void {
    room.reconnection.enabled = false;
    room.connection.close();
  }

  beforeAll(async () => {
    const port = await reservePort();
    const url = requireDatabaseUrl();
    database = createDatabase(url, { max: 5 });
    db = database.db;

    const env: GameServerEnv = {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      GAME_SERVER_HOST: '127.0.0.1',
      GAME_SERVER_PORT: port,
      DATABASE_URL: url,
      GAME_SERVER_ID: 'game-server-dungeon-reconnect-test',
      GAME_SERVER_REALM: 'classic-01',
      INTERNAL_ADMIN_TOKEN: 'test-internal-admin-token-123',
    };

    runtime = createGameServer({
      env,
      logger: logger(),
      database: db,
      contentStore: fastDungeonContent(),
      world: {
        reconnectGraceSeconds: 1,
        dungeonSeatTtlMs: 3_000,
        checkpointIntervalMs: 250,
        combatRng: () => 0.5,
        economyRng: () => 0,
        playerRespawnMs: 400,
      },
    });

    await runtime.listen();
    baseUrl = `http://127.0.0.1:${port}`;
  }, 30_000);

  afterEach(async () => {
    await Promise.allSettled(cleanups.splice(0).map((cleanup) => cleanup()));
    clients.splice(0);
  });

  afterAll(async () => {
    await runtime?.shutdown();
    await database?.close();
  });

  it('routes a member who missed the socket grace back into the running instance', async () => {
    const { leader, member, leaderRoom, memberRoom, instanceRoomId } = await setupInstance();

    // Walk far enough in that the seat's position is distinguishable from any
    // spawn point.
    moveTo(memberRoom, INSIDE_TILE);
    await waitUntil(
      () => {
        const player = memberRoom.state.players.get(member.character.id);
        return (
          player !== undefined &&
          Math.floor(player.x / TILE_UNITS) === INSIDE_TILE.x &&
          Math.floor(player.y / TILE_UNITS) === INSIDE_TILE.y
        );
      },
      15_000,
      'member reached the inner hall',
    );
    const before = memberRoom.state.players.get(member.character.id);
    expect(before).toBeDefined();
    if (before === undefined) {
      return;
    }
    const seatTile = {
      x: Math.floor(before.x / TILE_UNITS),
      y: Math.floor(before.y / TILE_UNITS),
    };

    // The roster keeps the offline member while their seat is reserved.
    const roster = waitForParty(
      leaderRoom,
      (snapshot) =>
        snapshot.party?.members.length === 2 &&
        snapshot.party.members.some(
          (view) => view.playerId === member.character.id && !view.connected,
        ),
      10_000,
    );
    drop(memberRoom);
    await waitUntil(
      () => leaderRoom.state.players.get(member.character.id) === undefined,
      10_000,
      'dropped member left the instance state',
    );
    await roster;

    // A fresh login (new ticket, no Colyseus reconnection token) starts in town
    // and must be transferred straight back into the same instance room.
    const town = await joinTown(await issueTicket(db, member));
    const transfer = await waitForMessage<SessionTransfer>(
      town,
      'session.transfer',
      (payload: unknown) => sessionTransferSchema.parse(payload),
    );
    expect(transfer.mapId).toBe(ASHEN_ALTAR_MAP_ID);
    expect(transfer.roomId).toBe(instanceRoomId);

    const resumed = await joinInstance(transfer.roomId ?? '', member);
    await waitUntil(
      () => resumed.state.players.has(member.character.id),
      10_000,
      'member back inside the instance',
    );
    const after = resumed.state.players.get(member.character.id);
    expect(after).toBeDefined();
    if (after === undefined) {
      return;
    }
    expect({
      x: Math.floor(after.x / TILE_UNITS),
      y: Math.floor(after.y / TILE_UNITS),
    }).toEqual(seatTile);
    await waitUntil(
      () => leaderRoom.state.players.get(member.character.id) !== undefined,
      10_000,
      'leader sees the resumed member',
    );

    // Rejoining is not a second run: both members still spent one daily entry.
    const rows = await db
      .select()
      .from(characterDungeonEntries)
      .where(
        inArray(characterDungeonEntries.characterId, [leader.character.id, member.character.id]),
      );
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.used === 1)).toBe(true);
  }, 120_000);

  it('removes a member from the party when the rejoin window expires', async () => {
    const { member, leaderRoom, memberRoom } = await setupInstance();

    const roster = waitForParty(
      leaderRoom,
      (snapshot) => snapshot.party?.members.length === 1,
      20_000,
    );
    drop(memberRoom);
    await waitUntil(
      () => leaderRoom.state.players.get(member.character.id) === undefined,
      10_000,
      'dropped member left the instance state',
    );
    const expired = await roster;
    expect(expired.party?.members.map((view) => view.playerId)).not.toContain(member.character.id);

    // A login after the window starts at the entrance with no instance route.
    const town = await joinTown(await issueTicket(db, member));
    await waitForMessage(town, 'party.snapshot', (payload: unknown) =>
      partySnapshotSchema.parse(payload),
    );
    expect(town.state.players.has(member.character.id)).toBe(true);
  }, 120_000);
});
