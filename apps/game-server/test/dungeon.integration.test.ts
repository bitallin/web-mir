import { randomUUID } from 'node:crypto';
import { createServer as createNetServer } from 'node:net';

import { Client, type Room as SdkRoom } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  STARTER_TOWN_MAP_ID,
  commandRejectedSchema,
  partyInviteViewSchema,
  partySnapshotSchema,
  sessionTransferSchema,
  worldRoomNameFor,
  type CommandRejected,
  type PartyInviteView,
  type PartySnapshot,
  type SessionTransfer,
} from '@web-legend/contracts';
import { ASHEN_ALTAR_MAP_ID } from '@web-legend/contracts/maps';
import { WorldState, type WorldStateInstance } from '@web-legend/contracts/world-state';
import { createLogger } from '@web-legend/observability';
import { createDatabase, type Database, type DatabaseHandle } from '@web-legend/persistence';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { GameServerEnv } from '../src/env';
import { createGameServer, type GameServerRuntime } from '../src/server';
import { createActor, issueTicket, tileUnits, type TestActor } from './worldTestHelpers';

const databaseUrl = process.env.DATABASE_URL;
const LEADER_TILE = { x: 22, y: 8 };
const MEMBER_TILE = { x: 23, y: 9 };
const FAR_TILE = { x: 15, y: 15 };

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

