import { randomUUID } from 'node:crypto';
import { createServer as createNetServer } from 'node:net';

import { Client, type Room as SdkRoom } from '@colyseus/sdk';
import {
  MONSTER_STATE_CODES,
  PROTOCOL_VERSION,
  STARTER_TOWN_MAP_ID,
  STARTER_WILDS_MAP_ID,
  TILE_UNITS,
  chatMessageSchema,
  commandRejectedSchema,
  friendPresenceSchema,
  friendRefreshSchema,
  friendSnapshotSchema,
  lootClaimedSchema,
  partyInviteViewSchema,
  partySnapshotSchema,
  questUpdateSchema,
  sessionTransferSchema,
  worldRoomNameFor,
  type ChatMessage,
  type CommandRejected,
  type FriendPresence,
  type FriendRefresh,
  type FriendSnapshot,
  type PartyInviteView,
  type PartySnapshot,
  type QuestUpdate,
} from '@web-legend/contracts';
import { WorldState, type WorldStateInstance } from '@web-legend/contracts/world-state';
import { createLogger } from '@web-legend/observability';
import {
  assetCommands,
  characterQuests,
  characters,
  createDatabase,
  itemInstances,
  worldDrops,
  type Database,
  type DatabaseHandle,
} from '@web-legend/persistence';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { GameServerEnv } from '../src/env';
import { createGameServer, type GameServerRuntime } from '../src/server';
import {
  createActor,
  issueTicket,
  tileUnits,
  type CreateActorOptions,
  type TestActor,
} from './worldTestHelpers';

const databaseUrl = process.env.DATABASE_URL;
/** Slime next to the room's south-west pocket; no other spawn overlaps it. */
const SLIME = 'wilds_slime_2';
const SAFE_TILE = { x: 2, y: 16 };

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

async function waitForDatabase(
  read: () => Promise<boolean>,
  timeoutMs = 10_000,
  label = 'database condition',
): Promise<void> {
  const startedAt = Date.now();
  for (;;) {
    if (await read()) {
      return;
    }
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error(`Timed out waiting for ${label}`);
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 25));
  }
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

function waitForFriendSnapshot(
  room: SdkRoom,
  predicate: (snapshot: FriendSnapshot) => boolean,
  timeoutMs = 5_000,
): Promise<FriendSnapshot> {
  return new Promise((resolve, reject) => {
    let unsubscribe: () => void = () => undefined;
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error('Timed out waiting for a matching friend snapshot'));
    }, timeoutMs);
    unsubscribe = room.onMessage('friend.snapshot', (payload: unknown) => {
      const parsed = friendSnapshotSchema.parse(payload);
      if (!predicate(parsed)) {
        return;
      }
      clearTimeout(timer);
      unsubscribe();
      resolve(parsed);
    });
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

type WorldRoom = SdkRoom<unknown, WorldStateInstance>;

function joinOptions(ticket: string): Record<string, unknown> {
  return { protocolVersion: PROTOCOL_VERSION, ticket };
}

