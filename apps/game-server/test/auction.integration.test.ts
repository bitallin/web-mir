import { randomUUID } from 'node:crypto';
import { createServer as createNetServer } from 'node:net';

import { Client, type Room as SdkRoom } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  STARTER_TOWN_MAP_ID,
  assetResultSchema,
  auctionSnapshotSchema,
  commandRejectedSchema,
  inventorySnapshotSchema,
  systemNoticeSchema,
  worldRoomNameFor,
  type AssetResult,
  type AuctionSnapshot,
  type CommandRejected,
  type InventorySnapshot,
  type SystemNotice,
} from '@web-legend/contracts';
import { WorldState, type WorldStateInstance } from '@web-legend/contracts/world-state';
import { createLogger } from '@web-legend/observability';
import {
  createDatabase,
  itemInstances,
  type Database,
  type DatabaseHandle,
} from '@web-legend/persistence';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { GameServerEnv } from '../src/env';
import { createGameServer, type GameServerRuntime } from '../src/server';
import { createActor, tileUnits, type TestActor } from './worldTestHelpers';

const databaseUrl = process.env.DATABASE_URL;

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
      probe.close((error) => (error === undefined ? resolve(port) : reject(error)));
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
  predicate: (value: T) => boolean = () => true,
  timeoutMs = 5_000,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let unsubscribe: () => void = () => undefined;
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error(`Timed out waiting for "${type}"`));
    }, timeoutMs);
    unsubscribe = room.onMessage(type, (payload: unknown) => {
      let parsed: T;
      try {
        parsed = parse(payload);
      } catch (error) {
        clearTimeout(timer);
        unsubscribe();
        reject(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      if (!predicate(parsed)) {
        return;
      }
      clearTimeout(timer);
      unsubscribe();
      resolve(parsed);
    });
  });
}

function waitForAuction(
  room: SdkRoom,
  predicate: (snapshot: AuctionSnapshot) => boolean,
  timeoutMs = 5_000,
): Promise<AuctionSnapshot> {
  return waitForMessage(
    room,
    'auction.snapshot',
    (payload) => auctionSnapshotSchema.parse(payload),
    predicate,
    timeoutMs,
  );
}

function waitForInventory(
  room: SdkRoom,
  predicate: (snapshot: InventorySnapshot) => boolean,
  timeoutMs = 5_000,
): Promise<InventorySnapshot> {
  return waitForMessage(
    room,
    'inventory.snapshot',
    (payload) => inventorySnapshotSchema.parse(payload),
    predicate,
    timeoutMs,
  );
}

function waitForAsset(
  room: SdkRoom,
  predicate: (result: AssetResult) => boolean,
  timeoutMs = 5_000,
): Promise<AssetResult> {
  return waitForMessage(
    room,
    'asset.result',
    (payload) => assetResultSchema.parse(payload),
    predicate,
    timeoutMs,
  );
}

function waitForRejection(
  room: SdkRoom,
  code: string,
  timeoutMs = 5_000,
): Promise<CommandRejected> {
  return waitForMessage(
    room,
    'command.rejected',
    (payload) => commandRejectedSchema.parse(payload),
    (rejected) => rejected.code === code,
    timeoutMs,
  );
}

function waitForNotice(room: SdkRoom, text: string, timeoutMs = 5_000): Promise<SystemNotice> {
  return waitForMessage(
    room,
    'system.notice',
    (payload) => systemNoticeSchema.parse(payload),
    (notice) => notice.message.includes(text),
    timeoutMs,
  );
}

type WorldRoom = SdkRoom<unknown, WorldStateInstance>;

function joinOptions(ticket: string): Record<string, unknown> {
  return { protocolVersion: PROTOCOL_VERSION, ticket };
}

