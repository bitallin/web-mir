import { randomUUID } from 'node:crypto';
import { createServer as createNetServer } from 'node:net';

import { Client, type Room as SdkRoom } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  STARTER_TOWN_MAP_ID,
  combatEventSchema,
  commandRejectedSchema,
  dungeonSnapshotSchema,
  partyInviteViewSchema,
  partySnapshotSchema,
  sessionTransferSchema,
  systemNoticeSchema,
  worldRoomNameFor,
  type CombatEvent,
  type CommandRejected,
  type DungeonSnapshot,
  type PartyInviteView,
  type PartySnapshot,
  type SessionTransfer,
  type SystemNotice,
} from '@web-legend/contracts';
import { ASHEN_ALTAR_MAP_ID } from '@web-legend/contracts/maps';
import { WorldState, type WorldStateInstance } from '@web-legend/contracts/world-state';
import { BASE_CONTENT_BUNDLE, contentChecksum } from '@web-legend/content-schema';
import { dailyPeriodKey } from '@web-legend/game-domain';
import { createLogger } from '@web-legend/observability';
import {
  assetCommands,
  characterDungeonEntries,
  createDatabase,
  currencyLedger,
  type Database,
  type DatabaseHandle,
} from '@web-legend/persistence';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { GameServerEnv } from '../src/env';
import { createGameServer, type GameServerRuntime } from '../src/server';
import type { ContentProvider } from '../src/world/contentStore';
import { createActor, issueTicket, tileUnits, type TestActor } from './worldTestHelpers';

const databaseUrl = process.env.DATABASE_URL;
const LEADER_TILE = { x: 22, y: 8 };
const MEMBER_TILE = { x: 23, y: 9 };
const BOSS = 'altar_warden_1';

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