describe.runIf(databaseUrl !== undefined)('world_map parties', () => {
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

  async function createMapRoom(mapId: string, ticket: string): Promise<WorldRoom> {
    const room = (await client().create(
      worldRoomNameFor(mapId),
      joinOptions(ticket),
      WorldState,
    )) as WorldRoom;
    cleanups.push(async () => {
      await room.leave();
    });
    return room;
  }

  function createWorld(ticket: string): Promise<WorldRoom> {
    return createMapRoom(STARTER_WILDS_MAP_ID, ticket);
  }

  async function joinWorld(roomId: string, ticket: string): Promise<WorldRoom> {
    const room = (await client().joinById(roomId, joinOptions(ticket), WorldState)) as WorldRoom;
    cleanups.push(async () => {
      await room.leave();
    });
    return room;
  }

  function actorAt(position: { x: number; y: number }, options: CreateActorOptions = {}) {
    return createActor(db, 'Party', {
      mapId: STARTER_WILDS_MAP_ID,
      position: tileUnits(position),
      level: 3,
      ...options,
    });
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
    expect(invite.fromPlayerId).toBe(actorA.character.id);

    const joined = waitForParty(roomB, (snapshot) => snapshot.party !== null);
    roomB.send('party.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      inviteId: invite.inviteId,
    });
    const snapshot = await joined;
    expect(snapshot.party?.members).toHaveLength(2);
    expect(snapshot.party?.leaderId).toBe(actorA.character.id);
  }

  async function killSlime(room: WorldRoom): Promise<void> {
    await waitUntil(
      () => room.state.monsters.get(SLIME) !== undefined,
      5_000,
      'slime visible to the killer',
    );
    room.send('combat.autoAttack.start', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetId: SLIME,
    });
    // Auto attack is a server loop; wait for the synced death state rather than
    // pacing swings from the test.
    await waitUntil(
      () => room.state.monsters.get(SLIME)?.state === MONSTER_STATE_CODES.dead,
      30_000,
      'slime death',
    );
  }

  async function characterExp(characterId: string): Promise<number> {
    const [row] = await db.select().from(characters).where(eq(characters.id, characterId));
    if (row === undefined) {
      throw new Error('character row missing');
    }
    return row.exp;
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
      GAME_SERVER_ID: 'game-server-party-test',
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
        monsterRespawnMs: 2_000,
        playerRespawnMs: 400,
        // These tests exercise manual party loot sharing; auto-pickup has its
        // own room test in economy.integration.test.ts.
        autoPickup: false,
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

  it('invites, accepts, leaves and disbands a party', async () => {
    const actorA = await actorAt(SAFE_TILE);
    const actorB = await actorAt({ x: 2, y: 17 });
    const roomA = await createWorld(actorA.ticket);
    await waitUntil(
      () => roomA.state.players.has(actorA.character.id),
      10_000,
      'first player joined',
    );
    const roomB = await joinWorld(roomA.roomId, actorB.ticket);
    await waitUntil(
      () => roomB.state.players.has(actorB.character.id),
      10_000,
      'second player joined',
    );
    await waitUntil(
      () => roomA.state.players.has(actorB.character.id),
      10_000,
      'first player sees the second',
    );

    const selfRejection = waitForMessage<CommandRejected>(roomA, 'command.rejected', (payload) =>
      commandRejectedSchema.parse(payload),
    );
    roomA.send('party.invite', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetPlayerId: actorA.character.id,
    });
    expect((await selfRejection).code).toBe('PARTY_SELF');

    await formParty(roomA, roomB, actorA, actorB);

    const leftA = waitForParty(
      roomA,
      (snapshot) =>
        snapshot.party?.members.map((member) => member.playerId).join() === actorA.character.id,
    );
    const leftB = waitForParty(roomB, (snapshot) => snapshot.party === null);
    roomB.send('party.leave', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
    });
    await Promise.all([leftA, leftB]);

    // The session's own departure also leaves the party: a dropped member must
    // not keep a roster slot after the reconnect grace expires.
    const invite = waitForMessage<PartyInviteView>(roomB, 'party.invite', (payload) =>
      partyInviteViewSchema.parse(payload),
    );
    roomA.send('party.invite', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetPlayerId: actorB.character.id,
    });
    const secondInvite = await invite;
    const joined = waitForParty(roomB, (snapshot) => snapshot.party !== null);
    roomB.send('party.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      inviteId: secondInvite.inviteId,
    });
    await joined;

    // Closing the socket drops the member after the consented close, keeping
    // the leader's party of one.
    const afterLeave = waitForParty(
      roomA,
      (snapshot) =>
        snapshot.party?.members.map((member) => member.playerId).join() === actorA.character.id,
      10_000,
    );
    await roomB.leave();
    await afterLeave;
  });

  it('keeps party chat private and lets the leader hand over command', async () => {
    const actorA = await actorAt(SAFE_TILE);
    const actorB = await actorAt({ x: 3, y: 16 });
    const outsider = await actorAt({ x: 4, y: 16 });
    const roomA = await createWorld(actorA.ticket);
    const roomB = await joinWorld(roomA.roomId, actorB.ticket);
    const roomC = await joinWorld(roomA.roomId, outsider.ticket);
    await waitUntil(
      () =>
        roomA.state.players.has(actorB.character.id) &&
        roomA.state.players.has(outsider.character.id),
      10_000,
      'both members visible to the leader',
    );
    await formParty(roomA, roomB, actorA, actorB);

    // Party chat reaches the member but never the stranger sharing the map.
    const outsiderMessages: ChatMessage[] = [];
    const unsubscribeOutsider = roomC.onMessage('chat.message', (payload: unknown) => {
      outsiderMessages.push(chatMessageSchema.parse(payload));
    });
    try {
      const partyChat = waitForMessage<ChatMessage>(roomB, 'chat.message', (payload) =>
        chatMessageSchema.parse(payload),
      );
      roomA.send('chat.send', {
        protocolVersion: PROTOCOL_VERSION,
        clientMessageId: randomUUID(),
        channel: 'party',
        message: 'regroup behind the tree',
      });
      const delivered = await partyChat;
      expect(delivered).toMatchObject({
        channel: 'party',
        playerId: actorA.character.id,
        message: 'regroup behind the tree',
      });

      // The stranger still receives map chat, which proves they were attached
      // and simply excluded from the party message rather than missing both.
      const mapChat = waitForMessage<ChatMessage>(roomC, 'chat.message', (payload) =>
        chatMessageSchema.parse(payload),
      );
      roomA.send('chat.send', {
        protocolVersion: PROTOCOL_VERSION,
        clientMessageId: randomUUID(),
        channel: 'map',
        message: 'map broadcast',
      });
      expect((await mapChat).channel).toBe('map');
      await waitUntil(() => outsiderMessages.length > 0, 5_000, 'stranger chat delivery');
      expect(outsiderMessages.filter((entry) => entry.channel === 'party')).toEqual([]);
      expect(outsiderMessages.map((entry) => entry.message)).toContain('map broadcast');
    } finally {
      unsubscribeOutsider();
    }

    // The leader hands leadership over; the roster updates in both rooms and
    // the old leader loses the right to manage members.
    const promoted = waitForParty(
      roomB,
      (snapshot) => snapshot.party?.leaderId === actorB.character.id,
    );
    roomA.send('party.transfer', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetPlayerId: actorB.character.id,
    });
    await promoted;

    const notLeader = waitForMessage<CommandRejected>(roomA, 'command.rejected', (payload) =>
      commandRejectedSchema.parse(payload),
    );
    roomA.send('party.kick', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetPlayerId: actorB.character.id,
    });
    expect((await notLeader).code).toBe('PARTY_NOT_LEADER');

    // The new leader kicks the old one; the kicked player's roster clears even
    // though their presence in the world is unchanged.
    const cleared = waitForParty(roomA, (snapshot) => snapshot.party === null);
    const remaining = waitForParty(roomB, (snapshot) => snapshot.party?.members.length === 1);
    roomB.send('party.kick', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetPlayerId: actorA.character.id,
    });
    await cleared;
    const remainingSnapshot = await remaining;
    expect(remainingSnapshot.party?.leaderId).toBe(actorB.character.id);
    expect(remainingSnapshot.party?.members[0]?.playerId).toBe(actorB.character.id);

    // A kicked player cannot keep talking on the party channel.
    const rejected = waitForMessage<CommandRejected>(roomA, 'command.rejected', (payload) =>
      commandRejectedSchema.parse(payload),
    );
    roomA.send('chat.send', {
      protocolVersion: PROTOCOL_VERSION,
      clientMessageId: randomUUID(),
      channel: 'party',
      message: 'still here?',
    });
    expect((await rejected).code).toBe('PARTY_NOT_IN_PARTY');
  });

  it('adds a friend and invites them into the party from another map', async () => {
    const alice = await actorAt(SAFE_TILE);
    const bob = await actorAt({ x: 3, y: 16 });
    // Carol stays far away so a later invite falls outside the nearby range.
    const carol = await actorAt({ x: 20, y: 16 });
    const roomA = await createWorld(alice.ticket);
    const roomB = await joinWorld(roomA.roomId, bob.ticket);
    const roomC = await joinWorld(roomA.roomId, carol.ticket);
    await waitUntil(
      () =>
        roomA.state.players.has(bob.character.id) && roomC.state.players.has(carol.character.id),
      10_000,
      'friends visible in the wilds',
    );

    const initial = waitForFriendSnapshot(roomA, (snapshot) => snapshot.friends.length === 0);
    roomA.send('friend.list', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
    });
    await initial;

    // Alice asks Bob; the server alerts Bob's room with a refresh.
    const requestRefresh = waitForMessage<FriendRefresh>(roomB, 'friend.refresh', (payload) =>
      friendRefreshSchema.parse(payload),
    );
    roomA.send('friend.request', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetPlayerId: bob.character.id,
    });
    await requestRefresh;

    const incoming = waitForFriendSnapshot(roomB, (snapshot) => snapshot.incoming.length === 1);
    roomB.send('friend.list', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
    });
    const pending = await incoming;
    const requestId = pending.incoming[0]?.requestId;
    expect(requestId).toBeDefined();
    expect(pending.incoming[0]?.displayName).toBe(alice.character.name);

    const bobFriends = waitForFriendSnapshot(roomB, (snapshot) => snapshot.friends.length === 1);
    const aliceRefresh = waitForMessage<FriendRefresh>(roomA, 'friend.refresh', (payload) =>
      friendRefreshSchema.parse(payload),
    );
    roomB.send('friend.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      requestId: requestId as string,
    });
    await bobFriends;
    await aliceRefresh;

    const aliceFriends = waitForFriendSnapshot(
      roomA,
      (snapshot) => snapshot.friends.length === 1 && snapshot.friends[0]?.online === true,
    );
    roomA.send('friend.list', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
    });
    expect((await aliceFriends).friends[0]?.playerId).toBe(bob.character.id);

    // Bob crosses to town; Alice learns he is online there through presence.
    const bobOnline = waitForMessage(
      roomA,
      'friend.presence',
      (payload: unknown) => payload,
      10_000,
    );
    const transfer = waitForMessage(
      roomB,
      'session.transfer',
      (payload) => sessionTransferSchema.parse(payload),
      20_000,
    );
    roomB.send('move.to', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetTileX: 1,
      targetTileY: 16,
    });
    expect((await transfer).mapId).toBe(STARTER_TOWN_MAP_ID);
    await roomB.leave();

    const bobTicket = await issueTicket(db, bob);
    const town = await createMapRoom(STARTER_TOWN_MAP_ID, bobTicket);
    await waitUntil(() => town.state.players.has(bob.character.id), 10_000, 'bob joined the town');
    await bobOnline;

    // Friendship overrides the nearby-only invite rule.
    const invite = waitForMessage<PartyInviteView>(town, 'party.invite', (payload) =>
      partyInviteViewSchema.parse(payload),
    );
    roomA.send('party.invite', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetPlayerId: bob.character.id,
    });
    const received = await invite;
    const joined = waitForParty(town, (snapshot) => snapshot.party?.members.length === 2);
    town.send('party.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      inviteId: received.inviteId,
    });
    const party = await joined;
    expect(party.party?.leaderId).toBe(alice.character.id);
    expect(party.party?.members.map((member) => member.playerId)).toEqual(
      expect.arrayContaining([alice.character.id, bob.character.id]),
    );

    // A stranger beyond the range cannot be invited even though the room is
    // the same; only friends bypass the distance rule.
    const rejected = waitForMessage<CommandRejected>(roomA, 'command.rejected', (payload) =>
      commandRejectedSchema.parse(payload),
    );
    roomA.send('party.invite', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetPlayerId: carol.character.id,
    });
    expect((await rejected).code).toBe('PARTY_TARGET_UNAVAILABLE');
    expect(roomC.state.players.has(carol.character.id)).toBe(true);
  });

  it('remembers former teammates and lets them re-invite from another map', async () => {
    const alice = await actorAt(SAFE_TILE);
    const bob = await actorAt({ x: 3, y: 16 });
    const roomA = await createWorld(alice.ticket);
    const roomB = await joinWorld(roomA.roomId, bob.ticket);
    await waitUntil(
      () => roomA.state.players.has(bob.character.id),
      10_000,
      'both players visible',
    );

    await formParty(roomA, roomB, alice, bob);

    const leftA = waitForParty(roomA, (snapshot) => snapshot.party?.members.length === 1);
    const leftB = waitForParty(roomB, (snapshot) => snapshot.party === null);
    roomB.send('party.leave', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
    });
    await Promise.all([leftA, leftB]);

    // A shared party is what makes the other player reachable later: the
    // private snapshot lists Bob as a former teammate without a global search.
    const recent = waitForFriendSnapshot(roomA, (snapshot) =>
      snapshot.recent.some((entry) => entry.playerId === bob.character.id),
    );
    roomA.send('friend.list', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
    });
    const snapshot = await recent;
    expect(snapshot.recent[0]).toMatchObject({
      playerId: bob.character.id,
      displayName: bob.character.name,
      online: true,
    });

    // Bob crosses to town; Alice, still in the wilds, invites him across maps.
    const transfer = waitForMessage(
      roomB,
      'session.transfer',
      (payload) => sessionTransferSchema.parse(payload),
      20_000,
    );
    roomB.send('move.to', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetTileX: 1,
      targetTileY: 16,
    });
    expect((await transfer).mapId).toBe(STARTER_TOWN_MAP_ID);
    await roomB.leave();
    const bobTicket = await issueTicket(db, bob);
    const town = await createMapRoom(STARTER_TOWN_MAP_ID, bobTicket);
    await waitUntil(() => town.state.players.has(bob.character.id), 10_000, 'bob joined the town');

    // They are not friends, so only the shared party history authorizes this.
    const invite = waitForMessage<PartyInviteView>(town, 'party.invite', (payload) =>
      partyInviteViewSchema.parse(payload),
    );
    roomA.send('party.invite', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetPlayerId: bob.character.id,
    });
    const received = await invite;
    const joined = waitForParty(town, (snapshot) => snapshot.party?.members.length === 2);
    town.send('party.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      inviteId: received.inviteId,
    });
    const party = await joined;
    expect(party.party?.members.map((member) => member.playerId)).toEqual(
      expect.arrayContaining([alice.character.id, bob.character.id]),
    );
  });

  it('whispers only between friends and across maps', async () => {
    const alice = await actorAt(SAFE_TILE);
    const bob = await actorAt({ x: 3, y: 16 });
    const carol = await actorAt({ x: 20, y: 16 });
    const roomA = await createWorld(alice.ticket);
    const roomB = await joinWorld(roomA.roomId, bob.ticket);
    const roomC = await joinWorld(roomA.roomId, carol.ticket);
    await waitUntil(
      () =>
        roomA.state.players.has(bob.character.id) && roomC.state.players.has(carol.character.id),
      10_000,
      'whisper actors visible',
    );

    // Alice and Bob become friends; Carol stays a stranger.
    const requestRefresh = waitForMessage<FriendRefresh>(roomB, 'friend.refresh', (payload) =>
      friendRefreshSchema.parse(payload),
    );
    roomA.send('friend.request', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetPlayerId: bob.character.id,
    });
    await requestRefresh;
    const incoming = waitForFriendSnapshot(roomB, (snapshot) => snapshot.incoming.length === 1);
    roomB.send('friend.list', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
    });
    const requestId = (await incoming).incoming[0]?.requestId;
    expect(requestId).toBeDefined();
    const bobFriends = waitForFriendSnapshot(roomB, (snapshot) => snapshot.friends.length === 1);
    roomB.send('friend.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      requestId: requestId as string,
    });
    await bobFriends;

    // Bob crosses to town so the whisper has to be routed to another room.
    const transfer = waitForMessage(
      roomB,
      'session.transfer',
      (payload) => sessionTransferSchema.parse(payload),
      20_000,
    );
    roomB.send('move.to', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetTileX: 1,
      targetTileY: 16,
    });
    expect((await transfer).mapId).toBe(STARTER_TOWN_MAP_ID);
    await roomB.leave();
    const town = await createMapRoom(STARTER_TOWN_MAP_ID, await issueTicket(db, bob));
    await waitUntil(() => town.state.players.has(bob.character.id), 10_000, 'bob reached town');

    // The sender gets a local echo and the friend gets the same line across maps.
    const echo = waitForMessage<ChatMessage>(roomA, 'chat.message', (payload) =>
      chatMessageSchema.parse(payload),
    );
    const received = waitForMessage<ChatMessage>(town, 'chat.message', (payload) =>
      chatMessageSchema.parse(payload),
    );
    roomA.send('chat.send', {
      protocolVersion: PROTOCOL_VERSION,
      clientMessageId: randomUUID(),
      channel: 'whisper',
      targetPlayerId: bob.character.id,
      message: 'meet at the gate',
    });
    const [sent, delivered] = await Promise.all([echo, received]);
    expect(sent.channel).toBe('whisper');
    expect(sent.playerId).toBe(alice.character.id);
    expect(sent.targetPlayerId).toBe(bob.character.id);
    expect(delivered.playerId).toBe(alice.character.id);
    expect(delivered.targetDisplayName).toBe(bob.character.name);
    expect(delivered.message).toBe('meet at the gate');

    // The reply crosses back; a stranger and a self-target are rejected with
    // the same code so the client cannot probe who is online.
    const reply = waitForMessage<ChatMessage>(roomA, 'chat.message', (payload) =>
      chatMessageSchema.parse(payload),
    );
    town.send('chat.send', {
      protocolVersion: PROTOCOL_VERSION,
      clientMessageId: randomUUID(),
      channel: 'whisper',
      targetPlayerId: alice.character.id,
      message: 'on my way',
    });
    const answered = await reply;
    expect(answered.playerId).toBe(bob.character.id);
    expect(answered.targetDisplayName).toBe(alice.character.name);

    const strangerRejected = waitForMessage<CommandRejected>(roomC, 'command.rejected', (payload) =>
      commandRejectedSchema.parse(payload),
    );
    roomC.send('chat.send', {
      protocolVersion: PROTOCOL_VERSION,
      clientMessageId: randomUUID(),
      channel: 'whisper',
      targetPlayerId: alice.character.id,
      message: 'hello stranger',
    });
    expect((await strangerRejected).code).toBe('CHAT_TARGET_UNAVAILABLE');

    const selfRejected = waitForMessage<CommandRejected>(roomA, 'command.rejected', (payload) =>
      commandRejectedSchema.parse(payload),
    );
    roomA.send('chat.send', {
      protocolVersion: PROTOCOL_VERSION,
      clientMessageId: randomUUID(),
      channel: 'whisper',
      targetPlayerId: alice.character.id,
      message: 'talking to myself',
    });
    expect((await selfRejected).code).toBe('CHAT_TARGET_UNAVAILABLE');

    // An offline friend is unavailable too. The presence event is emitted by
    // the final leave after the directory drops the player, so it is a safe
    // point to send the next whisper.
    const offlinePresence = waitForMessage<FriendPresence>(
      roomA,
      'friend.presence',
      (payload) => friendPresenceSchema.parse(payload),
      10_000,
    );
    await town.leave();
    const away = await offlinePresence;
    expect(away.playerId).toBe(bob.character.id);
    expect(away.online).toBe(false);

    const offlineRejected = waitForMessage<CommandRejected>(roomA, 'command.rejected', (payload) =>
      commandRejectedSchema.parse(payload),
    );
    roomA.send('chat.send', {
      protocolVersion: PROTOCOL_VERSION,
      clientMessageId: randomUUID(),
      channel: 'whisper',
      targetPlayerId: bob.character.id,
      message: 'still there?',
    });
    expect((await offlineRejected).code).toBe('CHAT_TARGET_UNAVAILABLE');
  });

  it('shares kill experience with nearby members only', async () => {
    const killer = await actorAt({ x: 6, y: 15 });
    const nearby = await actorAt({ x: 7, y: 16 });
    // 14 tiles from the killer (inside the 15-tile invite range) but 13 tiles
    // from the monster (outside the 12-tile assist range).
    const faraway = await actorAt({ x: 20, y: 15 });
    const roomKiller = await createWorld(killer.ticket);
    await waitUntil(
      () => roomKiller.state.players.has(killer.character.id),
      10_000,
      'killer joined',
    );
    const roomNearby = await joinWorld(roomKiller.roomId, nearby.ticket);
    await waitUntil(
      () => roomNearby.state.players.has(nearby.character.id),
      10_000,
      'nearby member joined',
    );
    const roomFaraway = await joinWorld(roomKiller.roomId, faraway.ticket);
    await waitUntil(
      () => roomFaraway.state.players.has(faraway.character.id),
      10_000,
      'far member joined',
    );

    await formParty(roomKiller, roomNearby, killer, nearby);
    // Add the far member through the same invite flow.
    const farInvite = waitForMessage<PartyInviteView>(roomFaraway, 'party.invite', (payload) =>
      partyInviteViewSchema.parse(payload),
    );
    roomKiller.send('party.invite', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetPlayerId: faraway.character.id,
    });
    const farInviteView = await farInvite;
    const farJoined = waitForParty(roomFaraway, (snapshot) => snapshot.party?.members.length === 3);
    roomFaraway.send('party.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      inviteId: farInviteView.inviteId,
    });
    await farJoined;

    // Both members hold the slime daily/kill quest row; only the one inside
    // the assist radius may see it advance (ADR-060).
    await db.insert(characterQuests).values([
      {
        characterId: nearby.character.id,
        questId: 'quest_slime_cleanup',
        periodKey: '',
        status: 'active',
        progress: 0,
      },
      {
        characterId: faraway.character.id,
        questId: 'quest_slime_cleanup',
        periodKey: '',
        status: 'active',
        progress: 0,
      },
    ]);
    const memberQuestUpdates: QuestUpdate[] = [];
    roomNearby.onMessage('quest.update', (payload: unknown) => {
      memberQuestUpdates.push(questUpdateSchema.parse(payload));
    });

    await killSlime(roomKiller);
    await waitForDatabase(
      async () => (await characterExp(nearby.character.id)) === 6,
      10_000,
      'nearby member assist experience',
    );

    // The killer keeps the full 12 experience; the nearby member gets half.
    await waitForDatabase(
      async () => (await characterExp(killer.character.id)) === 12,
      10_000,
      'killer reward',
    );
    expect(await characterExp(nearby.character.id)).toBe(6);
    // The faraway member was queued before the nearby one, so the nearby
    // commit proves the far member's share was skipped, not merely pending.
    expect(await characterExp(faraway.character.id)).toBe(0);

    // The nearby member's own kill quest advances in the assist transaction
    // and reaches the client as a quest update.
    await waitUntil(
      () =>
        memberQuestUpdates.some(
          (update) => update.quest.questId === 'quest_slime_cleanup' && update.quest.progress === 1,
        ),
      5_000,
      'assist quest progress delivered',
    );
    const [nearbyQuest] = await db
      .select()
      .from(characterQuests)
      .where(
        and(
          eq(characterQuests.characterId, nearby.character.id),
          eq(characterQuests.questId, 'quest_slime_cleanup'),
        ),
      );
    expect(nearbyQuest?.progress).toBe(1);
    const [farawayQuest] = await db
      .select()
      .from(characterQuests)
      .where(
        and(
          eq(characterQuests.characterId, faraway.character.id),
          eq(characterQuests.questId, 'quest_slime_cleanup'),
        ),
      );
    expect(farawayQuest?.progress).toBe(0);

    // Assists never receive gold or drops.
    expect(
      await db
        .select()
        .from(assetCommands)
        .where(
          and(
            eq(assetCommands.characterId, faraway.character.id),
            eq(assetCommands.kind, 'party_kill_reward'),
          ),
        ),
    ).toHaveLength(0);
    const farawayDrops = await db
      .select()
      .from(worldDrops)
      .where(eq(worldDrops.ownerCharacterId, faraway.character.id));
    expect(farawayDrops).toHaveLength(0);
    const killerDrops = await db
      .select()
      .from(worldDrops)
      .where(
        and(
          eq(worldDrops.mapId, STARTER_WILDS_MAP_ID),
          eq(worldDrops.ownerCharacterId, killer.character.id),
        ),
      );
    expect(killerDrops.length).toBeGreaterThan(0);

    // Party members share the owner window: the nearby member can loot a drop
    // that belongs to the killer, through the real room and pickup transaction.
    // The shared test database can still hold unclaimed drops from other test
    // files, and a new room restores them onto its map. Select this kill's drop
    // by its owner instead of taking whatever appears first (TD-QA-10 family).
    await waitUntil(
      () =>
        [...roomNearby.state.loot.values()].some((entry) => entry.ownerId === killer.character.id),
      5_000,
      'killer drop visible to the party',
    );
    const lootEntry = [...roomNearby.state.loot.values()].find(
      (entry) => entry.ownerId === killer.character.id,
    );
    if (lootEntry === undefined) {
      throw new Error('no ground drop to loot');
    }
    const dropId = lootEntry.dropId;
    // Walk onto the drop: the monster died while chasing, so the owner window
    // is shared but the pickup range still applies.
    roomNearby.send('move.to', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetTileX: Math.floor(lootEntry.x / TILE_UNITS),
      targetTileY: Math.floor(lootEntry.y / TILE_UNITS),
    });
    await waitUntil(
      () => {
        const player = roomNearby.state.players.get(nearby.character.id);
        return (
          player !== undefined &&
          Math.abs(player.x - lootEntry.x) <= TILE_UNITS &&
          Math.abs(player.y - lootEntry.y) <= TILE_UNITS
        );
      },
      5_000,
      'member within pickup range',
    );

    const claimed = waitForMessage(roomNearby, 'loot.claimed', (payload) =>
      lootClaimedSchema.parse(payload),
    );
    const rejected = waitForMessage(roomNearby, 'command.rejected', (payload) =>
      commandRejectedSchema.parse(payload),
    );
    roomNearby.send('loot.pickup', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      dropId,
    });
    const outcome = await Promise.race([
      claimed.then((claim) => ({ kind: 'claimed' as const, claim })),
      rejected.then((rejection) => ({ kind: 'rejected' as const, rejection })),
    ]);
    if (outcome.kind === 'rejected') {
      throw new Error(`party loot rejected: ${outcome.rejection.code}`);
    }
    const claim = outcome.claim;
    expect(claim.claimerId).toBe(nearby.character.id);
    const memberItems = await db
      .select()
      .from(itemInstances)
      .where(eq(itemInstances.characterId, nearby.character.id));
    expect(
      memberItems.some((item) => item.container === 'inventory' && item.templateId === 'slime_gel'),
    ).toBe(true);
  });

  it('keeps the party when a member transfers to another map', async () => {
    const alice = await createActor(db, 'Party', {
      mapId: STARTER_TOWN_MAP_ID,
      position: tileUnits({ x: 17, y: 10 }),
      level: 3,
    });
    const bob = await createActor(db, 'Party', {
      mapId: STARTER_TOWN_MAP_ID,
      position: tileUnits({ x: 18, y: 10 }),
      level: 3,
    });
    const town = await createMapRoom(STARTER_TOWN_MAP_ID, alice.ticket);
    await waitUntil(
      () => town.state.players.has(alice.character.id),
      10_000,
      'alice joined the town',
    );
    const bobRoom = await joinWorld(town.roomId, bob.ticket);
    await waitUntil(
      () => bobRoom.state.players.has(bob.character.id),
      10_000,
      'bob joined the town',
    );
    await formParty(town, bobRoom, alice, bob);

    // Walk onto the town portal; the room leaves the session and asks the
    // client to rejoin on the destination map.
    const transfer = waitForMessage(
      town,
      'session.transfer',
      (payload) => sessionTransferSchema.parse(payload),
      20_000,
    );
    town.send('move.to', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetTileX: 38,
      targetTileY: 15,
    });
    const transferred = await transfer;
    expect(transferred.mapId).toBe(STARTER_WILDS_MAP_ID);
    // The browser leaves the old room on this message; the raw client must do
    // the same or the room never releases the session for the destination.
    await town.leave();

    // The party survives the gap: Bob still sees both members, with Alice
    // marked disconnected while she is between rooms.
    const offline = await waitForParty(
      bobRoom,
      (snapshot) =>
        snapshot.party?.members.some(
          (member) => member.playerId === alice.character.id && !member.connected,
        ) === true,
      10_000,
    );
    expect(offline.party?.members).toHaveLength(2);

    const aliceTicket = await issueTicket(db, alice);
    const wilds = await createMapRoom(STARTER_WILDS_MAP_ID, aliceTicket);
    await waitUntil(
      () => wilds.state.players.has(alice.character.id),
      10_000,
      'alice joined the wilds',
    );
    const restored = await waitForParty(
      wilds,
      (snapshot) => snapshot.party?.members.length === 2,
      10_000,
    );
    expect(restored.party?.leaderId).toBe(alice.character.id);

    const online = await waitForParty(
      bobRoom,
      (snapshot) =>
        snapshot.party?.members.some(
          (member) => member.playerId === alice.character.id && member.connected,
        ) === true,
      10_000,
    );
    expect(online.party?.members).toHaveLength(2);

    // Party chat follows membership across maps: Alice speaks from the wilds
    // room and Bob, still in the town room, receives it.
    const crossMapChat = waitForMessage<ChatMessage>(bobRoom, 'chat.message', (payload) =>
      chatMessageSchema.parse(payload),
    );
    wilds.send('chat.send', {
      protocolVersion: PROTOCOL_VERSION,
      clientMessageId: randomUUID(),
      channel: 'party',
      message: 'meet at the ruins gate',
    });
    expect(await crossMapChat).toMatchObject({
      channel: 'party',
      playerId: alice.character.id,
      message: 'meet at the ruins gate',
    });
  });

  it('rejects an invite from outside the visible range', async () => {
    const actorA = await actorAt(SAFE_TILE);
    const actorB = await actorAt({ x: 38, y: 30 });
    const roomA = await createWorld(actorA.ticket);
    await waitUntil(
      () => roomA.state.players.has(actorA.character.id),
      10_000,
      'first player joined',
    );
    const roomB = await joinWorld(roomA.roomId, actorB.ticket);
    await waitUntil(
      () => roomB.state.players.has(actorB.character.id),
      10_000,
      'second player joined',
    );

    const rejection = waitForMessage<CommandRejected>(roomA, 'command.rejected', (payload) =>
      commandRejectedSchema.parse(payload),
    );
    roomA.send('party.invite', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      targetPlayerId: actorB.character.id,
    });
    expect((await rejection).code).toBe('PARTY_TARGET_UNAVAILABLE');
  });
});
