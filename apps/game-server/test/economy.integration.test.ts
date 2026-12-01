import { randomUUID } from 'node:crypto';
import { createServer as createNetServer } from 'node:net';

import { Client, type Room as SdkRoom } from '@colyseus/sdk';
import {
  MONSTER_STATE_CODES,
  PROTOCOL_VERSION,
  STARTER_TOWN_MAP_ID,
  STARTER_WILDS_MAP_ID,
  assetResultSchema,
  characterProgressSchema,
  combatProfileSchema,
  commandRejectedSchema,
  enhancementResultSchema,
  inventorySnapshotSchema,
  lootClaimedSchema,
  questNavigationSchema,
  questSnapshotSchema,
  questUpdateSchema,
  shopCatalogSchema,
  worldRoomNameFor,
  type AssetResult,
  type CharacterProgress,
  type CommandRejected,
  type CombatProfile,
  type ContentBundle,
  type EnhancementResult,
  type InventorySnapshot,
  type LootClaimed,
  type QuestNavigation,
  type QuestSnapshot,
  type QuestUpdate,
  type ShopCatalog,
} from '@web-legend/contracts';
import { BASE_CONTENT_BUNDLE, contentChecksum } from '@web-legend/content-schema';
import { WorldState, type WorldStateInstance } from '@web-legend/contracts/world-state';
import { createLogger } from '@web-legend/observability';
import {
  characterSessions,
  characters,
  createDatabase,
  currencyLedger,
  insertCharacterQuest,
  itemInstances,
  listCharacterQuests,
  wallets,
  type Database,
  type DatabaseHandle,
} from '@web-legend/persistence';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { GameServerEnv } from '../src/env';
import { createGameServer, type GameServerRuntime } from '../src/server';
import type { ContentProvider } from '../src/world/contentStore';
import {
  createActor,
  issueTicket,
  tileUnits,
  type CreateActorOptions,
  type TestActor,
} from './worldTestHelpers';

const databaseUrl = process.env.DATABASE_URL;
const SLIME = 'wilds_slime_2';