async function waitForRows<T>(
  read: () => Promise<T[]>,
  label: string,
  timeoutMs = 10_000,
): Promise<T[]> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const rows = await read();
    if (rows.length > 0) {
      return rows;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

type WorldRoom = SdkRoom<unknown, WorldStateInstance>;

function joinOptions(ticket: string): Record<string, unknown> {
  return { protocolVersion: PROTOCOL_VERSION, ticket };
}

/** The altar boss dies in a few hits so the clear-reward wiring stays cheap. */
function fastDungeonContent(): ContentProvider {
  const bundle = structuredClone(BASE_CONTENT_BUNDLE);
  const warden = bundle.monsters.altar_warden;
  if (warden === undefined) {
    throw new Error('base content is missing the altar warden');
  }
  bundle.monsters.altar_warden = {
    ...warden,
    maxHp: 320,
    attack: 1,
    aggroTiles: 2,
  };
  for (const id of ['altar_guardian', 'altar_priest']) {
    const monster = bundle.monsters[id];
    if (monster !== undefined) {
      bundle.monsters[id] = { ...monster, maxHp: 1, attack: 1 };
    }
  }
  const content = { version: 'test-fast-dungeon', checksum: contentChecksum(bundle), bundle };
  return { snapshot: () => content, start: () => Promise.resolve(), stop: () => undefined };
}

describe.runIf(databaseUrl !== undefined)('dungeon daily loop', () => {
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

  function enterRejection(room: WorldRoom): Promise<CommandRejected> {
    return waitForMessage<CommandRejected>(room, 'command.rejected', (payload) =>
      commandRejectedSchema.parse(payload),
    );
  }

  function requestStatus(room: WorldRoom): Promise<DungeonSnapshot> {
    const status = waitForMessage<DungeonSnapshot>(room, 'dungeon.snapshot', (payload) =>
      dungeonSnapshotSchema.parse(payload),
    );
    room.send('dungeon.status', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      npcId: 'trial_envoy',
    });
    return status;
  }

  async function actorAt(position: { x: number; y: number }, level = 12): Promise<TestActor> {
    return createActor(db, 'Dung', {
      mapId: STARTER_TOWN_MAP_ID,
      position: tileUnits(position),
      level,
    });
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

  async function setupParty(): Promise<{
    leader: TestActor;
    member: TestActor;
    leaderRoom: WorldRoom;
    memberRoom: WorldRoom;
  }> {
    const leader = await actorAt(LEADER_TILE);
    const member = await actorAt(MEMBER_TILE);
    const leaderRoom = await joinTown(leader.ticket);
    await waitUntil(
      () => leaderRoom.state.players.has(leader.character.id),
      10_000,
      'leader joined town',
    );
    const memberRoom = await joinTown(member.ticket, leaderRoom.roomId);
    await waitUntil(
      () => memberRoom.state.players.has(member.character.id),
      10_000,
      'member joined town',
    );
    await waitUntil(
      () => leaderRoom.state.players.has(member.character.id),
      10_000,
      'leader sees the member',
    );
    await formParty(leaderRoom, memberRoom, member);
    return { leader, member, leaderRoom, memberRoom };
  }

  beforeAll(async () => {
    const port = await reservePort();
    database = createDatabase(requireDatabaseUrl(), { max: 5 });
    db = database.db;

    const env: GameServerEnv = {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      GAME_SERVER_HOST: '127.0.0.1',
      GAME_SERVER_PORT: port,
      DATABASE_URL: requireDatabaseUrl(),
      GAME_SERVER_ID: 'game-server-dungeon-daily-test',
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
        checkpointIntervalMs: 250,
        combatRng: () => 0.5,
        economyRng: () => 0,
        playerRespawnMs: 400,
      },
    });

    await runtime.listen();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await Promise.allSettled(cleanups.splice(0).map((cleanup) => cleanup()));
    clients.splice(0);
  });

  afterAll(async () => {
    await runtime?.shutdown();
    await database?.close();
  });

  it('reports three entries and charges one on a real entry', async () => {
    const { leader, leaderRoom, memberRoom } = await setupParty();

    const before = await requestStatus(leaderRoom);
    expect(before).toMatchObject({
      dungeonMapId: ASHEN_ALTAR_MAP_ID,
      dailyLimit: 3,
      used: 0,
      remaining: 3,
    });

    const transfers = [leaderRoom, memberRoom].map((room) =>
      waitForMessage<SessionTransfer>(room, 'session.transfer', (payload: unknown) =>
        sessionTransferSchema.parse(payload),
      ),
    );
    enter(leaderRoom);
    await Promise.all(transfers);
    await Promise.all([leaderRoom.leave(), memberRoom.leave()]);

    // Re-enter town with fresh tickets; the spent entry must survive the hop.
    const backLeaderRoom = await joinTown(await issueTicket(db, leader));
    await waitUntil(
      () => backLeaderRoom.state.players.has(leader.character.id),
      10_000,
      'leader rejoined town',
    );
    const after = await requestStatus(backLeaderRoom);
    expect(after).toMatchObject({ used: 1, remaining: 2 });
  });

  it('rejects the whole party when one member has no entries left', async () => {
    const { leader, member, leaderRoom } = await setupParty();
    const reset = BASE_CONTENT_BUNDLE.rules?.dailyReset;
    if (reset === undefined) {
      throw new Error('base content is missing rules.dailyReset');
    }
    const periodKey = dailyPeriodKey(new Date(), reset);
    await db.insert(characterDungeonEntries).values([
      { characterId: leader.character.id, dungeonMapId: ASHEN_ALTAR_MAP_ID, periodKey, used: 3 },
      { characterId: member.character.id, dungeonMapId: ASHEN_ALTAR_MAP_ID, periodKey, used: 3 },
    ]);

    const rejection = enterRejection(leaderRoom);
    enter(leaderRoom);
    expect((await rejection).code).toBe('DUNGEON_DAILY_LIMIT');

    const status = await requestStatus(leaderRoom);
    expect(status).toMatchObject({ used: 3, remaining: 0 });
  });

  it('pays the clear bonus to every member still inside', async () => {
    const { leader, member, leaderRoom, memberRoom } = await setupParty();

    const transfers = [leaderRoom, memberRoom].map((room) =>
      waitForMessage<SessionTransfer>(room, 'session.transfer', (payload: unknown) =>
        sessionTransferSchema.parse(payload),
      ),
    );
    enter(leaderRoom);
    const hops = await Promise.all(transfers);
    await Promise.all([leaderRoom.leave(), memberRoom.leave()]);
    const roomId = hops[0]?.roomId ?? '';
    const rooms = await Promise.all([joinInstance(roomId, leader), joinInstance(roomId, member)]);
    await waitUntil(
      () => rooms.every((room) => room.state.players.size === 2),
      10_000,
      'both players in the instance',
    );
    // Auto-attack only accepts a target inside the player's view, so walk up
    // the hall until the warden enters the area of interest.
    for (const room of rooms) {
      room.send('move.to', {
        protocolVersion: PROTOCOL_VERSION,
        commandId: randomUUID(),
        clientSequence: nextSequence(),
        targetTileX: 16,
        targetTileY: 10,
      });
    }
    await waitUntil(
      () => rooms.every((room) => room.state.monsters.get(BOSS) !== undefined),
      15_000,
      'dungeon boss visible',
    );

    const events: CombatEvent[] = [];
    const noticesByRoom = rooms.map(() => [] as SystemNotice[]);
    for (const [index, room] of rooms.entries()) {
      const bucket = noticesByRoom[index];
      room.onMessage('combat.event', (payload: unknown) => {
        events.push(combatEventSchema.parse(payload));
      });
      room.onMessage('system.notice', (payload: unknown) => {
        bucket?.push(systemNoticeSchema.parse(payload));
      });
    }
    for (const [index, room] of rooms.entries()) {
      room.send('combat.autoAttack.start', {
        protocolVersion: PROTOCOL_VERSION,
        commandId: randomUUID(),
        clientSequence: 100 + index,
        targetId: BOSS,
      });
    }

    await waitUntil(
      () =>
        events.some(
          (event) =>
            event.kind === 'death' && event.entityType === 'monster' && event.entityId === BOSS,
        ),
      60_000,
      'dungeon boss death',
    );
    await waitUntil(
      () =>
        noticesByRoom.every((bucket) =>
          bucket.some((notice) => notice.message.includes('副本通关奖励')),
        ),
      10_000,
      'clear reward notice in both rooms',
    );

    const instanceIds = new Set<string>();
    for (const actor of [leader, member]) {
      const commands = await waitForRows(
        () =>
          db
            .select()
            .from(assetCommands)
            .where(
              and(
                eq(assetCommands.characterId, actor.character.id),
                eq(assetCommands.kind, 'dungeon_clear_reward'),
              ),
            ),
        'clear reward command',
      );
      expect(commands).toHaveLength(1);
      const key = commands[0]?.idempotencyKey ?? '';
      const match = /^dungeon-clear:(dungeon-[0-9a-f]{8}):(.+)$/u.exec(key);
      expect(match).not.toBeNull();
      expect(match?.[2]).toBe(actor.character.id);
      if (match?.[1] !== undefined) {
        instanceIds.add(match[1]);
      }
      const ledger = await db
        .select()
        .from(currencyLedger)
        .where(
          and(
            eq(currencyLedger.characterId, actor.character.id),
            eq(currencyLedger.reason, 'dungeon_clear'),
          ),
        );
      expect(ledger).toHaveLength(1);
      expect(ledger[0]?.delta).toBe(120);
    }
    // Both members were paid by the same instance run.
    expect(instanceIds.size).toBe(1);
  }, 120_000);
});