describe.runIf(databaseUrl !== undefined)('world_map auction house', () => {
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

  async function createTown(ticket: string): Promise<WorldRoom> {
    const room = (await client().create(
      worldRoomNameFor(STARTER_TOWN_MAP_ID),
      joinOptions(ticket),
      WorldState,
    )) as WorldRoom;
    cleanups.push(async () => {
      await room.leave();
    });
    return room;
  }

  async function joinTown(roomId: string, ticket: string): Promise<WorldRoom> {
    const room = (await client().joinById(roomId, joinOptions(ticket), WorldState)) as WorldRoom;
    cleanups.push(async () => {
      await room.leave();
    });
    return room;
  }

  async function actorInTown(
    position: { x: number; y: number },
    options: { gold?: number; classId?: 'warrior' | 'mage' | 'taoist' } = {},
  ): Promise<TestActor> {
    return createActor(db, 'Auct', {
      mapId: STARTER_TOWN_MAP_ID,
      position: tileUnits(position),
      ...options,
    });
  }

  async function giveItem(
    actor: TestActor,
    templateId: string,
    quantity: number,
    slotIndex: number,
  ): Promise<string> {
    const [row] = await db
      .insert(itemInstances)
      .values({
        templateId,
        characterId: actor.character.id,
        container: 'inventory',
        slotIndex,
        quantity,
      })
      .returning({ id: itemInstances.id });
    if (row === undefined) {
      throw new Error('item insert returned no row');
    }
    return row.id;
  }

  function browse(room: WorldRoom): void {
    room.send('auction.browse', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      npcId: 'town_auctioneer',
    });
  }

  function sell(room: WorldRoom, itemId: string, price: number): void {
    room.send('auction.sell', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      npcId: 'town_auctioneer',
      itemId,
      price,
    });
  }

  function bid(room: WorldRoom, listingId: string, amount: number): void {
    room.send('auction.bid', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      npcId: 'town_auctioneer',
      listingId,
      amount,
    });
  }

  function buy(room: WorldRoom, listingId: string): void {
    room.send('auction.buy', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      npcId: 'town_auctioneer',
      listingId,
    });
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
      GAME_SERVER_ID: 'game-server-auction-test',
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

  it('lists an item, lets another player buy it and pays the seller net of tax', async () => {
    const seller = await actorInTown({ x: 17, y: 10 }, { gold: 100 });
    const potionId = await giveItem(seller, 'small_hp_potion', 3, 0);
    const buyer = await actorInTown({ x: 18, y: 9 }, { gold: 100, classId: 'mage' });
    const sellerRoom = await createTown(seller.ticket);
    await waitUntil(
      () => sellerRoom.state.players.has(seller.character.id),
      10_000,
      'seller joined',
    );
    const buyerRoom = await joinTown(sellerRoom.roomId, buyer.ticket);
    await waitUntil(() => buyerRoom.state.players.has(buyer.character.id), 10_000, 'buyer joined');

    const empty = await new Promise<AuctionSnapshot>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('browse timed out')), 5_000);
      sellerRoom.onMessage('auction.snapshot', (payload: unknown) => {
        clearTimeout(timer);
        resolve(auctionSnapshotSchema.parse(payload));
      });
      browse(sellerRoom);
    });
    expect(empty.enabled).toBe(true);
    expect(empty.listings.some((entry) => entry.sellerId === seller.character.id)).toBe(false);

    const listed = waitForAuction(
      sellerRoom,
      (snapshot) =>
        snapshot.listings.some((entry) => entry.sellerId === seller.character.id) &&
        snapshot.mine.length === 1,
    );
    const sellerBag = waitForAsset(
      sellerRoom,
      (result) =>
        result.kind === 'auction_list' &&
        !result.snapshot.items.some((item) => item.templateId === 'small_hp_potion'),
    );
    sell(sellerRoom, potionId, 20);
    const [listedSnapshot, sellerAfterListing] = await Promise.all([listed, sellerBag]);
    const listing = listedSnapshot.listings.find((entry) => entry.sellerId === seller.character.id);
    if (listing === undefined) {
      throw new Error('listing missing from snapshot');
    }
    expect(listing.price).toBe(20);
    expect(listing.sellerId).toBe(seller.character.id);
    expect(sellerAfterListing.snapshot.gold).toBe(99);

    const buyerBrowse = waitForAuction(buyerRoom, (snapshot) =>
      snapshot.listings.some((entry) => entry.listingId === listing.listingId),
    );
    browse(buyerRoom);
    await buyerBrowse;

    const buyerBag = waitForAsset(
      buyerRoom,
      (result) =>
        result.kind === 'auction_buy' &&
        result.snapshot.gold === 80 &&
        result.snapshot.items.some((item) => item.quantity === 3),
    );
    const sellerNotice = waitForNotice(sellerRoom, '已售出');
    const sellerAfterSalePromise = waitForInventory(
      sellerRoom,
      (snapshot) => snapshot.gold === 118,
    );
    buy(buyerRoom, listing.listingId);
    const [bag, notice, sellerAfterSale] = await Promise.all([
      buyerBag,
      sellerNotice,
      sellerAfterSalePromise,
    ]);
    expect(bag.snapshot.items.find((item) => item.templateId === 'small_hp_potion')?.quantity).toBe(
      3,
    );
    expect(notice.message).toContain('19');
    expect(sellerAfterSale.gold).toBe(118);

    const sold = await waitForAuction(
      sellerRoom,
      (snapshot) =>
        snapshot.mine.find((entry) => entry.listingId === listing.listingId)?.status === 'sold',
    );
    const soldEntry = sold.mine.find((entry) => entry.listingId === listing.listingId);
    expect(soldEntry?.proceeds).toBe(19);
    expect(soldEntry?.tax).toBe(1);
  });

  it('lets two players outbid each other and refunds the displaced gold', async () => {
    const seller = await actorInTown({ x: 17, y: 10 }, { gold: 100 });
    const potionId = await giveItem(seller, 'small_hp_potion', 3, 0);
    const first = await actorInTown({ x: 18, y: 9 }, { gold: 100, classId: 'mage' });
    const second = await actorInTown({ x: 16, y: 9 }, { gold: 100, classId: 'taoist' });
    const sellerRoom = await createTown(seller.ticket);
    await waitUntil(
      () => sellerRoom.state.players.has(seller.character.id),
      10_000,
      'seller joined',
    );
    const firstRoom = await joinTown(sellerRoom.roomId, first.ticket);
    const secondRoom = await joinTown(sellerRoom.roomId, second.ticket);
    await waitUntil(() => firstRoom.state.players.has(first.character.id), 10_000, 'first joined');
    await waitUntil(
      () => secondRoom.state.players.has(second.character.id),
      10_000,
      'second joined',
    );

    const listed = waitForAuction(sellerRoom, (snapshot) => snapshot.mine.length === 1);
    sell(sellerRoom, potionId, 30);
    const sellerSnapshot = await listed;
    const listing = sellerSnapshot.mine[0];
    if (listing === undefined) {
      throw new Error('listing missing from snapshot');
    }

    const firstBid = waitForAuction(firstRoom, (snapshot) =>
      snapshot.listings.some(
        (entry) => entry.listingId === listing.listingId && entry.bidAmount === 10,
      ),
    );
    bid(firstRoom, listing.listingId, 10);
    await firstBid;

    // The displaced bidder is told through the private channel, and the new
    // leader sees the raised bid in the shared snapshot.
    const outbidNotice = waitForNotice(firstRoom, '金币已退回');
    const secondBid = waitForAuction(secondRoom, (snapshot) =>
      snapshot.listings.some(
        (entry) => entry.listingId === listing.listingId && entry.bidAmount === 12,
      ),
    );
    bid(secondRoom, listing.listingId, 12);
    await Promise.all([outbidNotice, secondBid]);

    const firstAfter = await new Promise<AuctionSnapshot>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('browse timed out')), 5_000);
      firstRoom.onMessage('auction.snapshot', (payload: unknown) => {
        clearTimeout(timer);
        resolve(auctionSnapshotSchema.parse(payload));
      });
      browse(firstRoom);
    });
    expect(firstAfter.biddings ?? []).toHaveLength(0);
  });

  it('rejects auction commands away from the auctioneer', async () => {
    const far = await actorInTown({ x: 2, y: 16 }, { gold: 100 });
    await giveItem(far, 'small_hp_potion', 1, 0);
    const room = await createTown(far.ticket);
    await waitUntil(() => room.state.players.has(far.character.id), 10_000, 'far actor joined');
    const rejected = waitForRejection(room, 'AUCTION_UNAVAILABLE');
    browse(room);
    await rejected;
  });

  it('refuses to let the seller buy their own listing', async () => {
    const seller = await actorInTown({ x: 17, y: 10 }, { gold: 100 });
    const potionId = await giveItem(seller, 'small_hp_potion', 1, 0);
    const room = await createTown(seller.ticket);
    await waitUntil(() => room.state.players.has(seller.character.id), 10_000, 'seller joined');

    const listed = waitForAuction(room, (snapshot) =>
      snapshot.listings.some((entry) => entry.sellerId === seller.character.id),
    );
    sell(room, potionId, 20);
    const snapshot = await listed;
    const listingId = snapshot.listings.find(
      (entry) => entry.sellerId === seller.character.id,
    )?.listingId;
    if (listingId === undefined) {
      throw new Error('listing missing');
    }
    const rejected = waitForRejection(room, 'AUCTION_SELF_PURCHASE');
    buy(room, listingId);
    await rejected;

    const stillListed = waitForAuction(room, (next) =>
      next.listings.some((entry) => entry.listingId === listingId),
    );
    browse(room);
    await stillListed;
  });

  it('cancels a listing and returns the stack to the bag', async () => {
    const seller = await actorInTown({ x: 17, y: 10 }, { gold: 100 });
    const potionId = await giveItem(seller, 'small_hp_potion', 2, 0);
    const room = await createTown(seller.ticket);
    await waitUntil(() => room.state.players.has(seller.character.id), 10_000, 'seller joined');

    const listed = waitForAuction(room, (snapshot) =>
      snapshot.listings.some((entry) => entry.sellerId === seller.character.id),
    );
    sell(room, potionId, 20);
    const snapshot = await listed;
    const listingId = snapshot.listings.find(
      (entry) => entry.sellerId === seller.character.id,
    )?.listingId;
    if (listingId === undefined) {
      throw new Error('listing missing');
    }
    const cancelled = waitForAuction(
      room,
      (mineSnapshot) =>
        mineSnapshot.mine.find((entry) => entry.listingId === listingId)?.status === 'cancelled',
    );
    const bag = waitForAsset(
      room,
      (result) =>
        result.kind === 'auction_cancel' &&
        result.snapshot.items.find((item) => item.templateId === 'small_hp_potion')?.quantity === 2,
    );
    room.send('auction.cancel', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: nextSequence(),
      npcId: 'town_auctioneer',
      listingId,
    });
    await Promise.all([cancelled, bag]);
  });
});