function requireDatabaseUrl(): string {
  if (databaseUrl === undefined || databaseUrl.length === 0) {
    throw new Error('DATABASE_URL is required for game server economy tests');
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
  return new Promise<number>((resolve, reject) => {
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

type WorldRoom = SdkRoom<unknown, WorldStateInstance>;

function joinOptions(ticket: string): Record<string, unknown> {
  return { protocolVersion: PROTOCOL_VERSION, ticket };
}

describe.runIf(databaseUrl !== undefined)('world_map economy', () => {
  let database: DatabaseHandle;
  let runtime: GameServerRuntime;
  let db: Database;
  let baseUrl: string;
  const cleanups: (() => Promise<void>)[] = [];
  const clients: Client[] = [];

  function client(): Client {
    const instance = new Client(baseUrl);
    clients.push(instance);
    return instance;
  }

  async function createWorld(
    ticket: string,
    mapId: string = STARTER_WILDS_MAP_ID,
  ): Promise<WorldRoom> {
    const room = (await client().create(
      worldRoomNameFor(mapId),
      joinOptions(ticket),
      WorldState,
    )) as WorldRoom;
    cleanups.push(async () => {
      await room.leave().catch(() => undefined);
    });
    return room;
  }

  async function waitForLeaseRelease(characterId: string): Promise<void> {
    const startedAt = Date.now();
    while (Date.now() - startedAt < 5_000) {
      const [lease] = await db
        .select()
        .from(characterSessions)
        .where(eq(characterSessions.characterId, characterId))
        .limit(1);
      if (lease === undefined) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('character lease was not released');
  }

  function wildsActor(options: CreateActorOptions = {}): Promise<TestActor> {
    return createActor(db, 'Econ', {
      mapId: STARTER_WILDS_MAP_ID,
      position: tileUnits({ x: 7, y: 15 }),
      ...options,
    });
  }

  function townActor(options: CreateActorOptions = {}): Promise<TestActor> {
    // (9,8) is exactly SHOP_RANGE_TILES (3) from the merchant at (12,8); the
    // main buy/sell test therefore exercises the inclusive boundary.
    return createActor(db, 'Shop', {
      mapId: STARTER_TOWN_MAP_ID,
      position: tileUnits({ x: 9, y: 8 }),
      ...options,
    });
  }

  async function attackUntilDeath(room: WorldRoom, startSequence: number): Promise<number> {
    let sequence = startSequence;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      if (room.state.monsters.get(SLIME)?.state === MONSTER_STATE_CODES.dead) {
        return sequence;
      }
      const hpBefore = room.state.monsters.get(SLIME)?.hp ?? 0;
      room.send('combat.basicAttack', {
        protocolVersion: PROTOCOL_VERSION,
        commandId: randomUUID(),
        clientSequence: sequence,
        targetId: SLIME,
      });
      sequence += 1;
      await waitUntil(
        () => {
          const monster = room.state.monsters.get(SLIME);
          return (
            monster === undefined ||
            monster.state === MONSTER_STATE_CODES.dead ||
            monster.hp !== hpBefore
          );
        },
        2_000,
        `attack ${String(attempt)}`,
      );
      if (room.state.monsters.get(SLIME)?.state === MONSTER_STATE_CODES.dead) {
        return sequence;
      }
      await new Promise((resolve) => setTimeout(resolve, 950));
    }
    return sequence;
  }

  beforeAll(async () => {
    const port = await reservePort();
    database = createDatabase(requireDatabaseUrl(), { max: 8 });
    db = database.db;

    const env: GameServerEnv = {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      GAME_SERVER_HOST: '127.0.0.1',
      GAME_SERVER_PORT: port,
      DATABASE_URL: requireDatabaseUrl(),
      GAME_SERVER_ID: 'game-server-economy-test',
      GAME_SERVER_REALM: 'classic-01',
      INTERNAL_ADMIN_TOKEN: 'test-internal-admin-token-123',
    };

    // Priced class weapons let the tests exercise the offer filter and the
    // authoritative CLASS_RESTRICTED path without shipping them in content.
    const bundle = JSON.parse(JSON.stringify(BASE_CONTENT_BUNDLE)) as ContentBundle;
    const warriorSword = bundle.items['warrior_sword'];
    const mageStaff = bundle.items['mage_staff'];
    if (warriorSword === undefined || mageStaff === undefined) {
      throw new Error('baseline content is missing a class weapon');
    }
    warriorSword.buyPrice = 100;
    mageStaff.buyPrice = 100;
    const contentStore: ContentProvider = {
      snapshot: () => ({
        version: 'test-shop',
        checksum: contentChecksum(bundle),
        bundle,
      }),
      start: () => Promise.resolve(),
      stop: () => undefined,
    };

    runtime = createGameServer({
      env,
      logger: logger(),
      database: db,
      contentStore,
      world: {
        reconnectGraceSeconds: 1,
        checkpointIntervalMs: 250,
        combatRng: () => 0.5,
        economyRng: () => 0,
        monsterRespawnMs: 2_000,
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

  it('grants experience, gold and auto-picks owned loot into the bag', async () => {
    const actor = await wildsActor();
    const room = await createWorld(actor.ticket);
    const progressMessages: CharacterProgress[] = [];
    const inventoryMessages: InventorySnapshot[] = [];
    const assetResults: AssetResult[] = [];
    const claimedMessages: LootClaimed[] = [];
    room.onMessage('character.progress', (payload: unknown) => {
      progressMessages.push(characterProgressSchema.parse(payload));
    });
    room.onMessage('inventory.snapshot', (payload: unknown) => {
      inventoryMessages.push(inventorySnapshotSchema.parse(payload));
    });
    room.onMessage('asset.result', (payload: unknown) => {
      assetResults.push(assetResultSchema.parse(payload));
    });
    room.onMessage('loot.claimed', (payload: unknown) => {
      claimedMessages.push(lootClaimedSchema.parse(payload));
    });

    await waitUntil(() => room.state.monsters.get(SLIME) !== undefined, 5_000, 'slime visible');
    await waitUntil(() => inventoryMessages.length > 0, 5_000, 'inventory snapshot');

    await attackUntilDeath(room, 0);
    await waitUntil(
      () => room.state.monsters.get(SLIME)?.state === MONSTER_STATE_CODES.dead,
      5_000,
      'monster dead',
    );
    await waitUntil(() => progressMessages.length > 0, 5_000, 'kill reward progress');
    const progress = progressMessages.at(-1);
    expect(progress?.exp).toBe(12);
    expect(progress?.gold).toBe(2);

    // Owned drops fly into the owner's bag without a pickup command (ADR-041).
    await waitUntil(
      () =>
        inventoryMessages.some(
          (snapshot) =>
            snapshot.items.some((item) => item.templateId === 'slime_gel') &&
            snapshot.items.some((item) => item.templateId === 'small_hp_potion'),
        ),
      5_000,
      'auto pickup into the bag',
    );
    await waitUntil(
      () => claimedMessages.some((message) => message.templateId === 'slime_gel'),
      5_000,
      'auto pickup claimed broadcast',
    );
    await waitUntil(
      () => [...room.state.loot.values()].every((drop) => drop.ownerId !== actor.character.id),
      5_000,
      'owned drops removed from the ground',
    );
    expect(assetResults.some((result) => result.kind === 'loot_pickup')).toBe(false);

    const [stored] = await db
      .select()
      .from(characters)
      .where(eq(characters.id, actor.character.id));
    expect(stored?.exp).toBe(12);
    const ledger = await db
      .select()
      .from(currencyLedger)
      .where(eq(currencyLedger.characterId, actor.character.id));
    expect(ledger).toHaveLength(1);
    expect(ledger[0]?.balanceAfter).toBe(2);

    const bag = await db
      .select()
      .from(itemInstances)
      .where(
        and(
          eq(itemInstances.characterId, actor.character.id),
          eq(itemInstances.container, 'inventory'),
        ),
      );
    expect(bag.some((item) => item.templateId === 'slime_gel')).toBe(true);
  });

  it('refreshes collect quest views after an auto-pickup', async () => {
    const actor = await wildsActor();
    await insertCharacterQuest(db, {
      characterId: actor.character.id,
      questId: 'quest_supply_delivery',
      periodKey: '',
      now: new Date(),
    });
    const room = await createWorld(actor.ticket);
    const snapshots: QuestSnapshot[] = [];
    room.onMessage('quest.snapshot', (payload: unknown) => {
      snapshots.push(questSnapshotSchema.parse(payload));
    });
    await waitUntil(() => snapshots.length > 0, 5_000, 'initial quest snapshot');
    await waitUntil(() => room.state.monsters.get(SLIME) !== undefined, 5_000, 'slime visible');
    await attackUntilDeath(room, 0);
    await waitUntil(
      () =>
        snapshots.some(
          (snapshot) =>
            snapshot.quests.find((quest) => quest.questId === 'quest_supply_delivery')?.status ===
            'completed',
        ),
      5_000,
      'collect view after auto-pickup',
    );
    const view = snapshots
      .at(-1)
      ?.quests.find((quest) => quest.questId === 'quest_supply_delivery');
    expect(view?.progress).toBe(1);
    expect(view?.objective).toMatchObject({ kind: 'collect', templateId: 'small_hp_potion' });
  });

  it('equips a starter weapon, raises attack and persists the slot', async () => {
    const actor = await wildsActor();
    const [sword] = await db
      .insert(itemInstances)
      .values({
        templateId: 'warrior_sword',
        characterId: actor.character.id,
        container: 'inventory',
        slotIndex: 5,
        quantity: 1,
      })
      .returning();
    expect(sword).toBeDefined();

    const room = await createWorld(actor.ticket);
    const inventories: InventorySnapshot[] = [];
    const results: AssetResult[] = [];
    const profiles: CombatProfile[] = [];
    room.onMessage('inventory.snapshot', (payload: unknown) => {
      inventories.push(inventorySnapshotSchema.parse(payload));
    });
    room.onMessage('asset.result', (payload: unknown) => {
      results.push(assetResultSchema.parse(payload));
    });
    room.onMessage('combat.profile', (payload: unknown) => {
      profiles.push(combatProfileSchema.parse(payload));
    });

    await waitUntil(
      () =>
        inventories.some((snapshot) => snapshot.items.some((item) => item.itemId === sword!.id)),
      5_000,
      'starter weapon in the bag',
    );

    room.send('inventory.equip', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      itemId: sword!.id,
    });

    await waitUntil(() => results.length > 0, 5_000, 'equip result');
    const equipped = results.at(-1);
    expect(equipped?.kind).toBe('inventory_equip');
    expect(equipped?.snapshot.equipment.weapon?.itemId).toBe(sword!.id);
    expect(equipped?.snapshot.attack).toBe(18);
    expect(equipped?.snapshot.items.some((item) => item.itemId === sword!.id)).toBe(false);

    await waitUntil(
      () => profiles.some((profile) => profile.attack === 18),
      5_000,
      'combat profile attack update',
    );

    const equippedRows = await db
      .select()
      .from(itemInstances)
      .where(
        and(
          eq(itemInstances.characterId, actor.character.id),
          eq(itemInstances.container, 'equipment'),
        ),
      );
    expect(equippedRows).toHaveLength(1);
    expect(equippedRows[0]?.equipSlot).toBe('weapon');
    expect(equippedRows[0]?.templateId).toBe('warrior_sword');

    // A fresh ticket and room join loads the committed equipment again.
    await room.leave();
    await waitForLeaseRelease(actor.character.id);
    const ticket = await issueTicket(db, actor);
    const secondRoom = await createWorld(ticket);
    const reloaded = await waitForMessage<InventorySnapshot>(
      secondRoom,
      'inventory.snapshot',
      (payload) => inventorySnapshotSchema.parse(payload),
    );
    expect(reloaded.equipment.weapon?.templateId).toBe('warrior_sword');
    expect(reloaded.attack).toBe(18);
  });

  it('projects committed equipment into the public appearance fields', async () => {
    const actor = await wildsActor();
    const [armor] = await db
      .insert(itemInstances)
      .values({
        templateId: 'cloth_armor',
        characterId: actor.character.id,
        container: 'inventory',
        slotIndex: 6,
        quantity: 1,
      })
      .returning();
    expect(armor).toBeDefined();

    const room = await createWorld(actor.ticket);
    const inventories: InventorySnapshot[] = [];
    const results: AssetResult[] = [];
    room.onMessage('inventory.snapshot', (payload: unknown) => {
      inventories.push(inventorySnapshotSchema.parse(payload));
    });
    room.onMessage('asset.result', (payload: unknown) => {
      results.push(assetResultSchema.parse(payload));
    });

    await waitUntil(
      () =>
        inventories.some((snapshot) => snapshot.items.some((item) => item.itemId === armor!.id)),
      5_000,
      'starter armor in the bag',
    );
    // With nothing committed the shared base body is public: no armour set
    // and no weapon, so every class starts from the same silhouette.
    expect(room.state.players.get(actor.character.id)?.appearanceSet).toBe('');
    expect(room.state.players.get(actor.character.id)?.weaponAppearance).toBe('');

    room.send('inventory.equip', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      itemId: armor!.id,
    });
    await waitUntil(() => results.length > 0, 5_000, 'armor equip result');
    await waitUntil(
      () => room.state.players.get(actor.character.id)?.appearanceSet === 'warrior_azure',
      5_000,
      'public armor appearance update',
    );
    // Only appearance ids are public, never the item instance or its stats.
    expect(room.state.players.get(actor.character.id)?.weaponAppearance).toBe('');
  });

  it('projects the class robe and staff for a mage', async () => {
    const actor = await wildsActor({ classId: 'mage' });
    const [armor, staff] = await db
      .insert(itemInstances)
      .values([
        {
          templateId: 'cloth_armor',
          characterId: actor.character.id,
          container: 'inventory',
          slotIndex: 6,
          quantity: 1,
        },
        {
          templateId: 'mage_staff',
          characterId: actor.character.id,
          container: 'inventory',
          slotIndex: 5,
          quantity: 1,
        },
      ])
      .returning();
    expect(armor).toBeDefined();
    expect(staff).toBeDefined();

    const room = await createWorld(actor.ticket);
    const inventories: InventorySnapshot[] = [];
    room.onMessage('inventory.snapshot', (payload: unknown) => {
      inventories.push(inventorySnapshotSchema.parse(payload));
    });
    const state = (): { appearanceSet?: string; weaponAppearance?: string } | undefined =>
      room.state.players.get(actor.character.id);

    await waitUntil(
      () =>
        inventories.some((snapshot) => snapshot.items.some((item) => item.itemId === armor!.id)),
      5_000,
      'starter armor in the bag',
    );
    // Shared armour templates cannot carry a per-class sheet id, so the mage
    // robe comes from the class appearance, not from cloth_armor's azure set.
    expect(state()?.appearanceSet).toBe('');
    expect(state()?.weaponAppearance).toBe('');

    await waitUntil(
      () =>
        inventories.some((snapshot) =>
          snapshot.items.some((item) => item.templateId === 'mage_staff'),
        ),
      5_000,
      'staff in the bag',
    );
    room.send('inventory.equip', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      itemId: staff!.id,
    });
    // A lone weapon mounts on the shared base body, never on another class set.
    await waitUntil(() => state()?.weaponAppearance === 'mage_staff', 5_000, 'staff appearance');
    expect(state()?.appearanceSet).toBe('base_underwear');

    room.send('inventory.equip', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 1,
      itemId: armor!.id,
    });
    await waitUntil(() => state()?.appearanceSet === 'mage_robe', 5_000, 'mage robe appearance');
    expect(state()?.weaponAppearance).toBe('mage_staff');
  });

  it('enhances an item over the socket and carries the level into equipped stats', async () => {
    const actor = await wildsActor({ gold: 500 });
    const [sword] = await db
      .insert(itemInstances)
      .values({
        templateId: 'warrior_sword',
        characterId: actor.character.id,
        container: 'inventory',
        slotIndex: 5,
        quantity: 1,
      })
      .returning();
    await db.insert(itemInstances).values({
      templateId: 'enhance_stone',
      characterId: actor.character.id,
      container: 'inventory',
      slotIndex: 6,
      quantity: 1,
    });

    const room = await createWorld(actor.ticket);
    const inventories: InventorySnapshot[] = [];
    const results: AssetResult[] = [];
    const enhancements: EnhancementResult[] = [];
    room.onMessage('inventory.snapshot', (payload: unknown) => {
      inventories.push(inventorySnapshotSchema.parse(payload));
    });
    room.onMessage('asset.result', (payload: unknown) => {
      results.push(assetResultSchema.parse(payload));
    });
    room.onMessage('inventory.enhance.result', (payload: unknown) => {
      enhancements.push(enhancementResultSchema.parse(payload));
    });
    await waitUntil(
      () =>
        inventories.some((snapshot) => snapshot.items.some((item) => item.itemId === sword!.id)),
      5_000,
      'starter weapon in the bag',
    );

    room.send('inventory.enhance', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      itemId: sword!.id,
    });

    await waitUntil(() => enhancements.length > 0 && results.length > 0, 5_000, 'enhance result');
    expect(enhancements[0]).toMatchObject({
      itemId: sword!.id,
      templateId: 'warrior_sword',
      name: '铁剑',
      level: 1,
      maxLevel: 5,
      goldSpent: 80,
      materialSpent: 1,
    });
    const upgraded = results.at(-1);
    expect(upgraded?.kind).toBe('inventory_enhance');
    expect(upgraded?.snapshot.gold).toBe(420);
    expect(upgraded?.snapshot.enhancement?.levels).toHaveLength(5);
    expect(
      upgraded?.snapshot.items.find((item) => item.itemId === sword!.id)?.enhancementLevel,
    ).toBe(1);
    expect(upgraded?.snapshot.items.some((item) => item.templateId === 'enhance_stone')).toBe(
      false,
    );

    room.send('inventory.equip', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 1,
      itemId: sword!.id,
    });
    await waitUntil(
      () => results.some((result) => result.kind === 'inventory_equip'),
      5_000,
      'equip result',
    );
    const equipped = results.filter((result) => result.kind === 'inventory_equip').at(-1);
    expect(equipped?.snapshot.attack).toBe(19);
    expect(equipped?.snapshot.equipment.weapon?.enhancementLevel).toBe(1);

    await room.leave();
    await waitForLeaseRelease(actor.character.id);
    const ticket = await issueTicket(db, actor);
    const secondRoom = await createWorld(ticket);
    const reloaded = await waitForMessage<InventorySnapshot>(
      secondRoom,
      'inventory.snapshot',
      (payload) => inventorySnapshotSchema.parse(payload),
    );
    expect(reloaded.equipment.weapon?.enhancementLevel).toBe(1);
    expect(reloaded.attack).toBe(19);
  });

  it('serves the town merchant catalog and settles buy and sell over the socket', async () => {
    const actor = await townActor({ gold: 100 });
    const room = await createWorld(actor.ticket, STARTER_TOWN_MAP_ID);
    const catalogs: ShopCatalog[] = [];
    const results: AssetResult[] = [];
    room.onMessage('shop.catalog', (payload: unknown) => {
      catalogs.push(shopCatalogSchema.parse(payload));
    });
    room.onMessage('asset.result', (payload: unknown) => {
      results.push(assetResultSchema.parse(payload));
    });

    await waitUntil(() => catalogs.length > 0, 5_000, 'shop catalog');
    const catalog = catalogs[0];
    expect(catalog?.merchants.map((merchant) => merchant.id)).toContain('town_merchant');
    expect(catalog?.offers.find((offer) => offer.templateId === 'small_hp_potion')?.buyPrice).toBe(
      15,
    );
    expect(catalog?.sellPrices.find((price) => price.templateId === 'slime_gel')?.sellPrice).toBe(
      4,
    );

    const buyCommandId = randomUUID();
    room.send('shop.buy', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: buyCommandId,
      clientSequence: 0,
      merchantId: 'town_merchant',
      templateId: 'small_hp_potion',
      quantity: 1,
    });
    await waitUntil(() => results.length > 0, 5_000, 'buy result');
    expect(results[0]?.kind).toBe('shop_buy');
    expect(results[0]?.snapshot.gold).toBe(85);
    const potion = results[0]?.snapshot.items.find((item) => item.templateId === 'small_hp_potion');
    expect(potion?.quantity).toBe(1);

    room.send('shop.buy', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: buyCommandId,
      clientSequence: 0,
      merchantId: 'town_merchant',
      templateId: 'small_hp_potion',
      quantity: 1,
    });
    await waitUntil(() => results.length > 1, 5_000, 'duplicate buy result');
    expect(results[1]?.deduplicated).toBe(true);
    expect(results[1]?.snapshot.gold).toBe(85);

    const sellItem = results[1]?.snapshot.items.find(
      (item) => item.templateId === 'small_hp_potion',
    );
    expect(sellItem).toBeDefined();
    room.send('shop.sell', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 1,
      merchantId: 'town_merchant',
      itemId: sellItem!.itemId,
      quantity: 1,
    });
    await waitUntil(() => results.length > 2, 5_000, 'sell result');
    expect(results[2]?.kind).toBe('shop_sell');
    expect(results[2]?.snapshot.gold).toBe(90);
    expect(results[2]?.snapshot.items.some((item) => item.itemId === sellItem!.itemId)).toBe(false);
  });

  it('rejects shop commands away from the merchant or for the wrong NPC', async () => {
    const far = await createActor(db, 'FarS', { mapId: STARTER_TOWN_MAP_ID, gold: 100 });
    const farRoom = await createWorld(far.ticket, STARTER_TOWN_MAP_ID);
    const farRejections: CommandRejected[] = [];
    farRoom.onMessage('command.rejected', (payload: unknown) => {
      farRejections.push(commandRejectedSchema.parse(payload));
    });
    await waitUntil(
      () => farRoom.state.players.get(far.character.id) !== undefined,
      5_000,
      'far player joined',
    );
    farRoom.send('shop.buy', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      merchantId: 'town_merchant',
      templateId: 'small_hp_potion',
      quantity: 1,
    });
    await waitUntil(() => farRejections.length > 0, 5_000, 'far rejection');
    expect(farRejections[0]?.code).toBe('SHOP_UNAVAILABLE');

    const near = await townActor({ gold: 100 });
    const nearRoom = await createWorld(near.ticket, STARTER_TOWN_MAP_ID);
    const nearRejections: CommandRejected[] = [];
    nearRoom.onMessage('command.rejected', (payload: unknown) => {
      nearRejections.push(commandRejectedSchema.parse(payload));
    });
    await waitUntil(
      () => nearRoom.state.players.get(near.character.id) !== undefined,
      5_000,
      'near player joined',
    );
    nearRoom.send('shop.buy', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      merchantId: 'town_guard',
      templateId: 'small_hp_potion',
      quantity: 1,
    });
    await waitUntil(() => nearRejections.length > 0, 5_000, 'wrong merchant rejection');
    expect(nearRejections[0]?.code).toBe('SHOP_UNAVAILABLE');
  });

  it('filters class-restricted offers and rejects cross-class purchases', async () => {
    const mage = await townActor({ classId: 'mage', gold: 200 });
    const mageRoom = await createWorld(mage.ticket, STARTER_TOWN_MAP_ID);
    const mageCatalogs: ShopCatalog[] = [];
    const mageRejections: CommandRejected[] = [];
    mageRoom.onMessage('shop.catalog', (payload: unknown) => {
      mageCatalogs.push(shopCatalogSchema.parse(payload));
    });
    mageRoom.onMessage('command.rejected', (payload: unknown) => {
      mageRejections.push(commandRejectedSchema.parse(payload));
    });
    await waitUntil(() => mageCatalogs.length > 0, 5_000, 'mage catalog');
    expect(mageCatalogs[0]?.offers.some((offer) => offer.templateId === 'mage_staff')).toBe(true);
    expect(mageCatalogs[0]?.offers.some((offer) => offer.templateId === 'warrior_sword')).toBe(
      false,
    );

    mageRoom.send('shop.buy', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      merchantId: 'town_merchant',
      templateId: 'warrior_sword',
      quantity: 1,
    });
    await waitUntil(() => mageRejections.length > 0, 5_000, 'class rejection');
    expect(mageRejections[0]?.code).toBe('CLASS_RESTRICTED');

    const warrior = await townActor({ classId: 'warrior', gold: 200 });
    const warriorRoom = await createWorld(warrior.ticket, STARTER_TOWN_MAP_ID);
    const warriorCatalogs: ShopCatalog[] = [];
    warriorRoom.onMessage('shop.catalog', (payload: unknown) => {
      warriorCatalogs.push(shopCatalogSchema.parse(payload));
    });
    await waitUntil(() => warriorCatalogs.length > 0, 5_000, 'warrior catalog');
    expect(warriorCatalogs[0]?.offers.some((offer) => offer.templateId === 'warrior_sword')).toBe(
      true,
    );
    expect(warriorCatalogs[0]?.offers.some((offer) => offer.templateId === 'mage_staff')).toBe(
      false,
    );
  });

  it('sells honour rewards at the honour keeper and nowhere else', async () => {
    // (8,14) is two tiles from the honour keeper at (8,12).
    const actor = await createActor(db, 'Honor', {
      mapId: STARTER_TOWN_MAP_ID,
      position: tileUnits({ x: 8, y: 14 }),
      level: 10,
    });
    await db.update(characters).set({ honor: 60 }).where(eq(characters.id, actor.character.id));
    const room = await createWorld(actor.ticket, STARTER_TOWN_MAP_ID);
    const catalogs: ShopCatalog[] = [];
    const results: AssetResult[] = [];
    const rejections: CommandRejected[] = [];
    room.onMessage('shop.catalog', (payload: unknown) => {
      catalogs.push(shopCatalogSchema.parse(payload));
    });
    room.onMessage('asset.result', (payload: unknown) => {
      results.push(assetResultSchema.parse(payload));
    });
    room.onMessage('command.rejected', (payload: unknown) => {
      rejections.push(commandRejectedSchema.parse(payload));
    });

    await waitUntil(() => catalogs.length > 0, 5_000, 'shop catalog');
    const catalog = catalogs[0];
    expect(catalog?.merchants.find((merchant) => merchant.id === 'honor_keeper')?.currency).toBe(
      'honor',
    );
    const tonic = catalog?.offers.find((offer) => offer.templateId === 'honor_tonic');
    expect(tonic).toMatchObject({ buyPrice: 0, honorPrice: 10 });
    expect(catalog?.offers.some((offer) => offer.templateId === 'warrior_honor_blade')).toBe(true);
    expect(catalog?.offers.some((offer) => offer.templateId === 'mage_honor_staff')).toBe(false);
    expect(catalog?.sellPrices.some((price) => price.templateId === 'honor_tonic')).toBe(false);

    room.send('shop.buy', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      merchantId: 'honor_keeper',
      templateId: 'honor_tonic',
      quantity: 2,
    });
    await waitUntil(() => results.length > 0, 5_000, 'honour purchase result');
    expect(results[0]?.snapshot.honor).toBe(40);
    expect(
      results[0]?.snapshot.items.find((item) => item.templateId === 'honor_tonic')?.quantity,
    ).toBe(2);

    // An honour vendor never buys items back, so selling there is rejected.
    const tonicItem = results[0]?.snapshot.items.find((item) => item.templateId === 'honor_tonic');
    expect(tonicItem).toBeDefined();
    room.send('shop.sell', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 1,
      merchantId: 'honor_keeper',
      itemId: tonicItem!.itemId,
      quantity: 1,
    });
    await waitUntil(() => rejections.length > 0, 5_000, 'honour sell rejection');
    expect(rejections[0]?.code).toBe('SHOP_UNAVAILABLE');

    // The gold merchant also refuses the honour item, even at the right range.
    const goldShop = await townActor({ gold: 100 });
    const goldRoom = await createWorld(goldShop.ticket, STARTER_TOWN_MAP_ID);
    const goldRejections: CommandRejected[] = [];
    goldRoom.onMessage('command.rejected', (payload: unknown) => {
      goldRejections.push(commandRejectedSchema.parse(payload));
    });
    await waitUntil(
      () => goldRoom.state.players.get(goldShop.character.id) !== undefined,
      5_000,
      'gold shop player joined',
    );
    goldRoom.send('shop.buy', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      merchantId: 'town_merchant',
      templateId: 'honor_tonic',
      quantity: 1,
    });
    await waitUntil(() => goldRejections.length > 0, 5_000, 'wrong vendor rejection');
    expect(goldRejections[0]?.code).toBe('NOT_SOLD_HERE');
    await goldRoom.leave();
  });

  it('serves quests at the guard and accepts one idempotently', async () => {
    // (24,12) is inside QUEST_NPC_RANGE_TILES of the guard at (26,12).
    const actor = await createActor(db, 'Quest', {
      mapId: STARTER_TOWN_MAP_ID,
      position: tileUnits({ x: 24, y: 12 }),
    });
    const room = await createWorld(actor.ticket, STARTER_TOWN_MAP_ID);
    const snapshots: QuestSnapshot[] = [];
    const updates: QuestUpdate[] = [];
    const results: AssetResult[] = [];
    const rejections: CommandRejected[] = [];
    room.onMessage('quest.snapshot', (payload: unknown) => {
      snapshots.push(questSnapshotSchema.parse(payload));
    });
    room.onMessage('quest.update', (payload: unknown) => {
      updates.push(questUpdateSchema.parse(payload));
    });
    room.onMessage('asset.result', (payload: unknown) => {
      results.push(assetResultSchema.parse(payload));
    });
    room.onMessage('command.rejected', (payload: unknown) => {
      rejections.push(commandRejectedSchema.parse(payload));
    });

    await waitUntil(() => snapshots.length > 0, 5_000, 'quest snapshot');
    const firstQuest = snapshots[0]?.quests.find(
      (quest) => quest.questId === 'quest_slime_cleanup',
    );
    expect(firstQuest?.status).toBe('available');
    expect(firstQuest?.giverNpcId).toBe('town_guard');
    expect(firstQuest?.objective).toMatchObject({ kind: 'kill', monsterName: '野地史莱姆' });

    const dailyQuest = snapshots[0]?.quests.find(
      (quest) => quest.questId === 'quest_daily_slime_cleanup',
    );
    expect(dailyQuest?.status).toBe('available');
    expect(dailyQuest?.repeat).toBe('daily');
    expect(dailyQuest?.nextResetAt).toBeGreaterThan(Date.now());

    // The ten-step chain plus the supply side quest ship with the baseline; the
    // frontier giver is named from the ruins map even while the player stands
    // in town.
    const chain = snapshots[0]?.quests.filter((quest) => quest.repeat === undefined) ?? [];
    expect(chain).toHaveLength(12);
    const ruinsQuest = snapshots[0]?.quests.find((quest) => quest.questId === 'quest_ruins_bones');
    expect(ruinsQuest?.giverNpcId).toBe('ruins_scout');
    expect(ruinsQuest?.giverNpcName).toBe('废墟斥候');
    expect(ruinsQuest?.status).toBe('locked');

    const commandId = randomUUID();
    room.send('quest.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId,
      clientSequence: 0,
      questId: 'quest_slime_cleanup',
    });
    await waitUntil(() => updates.length > 0, 5_000, 'accept update');
    expect(updates[0]?.quest.status).toBe('active');
    expect(updates[0]?.quest.progress).toBe(0);
    await waitUntil(() => results.length > 0, 5_000, 'accept asset result');
    expect(results[0]?.kind).toBe('quest_accept');

    room.send('quest.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId,
      clientSequence: 0,
      questId: 'quest_slime_cleanup',
    });
    await waitUntil(() => results.length > 1, 5_000, 'duplicate accept result');
    expect(results[1]?.deduplicated).toBe(true);
    expect(await listCharacterQuests(db, actor.character.id)).toHaveLength(1);

    // The second quest needs level 3 and the first quest claimed.
    room.send('quest.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 1,
      questId: 'quest_wolf_patrol',
    });
    await waitUntil(() => rejections.length > 0, 5_000, 'locked quest rejection');
    expect(rejections[0]?.code).toBe('QUEST_UNAVAILABLE');
  });

  it('completes an arrival quest from the authoritative position', async () => {
    const actor = await createActor(db, 'Reach', {
      mapId: STARTER_TOWN_MAP_ID,
      position: tileUnits({ x: 24, y: 12 }),
    });
    const room = await createWorld(actor.ticket, STARTER_TOWN_MAP_ID);
    const snapshots: QuestSnapshot[] = [];
    const updates: QuestUpdate[] = [];
    room.onMessage('quest.snapshot', (payload: unknown) => {
      snapshots.push(questSnapshotSchema.parse(payload));
    });
    room.onMessage('quest.update', (payload: unknown) => {
      updates.push(questUpdateSchema.parse(payload));
    });
    await waitUntil(() => snapshots.length > 0, 5_000, 'quest snapshot');
    const offer = snapshots[0]?.quests.find((quest) => quest.questId === 'quest_town_east_gate');
    expect(offer?.status).toBe('available');
    expect(offer?.objective).toMatchObject({
      kind: 'reach',
      mapId: STARTER_TOWN_MAP_ID,
      mapName: '晨曦主城',
      tile: { x: 35, y: 15 },
      radiusTiles: 2,
    });

    room.send('quest.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      questId: 'quest_town_east_gate',
    });
    await waitUntil(
      () => updates.some((update) => update.quest.status === 'active'),
      5_000,
      'arrival quest accepted',
    );

    // Walk into the 2-tile radius; the room observes the simulation position
    // and commits the completion without any client message beyond movement.
    room.send('move.to', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 1,
      targetTileX: 35,
      targetTileY: 15,
    });
    await waitUntil(
      () => updates.some((update) => update.quest.status === 'completed'),
      20_000,
      'arrival quest completed',
    );
    const completed = updates.find((update) => update.quest.status === 'completed');
    expect(completed?.quest.progress).toBe(1);

    // Return to the giver and claim; the reward commits exactly once.
    room.send('move.to', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 2,
      targetTileX: 24,
      targetTileY: 12,
    });
    await waitUntil(
      () => Math.abs((room.state.players.get(actor.character.id)?.x ?? 0) - 24_500) < 1_500,
      20_000,
      'arrival quest return walk',
    );
    room.send('quest.claim', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 3,
      questId: 'quest_town_east_gate',
    });
    await waitUntil(
      () => updates.some((update) => update.quest.status === 'claimed'),
      5_000,
      'arrival quest claimed',
    );
    const [wallet] = await db
      .select({ balance: wallets.balance })
      .from(wallets)
      .where(eq(wallets.characterId, actor.character.id));
    expect(wallet?.balance).toBe(5);
  }, 45_000);

  it('serves a collect quest from bag counts and consumes the items on turn-in', async () => {
    const actor = await createActor(db, 'Gather', {
      mapId: STARTER_TOWN_MAP_ID,
      position: tileUnits({ x: 24, y: 12 }),
    });
    await db.insert(itemInstances).values({
      templateId: 'small_hp_potion',
      characterId: actor.character.id,
      container: 'inventory',
      slotIndex: 0,
      quantity: 2,
    });
    const room = await createWorld(actor.ticket, STARTER_TOWN_MAP_ID);
    const snapshots: QuestSnapshot[] = [];
    const updates: QuestUpdate[] = [];
    const results: AssetResult[] = [];
    room.onMessage('quest.snapshot', (payload: unknown) => {
      snapshots.push(questSnapshotSchema.parse(payload));
    });
    room.onMessage('quest.update', (payload: unknown) => {
      updates.push(questUpdateSchema.parse(payload));
    });
    room.onMessage('asset.result', (payload: unknown) => {
      results.push(assetResultSchema.parse(payload));
    });

    await waitUntil(() => snapshots.length > 0, 5_000, 'quest snapshot');
    const offer = snapshots[0]?.quests.find((quest) => quest.questId === 'quest_supply_delivery');
    expect(offer?.status).toBe('available');
    expect(offer?.progress).toBe(0);
    expect(offer?.objective).toEqual({
      kind: 'collect',
      templateId: 'small_hp_potion',
      itemName: '金创药',
      count: 1,
    });

    room.send('quest.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      questId: 'quest_supply_delivery',
    });
    await waitUntil(() => updates.length > 0, 5_000, 'collect accept update');
    // The bag already holds a potion, so the accepted quest reads as completed
    // without any pickup event writing progress.
    expect(updates[0]?.quest.status).toBe('completed');
    expect(updates[0]?.quest.progress).toBe(1);

    room.send('quest.claim', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 1,
      questId: 'quest_supply_delivery',
    });
    await waitUntil(
      () => updates.some((update) => update.quest.status === 'claimed'),
      5_000,
      'collect claim update',
    );
    await waitUntil(
      () => results.some((result) => result.kind === 'quest_claim'),
      5_000,
      'collect claim asset result',
    );
    const claimed = results.find((result) => result.kind === 'quest_claim');
    expect(claimed?.snapshot.gold).toBe(15);
    expect(
      claimed?.snapshot.items.find((item) => item.templateId === 'small_hp_potion')?.quantity,
    ).toBe(1);
    const rows = await listCharacterQuests(db, actor.character.id);
    expect(rows.find((row) => row.questId === 'quest_supply_delivery')).toMatchObject({
      status: 'claimed',
      progress: 1,
    });
  });

  it('refreshes collect progress whenever the bag changes', async () => {
    const actor = await createActor(db, 'BagView', {
      mapId: STARTER_TOWN_MAP_ID,
      position: tileUnits({ x: 24, y: 12 }),
      hp: 10,
    });
    const [potion] = await db
      .insert(itemInstances)
      .values({
        templateId: 'small_hp_potion',
        characterId: actor.character.id,
        container: 'inventory',
        slotIndex: 0,
        quantity: 1,
      })
      .returning({ id: itemInstances.id });
    const room = await createWorld(actor.ticket, STARTER_TOWN_MAP_ID);
    const snapshots: QuestSnapshot[] = [];
    const updates: QuestUpdate[] = [];
    room.onMessage('quest.snapshot', (payload: unknown) => {
      snapshots.push(questSnapshotSchema.parse(payload));
    });
    room.onMessage('quest.update', (payload: unknown) => {
      updates.push(questUpdateSchema.parse(payload));
    });

    await waitUntil(() => snapshots.length > 0, 5_000, 'quest snapshot');
    room.send('quest.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      questId: 'quest_supply_delivery',
    });
    await waitUntil(() => updates.length > 0, 5_000, 'collect accept update');
    expect(updates[0]?.quest.status).toBe('completed');

    // The accept's committed snapshot also re-renders the bag-derived view.
    await waitUntil(
      () =>
        snapshots.some(
          (snapshot) =>
            snapshot.quests.find((quest) => quest.questId === 'quest_supply_delivery')?.status ===
            'completed',
        ),
      5_000,
      'completed collect snapshot',
    );

    // Using the potion empties the bag; the next committed asset command must
    // push a fresh snapshot that puts the quest back to active.
    const before = snapshots.length;
    room.send('inventory.use', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 1,
      itemId: potion!.id,
    });
    await waitUntil(() => snapshots.length > before, 5_000, 'snapshot after bag change');
    const view = snapshots
      .at(-1)
      ?.quests.find((quest) => quest.questId === 'quest_supply_delivery');
    expect(view?.status).toBe('active');
    expect(view?.progress).toBe(0);
  });

  it('starts and stops server-authored quest guidance', async () => {
    // (24,12) is inside the guard's interaction range.
    const actor = await createActor(db, 'Nav', {
      mapId: STARTER_TOWN_MAP_ID,
      position: tileUnits({ x: 24, y: 12 }),
    });
    const room = await createWorld(actor.ticket, STARTER_TOWN_MAP_ID);
    const updates: QuestUpdate[] = [];
    const navigations: QuestNavigation[] = [];
    room.onMessage('quest.update', (payload: unknown) => {
      updates.push(questUpdateSchema.parse(payload));
    });
    room.onMessage('quest.navigation', (payload: unknown) => {
      navigations.push(questNavigationSchema.parse(payload));
    });
    await waitUntil(
      () => room.state.players.get(actor.character.id) !== undefined,
      5_000,
      'player joined',
    );

    room.send('quest.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      questId: 'quest_daily_slime_cleanup',
    });
    await waitUntil(
      () =>
        updates.some(
          (update) =>
            update.quest.questId === 'quest_daily_slime_cleanup' &&
            update.quest.status === 'active',
        ),
      5_000,
      'daily accepted',
    );

    room.send('quest.navigate', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 1,
      questId: 'quest_daily_slime_cleanup',
      purpose: 'hunt',
    });
    await waitUntil(() => navigations.length > 0, 5_000, 'navigation started');
    // From town the target is in the wilds, so the first hop is that portal.
    expect(navigations[0]).toMatchObject({
      questId: 'quest_daily_slime_cleanup',
      purpose: 'hunt',
      status: 'moving',
      mapId: STARTER_WILDS_MAP_ID,
    });

    room.send('quest.navigate', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 2,
      questId: 'quest_daily_slime_cleanup',
      purpose: 'stop',
    });
    await waitUntil(
      () => navigations.some((navigation) => navigation.status === 'stopped'),
      5_000,
      'navigation stopped',
    );
    expect(navigations.findLast((navigation) => navigation.status === 'stopped')?.reason).toBe(
      'manual',
    );
  });

  it('guides an available quest back to its giver from another map', async () => {
    const actor = await wildsActor();
    const room = await createWorld(actor.ticket, STARTER_WILDS_MAP_ID);
    const navigations: QuestNavigation[] = [];
    room.onMessage('quest.navigation', (payload: unknown) => {
      navigations.push(questNavigationSchema.parse(payload));
    });
    await waitUntil(
      () => room.state.players.get(actor.character.id) !== undefined,
      5_000,
      'player joined',
    );

    room.send('quest.navigate', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      questId: 'quest_slime_cleanup',
      purpose: 'accept',
    });
    await waitUntil(() => navigations.length > 0, 5_000, 'accept navigation started');
    // The giver stands in town; from the wilds the first hop is that portal.
    expect(navigations[0]).toMatchObject({
      questId: 'quest_slime_cleanup',
      purpose: 'accept',
      status: 'moving',
      mapId: STARTER_TOWN_MAP_ID,
    });
  });

  it('rejects quest commands away from the giver', async () => {
    const actor = await townActor();
    const room = await createWorld(actor.ticket, STARTER_TOWN_MAP_ID);
    const rejections: CommandRejected[] = [];
    room.onMessage('command.rejected', (payload: unknown) => {
      rejections.push(commandRejectedSchema.parse(payload));
    });
    await waitUntil(
      () => room.state.players.get(actor.character.id) !== undefined,
      5_000,
      'player joined',
    );
    room.send('quest.accept', {
      protocolVersion: PROTOCOL_VERSION,
      commandId: randomUUID(),
      clientSequence: 0,
      questId: 'quest_slime_cleanup',
    });
    await waitUntil(() => rejections.length > 0, 5_000, 'distance rejection');
    expect(rejections[0]?.code).toBe('OUT_OF_RANGE');
  });

  it('advances kill progress in combat and keeps it across a rejoin', async () => {
    const actor = await wildsActor();
    await insertCharacterQuest(db, {
      characterId: actor.character.id,
      questId: 'quest_slime_cleanup',
      periodKey: '',
      now: new Date(),
    });
    const room = await createWorld(actor.ticket);
    const updates: QuestUpdate[] = [];
    const snapshots: QuestSnapshot[] = [];
    room.onMessage('quest.update', (payload: unknown) => {
      updates.push(questUpdateSchema.parse(payload));
    });
    room.onMessage('quest.snapshot', (payload: unknown) => {
      snapshots.push(questSnapshotSchema.parse(payload));
    });
    await waitUntil(() => snapshots.length > 0, 5_000, 'quest snapshot');
    expect(
      snapshots[0]?.quests.find((quest) => quest.questId === 'quest_slime_cleanup')?.status,
    ).toBe('active');

    let sequence = 0;
    for (let kill = 0; kill < 3; kill += 1) {
      await waitUntil(
        () => room.state.monsters.get(SLIME) !== undefined,
        5_000,
        `slime ${String(kill)} visible`,
      );
      await waitUntil(
        () => room.state.monsters.get(SLIME)?.state !== MONSTER_STATE_CODES.dead,
        5_000,
        `slime ${String(kill)} alive`,
      );
      sequence = await attackUntilDeath(room, sequence);
      await waitUntil(
        () => updates.at(-1)?.quest.progress === kill + 1,
        5_000,
        `quest progress ${String(kill + 1)}`,
      );
      if (kill < 2) {
        await waitUntil(
          () => room.state.monsters.get(SLIME)?.state !== MONSTER_STATE_CODES.dead,
          5_000,
          `slime ${String(kill)} respawn`,
        );
      }
    }
    expect(updates.at(-1)?.quest.status).toBe('completed');
    expect(updates.at(-1)?.quest.progress).toBe(3);

    await room.leave();
    await waitForLeaseRelease(actor.character.id);
    const ticket = await issueTicket(db, actor);
    const secondRoom = await createWorld(ticket);
    const reloaded = await waitForMessage<QuestSnapshot>(secondRoom, 'quest.snapshot', (payload) =>
      questSnapshotSchema.parse(payload),
    );
    const quest = reloaded.quests.find((entry) => entry.questId === 'quest_slime_cleanup');
    expect(quest?.status).toBe('completed');
    expect(quest?.progress).toBe(3);
  }, 60_000);
});