describe.runIf(databaseUrl !== undefined)('dungeon instances', () => {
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

  /** The first actor creates the town room; the others join that same room. */
  async function joinTown(ticket: string, roomId?: string): Promise<WorldRoom> {
    const room = (await (roomId === undefined
      ? client().create(worldRoomNameFor(STARTER_TOWN_MAP_ID), joinOptions(ticket), WorldState)
      : client().joinById(roomId, joinOptions(ticket), WorldState))) as WorldRoom;
    cleanups.push(async () => {
      await room.leave();
    });
    return room;
  }

  async function formParty(
    roomA: WorldRoom,
    roomB: WorldRoom,
    actorA: TestActor,
    actorB: TestActor,
  ): Promise<void> {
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
    const snapshot = await joined;
    expect(snapshot.party?.leaderId).toBe(actorA.character.id);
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

  async function actorAt(position: { x: number; y: number }, level = 10): Promise<TestActor> {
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
      GAME_SERVER_ID: 'game-server-dungeon-test',
      GAME_SERVER_REALM: 'classic-01',
      INTERNAL_ADMIN_TOKEN: 'test-internal-admin-token-123',
    };

    runtime = createGameServer({
      env,
      logger: logger(),
      database: db,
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

  it('opens a three-player instance and returns everyone on exit', async () => {
    const leader = await actorAt(LEADER_TILE);
    const member = await actorAt(MEMBER_TILE);
    const third = await actorAt({ x: 24, y: 8 });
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
    const thirdRoom = await joinTown(third.ticket, leaderRoom.roomId);
    await waitUntil(
      () => thirdRoom.state.players.has(third.character.id),
      10_000,
      'third member joined town',
    );
    await waitUntil(
      () => leaderRoom.state.players.has(third.character.id),
      10_000,
      'leader sees the third member',
    );
    await formParty(leaderRoom, memberRoom, leader, member);

    // A third member joins the same party; the dungeon caps the instance at 3.
    const thirdInvite = waitForMessage<PartyInviteView>(thirdRoom, 'party.invite', (payload) =>
      partyInviteViewSchema.parse(payload),
    );
    leaderRoom.send('party.invite', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetPlayerId: third.character.id,
    });
    const invite = await thirdInvite;
    const joined = waitForParty(thirdRoom, (snapshot) => snapshot.party?.members.length === 3);
    thirdRoom.send('party.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      inviteId: invite.inviteId,
    });
    await joined;

    // Subscribe before sending: every room receives the transfer in the same
    // tick the instance is created.
    const rooms = [leaderRoom, memberRoom, thirdRoom];
    const transfers = rooms.map((room) =>
      waitForMessage<SessionTransfer>(room, 'session.transfer', (payload: unknown) =>
        sessionTransferSchema.parse(payload),
      ),
    );
    enter(leaderRoom);
    const hops = await Promise.all(transfers);
    for (const hop of hops) {
      expect(hop.mapId).toBe(ASHEN_ALTAR_MAP_ID);
      expect(hop.roomId).toBe(hops[0]?.roomId);
    }

    await Promise.all(rooms.map((room) => room.leave()));
    const roomId = hops[0]?.roomId ?? '';
    const instances = await Promise.all(
      [leader, member, third].map((actor) => joinInstance(roomId, actor)),
    );
    await waitUntil(
      () => instances[0]?.state.players.size === 3,
      10_000,
      'all three players in the instance',
    );
    for (const instance of instances) {
      expect(instance.state.mapId).toBe(ASHEN_ALTAR_MAP_ID);
    }

    const exits = instances.map((instance) =>
      waitForMessage<SessionTransfer>(instance, 'session.transfer', (payload: unknown) =>
        sessionTransferSchema.parse(payload),
      ),
    );
    for (const instance of instances) {
      instance.send('dungeon.leave', {
        protocolVersion: PROTOCOL_VERSION,
        commandId: randomUUID(),
        clientSequence: nextSequence(),
      });
    }
    for (const exit of await Promise.all(exits)) {
      expect(exit.mapId).toBe(STARTER_TOWN_MAP_ID);
      expect(exit.roomId).toBeUndefined();
    }
  });

  it('rejects entry unless the leader has a ready party at the gate', async () => {
    const leader = await actorAt(LEADER_TILE);
    const member = await actorAt(FAR_TILE, 5);
    const outsider = await actorAt({ x: 20, y: 8 });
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
    const outsiderRoom = await joinTown(outsider.ticket, leaderRoom.roomId);
    await waitUntil(
      () => outsiderRoom.state.players.has(outsider.character.id),
      10_000,
      'outsider joined town',
    );

    const solo = enterRejection(outsiderRoom);
    enter(outsiderRoom);
    expect((await solo).code).toBe('DUNGEON_PARTY_REQUIRED');

    await formParty(leaderRoom, memberRoom, leader, member);

    const notLeader = enterRejection(memberRoom);
    enter(memberRoom);
    expect((await notLeader).code).toBe('DUNGEON_NOT_LEADER');

    // The member is far away and under the level requirement; distance is the
    // first failure the leader sees.
    const notReady = enterRejection(leaderRoom);
    enter(leaderRoom);
    expect((await notReady).code).toBe('DUNGEON_PARTY_NOT_READY');
  });

  it('sends a member out when they leave the party inside the instance', async () => {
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
    await formParty(leaderRoom, memberRoom, leader, member);

    const leaderTransfer = waitForMessage<SessionTransfer>(
      leaderRoom,
      'session.transfer',
      (payload: unknown) => sessionTransferSchema.parse(payload),
    );
    const memberTransfer = waitForMessage<SessionTransfer>(
      memberRoom,
      'session.transfer',
      (payload: unknown) => sessionTransferSchema.parse(payload),
    );
    enter(leaderRoom);
    const [leaderHop, memberHop] = await Promise.all([leaderTransfer, memberTransfer]);
    await Promise.all([leaderRoom.leave(), memberRoom.leave()]);
    const roomId = leaderHop.roomId ?? memberHop.roomId ?? '';
    const leaderInstance = await joinInstance(roomId, leader);
    const memberInstance = await joinInstance(roomId, member);
    await waitUntil(
      () =>
        leaderInstance.state.players.has(leader.character.id) &&
        leaderInstance.state.players.has(member.character.id),
      10_000,
      'both players in the instance',
    );

    const memberExit = waitForMessage<SessionTransfer>(
      memberInstance,
      'session.transfer',
      (payload: unknown) => sessionTransferSchema.parse(payload),
    );
    memberInstance.send('party.leave', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
    });
    const exit = await memberExit;
    expect(exit.mapId).toBe(STARTER_TOWN_MAP_ID);
    // The leader stays until they leave explicitly.
    await new Promise<void>((resolve) => setTimeout(resolve, 1_200));
    expect(leaderInstance.state.players.has(leader.character.id)).toBe(true);
  });

  it('rejects an outsider who joins the instance room by id', async () => {
    const leader = await actorAt(LEADER_TILE);
    const member = await actorAt(MEMBER_TILE);
    const outsider = await actorAt({ x: 20, y: 8 });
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
    await formParty(leaderRoom, memberRoom, leader, member);

    const transfer = waitForMessage<SessionTransfer>(
      leaderRoom,
      'session.transfer',
      (payload: unknown) => sessionTransferSchema.parse(payload),
    );
    enter(leaderRoom);
    const hop = await transfer;
    await leaderRoom.leave();
    const roomId = hop.roomId ?? '';

    await expect(
      client().joinById(roomId, joinOptions(await issueTicket(db, outsider)), WorldState),
    ).rejects.toThrow();
  });
});
