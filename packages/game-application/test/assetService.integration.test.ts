import { randomUUID } from 'node:crypto';

import {
  INVENTORY_CAPACITY,
  LOOT_EXPIRY_MS,
  LOOT_OWNER_WINDOW_MS,
  type ContentBundle,
} from '@web-legend/contracts';
import {
  DEFAULT_CONTENT_BUNDLE,
  STARTER_KIT,
  combatStatsFor,
  requireItem,
} from '@web-legend/game-domain';
import {
  assetCommands,
  characterQuests,
  characters,
  createDatabase,
  currencyLedger,
  insertAccount,
  insertCharacterWithItems,
  itemInstances,
  pvpKillEvents,
  realms,
  worldDrops,
  type Character,
  type CharacterClassId,
  type Database,
  type DatabaseHandle,
} from '@web-legend/persistence';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AssetError, AssetService } from '../src/index';

const databaseUrl = process.env.DATABASE_URL;
const PASSWORD_HASH = 'phase-five-test-hash';
const REALM_CODE = 'classic-01';

function requireDatabaseUrl(): string {
  if (databaseUrl === undefined || databaseUrl.length === 0) {
    throw new Error('DATABASE_URL is required for asset application integration tests');
  }
  return databaseUrl;
}

let sequence = 0;

function suffix(): string {
  sequence += 1;
  return `${randomUUID().replace(/-/gu, '').slice(0, 6)}${sequence.toString(36)}`;
}

async function createCharacter(
  db: Database,
  classId: CharacterClassId,
  options: { level?: number; exp?: number; hp?: number; mp?: number; gold?: number } = {},
): Promise<Character> {
  const [realm] = await db.select().from(realms).where(eq(realms.code, REALM_CODE)).limit(1);
  if (realm === undefined) {
    throw new Error('test realm is missing');
  }
  const token = suffix();
  const account = await insertAccount(db, {
    username: `asset_${token}`.slice(0, 24),
    usernameNormalized: `asset_${token}`.slice(0, 24),
    passwordHash: PASSWORD_HASH,
  });
  const level = options.level ?? 1;
  const stats = combatStatsFor(classId, level);
  const character = await insertCharacterWithItems(
    db,
    {
      accountId: account.id,
      realmId: realm.id,
      name: `A${token}`.slice(0, 12),
      nameNormalized: `a${token}`.slice(0, 12).toLowerCase(),
      classId,
      level,
      exp: options.exp ?? 0,
      hp: options.hp ?? stats.maxHp,
      maxHp: stats.maxHp,
      mp: options.mp ?? stats.maxMp,
      maxMp: stats.maxMp,
      mapId: 'starter_wilds',
      x: 7_500,
      y: 15_500,
      facing: 2,
    },
    STARTER_KIT[classId],
    options.gold ?? 0,
  );
  return character;
}

async function inventoryItem(
  db: Database,
  characterId: string,
  templateId: string,
): Promise<{ id: string; slotIndex: number | null; quantity: number }> {
  const rows = await db
    .select()
    .from(itemInstances)
    .where(eq(itemInstances.characterId, characterId));
  const row = rows.find(
    (entry) => entry.templateId === templateId && entry.container === 'inventory',
  );
  if (row === undefined) {
    throw new Error(`no inventory item "${templateId}"`);
  }
  return { id: row.id, slotIndex: row.slotIndex, quantity: row.quantity };
}

/** Seeds a spendable honour balance together with its opening ledger row. */
async function seedHonor(
  db: Database,
  characterId: string,
  amount: number,
  createdAt: Date,
): Promise<void> {
  await db.update(characters).set({ honor: amount }).where(eq(characters.id, characterId));
  await db.insert(currencyLedger).values({
    characterId,
    currencyType: 'honor',
    delta: amount,
    balanceAfter: amount,
    reason: 'test_setup',
    referenceId: 'test',
    idempotencyKey: `honor_test:${randomUUID()}`,
    createdAt,
  });
}

async function ownerDrops(service: AssetService, mapId = 'starter_wilds') {
  const drops = await service.loadOpenDrops(mapId);
  return drops;
}

describe.runIf(databaseUrl !== undefined)('AssetService with PostgreSQL', () => {
  let handle: DatabaseHandle;
  let db: Database;
  let service: AssetService;
  let clock: Date;

  beforeAll(async () => {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Refusing to run database-mutating tests with NODE_ENV=production');
    }
    handle = createDatabase(requireDatabaseUrl(), { max: 10 });
    db = handle.db;
    await db
      .insert(realms)
      .values({ code: REALM_CODE, name: '经典一区', status: 'active' })
      .onConflictDoNothing({ target: realms.code });
    // Start ahead of real time. The test database is shared with game-server
    // integration tests whose rooms purge expired drops on a real clock; a
    // fixture dated in the past would be deleted before this file can assert
    // on it (TD-QA-10).
    clock = new Date(Date.now() + 24 * 60 * 60 * 1_000);
    service = new AssetService(db, { now: () => clock, rng: () => 0 });
  });

  afterAll(async () => {
    await handle?.close();
  });

  it('grants kill rewards once and writes wallet plus ledger atomically', async () => {
    const character = await createCharacter(db, 'warrior');
    const reference = `test-kill-${randomUUID()}`;

    const outcome = await service.grantKillReward({
      characterId: character.id,
      mapId: 'starter_wilds',
      reference,
      monsterTemplateId: 'wild_slime',
      x: 7_500,
      y: 15_500,
    });
    expect(outcome).not.toBeNull();
    expect(outcome?.expGained).toBe(12);
    expect(outcome?.goldGained).toBe(2);
    expect(outcome?.leveledUp).toBe(false);
    expect(outcome?.snapshot.exp).toBe(12);
    expect(outcome?.snapshot.gold).toBe(2);
    expect(outcome?.drops.map((drop) => drop.templateId).sort()).toEqual([
      'enhance_stone',
      'slime_gel',
      'small_hp_potion',
    ]);

    const repeat = await service.grantKillReward({
      characterId: character.id,
      mapId: 'starter_wilds',
      reference,
      monsterTemplateId: 'wild_slime',
      x: 7_500,
      y: 15_500,
    });
    expect(repeat).toBeNull();

    const loaded = await service.loadAssets(character.id);
    expect(loaded.snapshot.exp).toBe(12);
    expect(loaded.snapshot.gold).toBe(2);

    const ledger = await db
      .select()
      .from(currencyLedger)
      .where(eq(currencyLedger.characterId, character.id));
    expect(ledger).toHaveLength(1);
    expect(ledger[0]?.delta).toBe(2);
    expect(ledger[0]?.balanceAfter).toBe(2);
    expect(ledger[0]?.idempotencyKey).toBe(`kill:${reference}:gold`);
  });

  it('creates contested boss drops without an owner and locks them for a minute', async () => {
    const character = await createCharacter(db, 'warrior', { level: 12, gold: 0 });
    const killedAt = new Date(clock);
    const outcome = await service.grantKillReward({
      characterId: character.id,
      mapId: 'ruined_fields',
      reference: `contested-${randomUUID()}`,
      monsterTemplateId: 'ashen_colossus',
      x: 30_500,
      y: 33_500,
    });
    expect(outcome).not.toBeNull();
    const heart = outcome?.drops.find((drop) => drop.templateId === 'colossus_heart');
    expect(heart).toMatchObject({
      ownerId: '',
      ownerExpiresAt: 0,
      pickupLockedUntil: killedAt.getTime() + 60_000,
    });
    const potion = outcome?.drops.find((drop) => drop.templateId === 'large_hp_potion');
    expect(potion?.ownerId).toBe(character.id);
    expect(potion?.pickupLockedUntil).toBe(0);

    await expect(
      service.pickup({
        characterId: character.id,
        commandId: randomUUID(),
        dropId: heart!.dropId,
        mapId: 'ruined_fields',
      }),
    ).rejects.toMatchObject({ code: 'DROP_LOCKED' });

    clock = new Date(clock.getTime() + 60_001);
    const picked = await service.pickup({
      characterId: character.id,
      commandId: randomUUID(),
      dropId: heart!.dropId,
      mapId: 'ruined_fields',
    });
    expect(picked.claimed?.templateId).toBe('colossus_heart');
    expect(picked.snapshot.items.some((item) => item.templateId === 'colossus_heart')).toBe(true);
  });

  it('levels up, refills vitals and recomputes max hp from the level', async () => {
    const character = await createCharacter(db, 'warrior', { exp: 25, hp: 40, mp: 10 });

    const outcome = await service.grantKillReward({
      characterId: character.id,
      mapId: 'starter_wilds',
      reference: `test-level-${randomUUID()}`,
      monsterTemplateId: 'wild_slime',
      x: 7_500,
      y: 15_500,
    });

    const levelTwo = combatStatsFor('warrior', 2);
    expect(outcome?.leveledUp).toBe(true);
    expect(outcome?.snapshot.level).toBe(2);
    expect(outcome?.snapshot.exp).toBe(7);
    expect(outcome?.snapshot.maxHp).toBe(levelTwo.maxHp);
    expect(outcome?.snapshot.hp).toBe(levelTwo.maxHp);
    expect(outcome?.stats.maxHp).toBe(levelTwo.maxHp);

    const [stored] = await db.select().from(characters).where(eq(characters.id, character.id));
    expect(stored?.level).toBe(2);
    expect(stored?.hp).toBe(levelTwo.maxHp);
  });

  it('deducts the content death share once per death id (ADR-031)', async () => {
    const character = await createCharacter(db, 'warrior', { level: 12, exp: 300 });
    const deathId = randomUUID();

    const outcome = await service.applyDeathPenalty({ characterId: character.id, deathId });
    expect(outcome?.xpLost).toBe(30);
    expect(outcome?.protectedByLevel).toBe(false);
    expect(outcome?.snapshot.level).toBe(12);
    expect(outcome?.snapshot.exp).toBe(270);

    expect(await service.applyDeathPenalty({ characterId: character.id, deathId })).toBeNull();

    const [stored] = await db.select().from(characters).where(eq(characters.id, character.id));
    expect(stored?.level).toBe(12);
    expect(stored?.exp).toBe(270);
    const commands = await db
      .select()
      .from(assetCommands)
      .where(
        and(eq(assetCommands.characterId, character.id), eq(assetCommands.kind, 'death_penalty')),
      );
    expect(commands).toHaveLength(1);
  });

  it('protects characters below the content threshold from a death cost', async () => {
    const character = await createCharacter(db, 'warrior', { level: 9, exp: 120 });

    const outcome = await service.applyDeathPenalty({
      characterId: character.id,
      deathId: randomUUID(),
    });
    expect(outcome?.xpLost).toBe(0);
    expect(outcome?.protectedByLevel).toBe(true);
    expect(outcome?.snapshot.exp).toBe(120);

    const [stored] = await db.select().from(characters).where(eq(characters.id, character.id));
    expect(stored?.exp).toBe(120);
  });

  it('keeps releases without a rules section death-free', async () => {
    const legacyContent = { ...DEFAULT_CONTENT_BUNDLE };
    delete legacyContent.rules;
    const legacy = new AssetService(db, { now: () => clock, rng: () => 0, content: legacyContent });
    const character = await createCharacter(db, 'warrior', { level: 12, exp: 300 });

    expect(
      await legacy.applyDeathPenalty({ characterId: character.id, deathId: randomUUID() }),
    ).toBeNull();
    const [stored] = await db.select().from(characters).where(eq(characters.id, character.id));
    expect(stored?.exp).toBe(300);
  });

  it('persists equipment-adjusted maxima after a kill (TD-DATA-01)', async () => {
    const character = await createCharacter(db, 'warrior', {
      level: 3,
      exp: 0,
    });
    const [armor] = await db
      .insert(itemInstances)
      .values({
        templateId: 'leather_armor',
        characterId: character.id,
        container: 'inventory',
        slotIndex: 20,
        quantity: 1,
      })
      .returning();
    expect(armor).toBeDefined();

    await service.equip({
      characterId: character.id,
      commandId: randomUUID(),
      itemId: armor!.id,
    });

    const outcome = await service.grantKillReward({
      characterId: character.id,
      mapId: 'starter_wilds',
      reference: `test-geared-${randomUUID()}`,
      monsterTemplateId: 'wild_slime',
      x: 7_500,
      y: 15_500,
    });
    const expectedMaxHp = combatStatsFor('warrior', 3).maxHp + 15;
    expect(outcome?.snapshot.maxHp).toBe(expectedMaxHp);
    expect(outcome?.stats.maxHp).toBe(expectedMaxHp);

    const [stored] = await db.select().from(characters).where(eq(characters.id, character.id));
    expect(stored?.maxHp).toBe(expectedMaxHp);
    expect(stored?.hp).toBeLessThanOrEqual(expectedMaxHp);
  });

  it('purges expired unclaimed drops and archives claimed history (TD-DATA-02)', async () => {
    const character = await createCharacter(db, 'warrior');
    const reference = `test-purge-${randomUUID()}`;
    const outcome = await service.grantKillReward({
      characterId: character.id,
      mapId: 'starter_wilds',
      reference,
      monsterTemplateId: 'wild_slime',
      x: 7_500,
      y: 15_500,
    });
    const drops = outcome?.drops ?? [];
    expect(drops.length).toBeGreaterThan(0);

    // Claim one drop, leave the rest on the ground, then pass the expiry and
    // the claimed-history retention window in one jump.
    const claimed = drops[0]!;
    await service.pickup({
      characterId: character.id,
      commandId: randomUUID(),
      dropId: claimed.dropId,
      mapId: 'starter_wilds',
    });
    clock = new Date(clock.getTime() + LOOT_EXPIRY_MS + 8 * 24 * 60 * 60 * 1_000);

    const result = await service.purgeExpiredDrops({ mapId: 'starter_wilds' });
    expect(result.removedUnclaimed).toBeGreaterThanOrEqual(drops.length - 1);
    expect(result.archivedClaimed).toBeGreaterThanOrEqual(1);

    const remainingInstances = await db
      .select()
      .from(itemInstances)
      .where(
        inArray(
          itemInstances.id,
          drops.filter((drop) => drop.dropId !== claimed.dropId).map((drop) => drop.itemId),
        ),
      );
    expect(remainingInstances).toHaveLength(0);

    const claimedInstance = await db
      .select()
      .from(itemInstances)
      .where(eq(itemInstances.id, claimed.itemId));
    expect(claimedInstance[0]?.container).toBe('inventory');

    const remainingDrops = await db
      .select()
      .from(worldDrops)
      .where(
        inArray(
          worldDrops.id,
          drops.map((drop) => drop.dropId),
        ),
      );
    expect(remainingDrops).toHaveLength(0);
  });

  it('reserves drops for the killer, then lets another player claim them', async () => {
    const killer = await createCharacter(db, 'warrior');
    const other = await createCharacter(db, 'warrior');
    const reference = `test-owner-${randomUUID()}`;
    const outcome = await service.grantKillReward({
      characterId: killer.id,
      mapId: 'starter_wilds',
      reference,
      monsterTemplateId: 'wild_slime',
      x: 7_500,
      y: 15_500,
    });
    const drop = outcome?.drops[0];
    expect(drop).toBeDefined();

    await expect(
      service.pickup({
        characterId: other.id,
        commandId: randomUUID(),
        dropId: drop!.dropId,
        mapId: 'starter_wilds',
      }),
    ).rejects.toMatchObject({ code: 'NOT_OWNER' } satisfies Partial<AssetError>);

    clock = new Date(clock.getTime() + 31_000);
    const claimed = await service.pickup({
      characterId: other.id,
      commandId: randomUUID(),
      dropId: drop!.dropId,
      mapId: 'starter_wilds',
    });
    expect(claimed.deduplicated).toBe(false);
    expect(claimed.claimed?.claimerId).toBe(other.id);
    expect(claimed.snapshot.items.some((item) => item.templateId === drop!.templateId)).toBe(true);
  });

  it('settles concurrent pickups of one drop exactly once', async () => {
    const first = await createCharacter(db, 'warrior');
    const second = await createCharacter(db, 'warrior');
    const reference = `test-race-${randomUUID()}`;
    const outcome = await service.grantKillReward({
      characterId: first.id,
      mapId: 'starter_wilds',
      reference,
      monsterTemplateId: 'wild_slime',
      x: 7_500,
      y: 15_500,
    });
    const drop = outcome?.drops[0];
    clock = new Date(clock.getTime() + 31_000);

    const results = await Promise.allSettled([
      service.pickup({
        characterId: first.id,
        commandId: randomUUID(),
        dropId: drop!.dropId,
        mapId: 'starter_wilds',
      }),
      service.pickup({
        characterId: second.id,
        commandId: randomUUID(),
        dropId: drop!.dropId,
        mapId: 'starter_wilds',
      }),
    ]);

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const reason = (rejected[0] as PromiseRejectedResult).reason as AssetError;
    expect(reason).toBeInstanceOf(AssetError);
    expect(['ALREADY_CLAIMED', 'ITEM_NOT_FOUND']).toContain(reason.code);
  });

  it('keeps a drop on the ground when the bag is full', async () => {
    const character = await createCharacter(db, 'warrior');
    const reference = `test-full-${randomUUID()}`;
    const outcome = await service.grantKillReward({
      characterId: character.id,
      mapId: 'starter_wilds',
      reference,
      monsterTemplateId: 'wild_slime',
      x: 7_500,
      y: 15_500,
    });
    const drop = outcome?.drops.find((entry) => entry.templateId === 'slime_gel');
    expect(drop).toBeDefined();

    const fillers = Array.from({ length: INVENTORY_CAPACITY }, (_, index) => ({
      templateId: 'wolf_pelt',
      characterId: character.id,
      container: 'inventory' as const,
      slotIndex: index,
      quantity: 1,
    }));
    await db.delete(itemInstances).where(eq(itemInstances.characterId, character.id));
    await db.insert(itemInstances).values(fillers);

    await expect(
      service.pickup({
        characterId: character.id,
        commandId: randomUUID(),
        dropId: drop!.dropId,
        mapId: 'starter_wilds',
      }),
    ).rejects.toMatchObject({ code: 'INVENTORY_FULL' } satisfies Partial<AssetError>);

    const open = await ownerDrops(service);
    expect(open.some((entry) => entry.dropId === drop!.dropId)).toBe(true);
  });

  it('equips, swaps and enforces class and level rules with committed stats', async () => {
    const warrior = await createCharacter(db, 'warrior');
    const sword = await inventoryItem(db, warrior.id, 'warrior_sword');

    const equipped = await service.equip({
      characterId: warrior.id,
      commandId: randomUUID(),
      itemId: sword.id,
    });
    expect(equipped.snapshot.equipment.weapon?.itemId).toBe(sword.id);
    expect(equipped.snapshot.attack).toBe(combatStatsFor('warrior', 1).attack + 6);
    expect(equipped.snapshot.items.some((item) => item.itemId === sword.id)).toBe(false);

    const [secondSword] = await db
      .insert(itemInstances)
      .values({
        templateId: 'warrior_sword',
        characterId: warrior.id,
        container: 'inventory',
        slotIndex: 10,
        quantity: 1,
      })
      .returning();
    const swapped = await service.equip({
      characterId: warrior.id,
      commandId: randomUUID(),
      itemId: secondSword!.id,
    });
    expect(swapped.snapshot.equipment.weapon?.itemId).toBe(secondSword!.id);
    expect(swapped.snapshot.items.find((item) => item.itemId === sword.id)?.slotIndex).toBe(
      secondSword!.slotIndex,
    );

    const mage = await createCharacter(db, 'mage');
    const [wrongClass] = await db
      .insert(itemInstances)
      .values({
        templateId: 'warrior_sword',
        characterId: mage.id,
        container: 'inventory',
        slotIndex: 10,
        quantity: 1,
      })
      .returning();
    await expect(
      service.equip({ characterId: mage.id, commandId: randomUUID(), itemId: wrongClass!.id }),
    ).rejects.toMatchObject({ code: 'CLASS_RESTRICTED' } satisfies Partial<AssetError>);

    const [heavyArmor] = await db
      .insert(itemInstances)
      .values({
        templateId: 'leather_armor',
        characterId: mage.id,
        container: 'inventory',
        slotIndex: 11,
        quantity: 1,
      })
      .returning();
    await expect(
      service.equip({ characterId: mage.id, commandId: randomUUID(), itemId: heavyArmor!.id }),
    ).rejects.toMatchObject({ code: 'LEVEL_TOO_LOW' } satisfies Partial<AssetError>);

    const unequipped = await service.unequip({
      characterId: warrior.id,
      commandId: randomUUID(),
      slot: 'weapon',
    });
    expect(unequipped.snapshot.equipment.weapon).toBeNull();
    expect(unequipped.snapshot.items.some((item) => item.itemId === secondSword!.id)).toBe(true);
  });

  it('scopes asset idempotency keys to the character (TD-DATA-06)', async () => {
    const first = await createCharacter(db, 'warrior');
    const second = await createCharacter(db, 'warrior');
    const firstSword = await inventoryItem(db, first.id, 'warrior_sword');
    const secondSword = await inventoryItem(db, second.id, 'warrior_sword');
    const sharedCommandId = randomUUID();

    const firstOutcome = await service.equip({
      characterId: first.id,
      commandId: sharedCommandId,
      itemId: firstSword.id,
    });
    const secondOutcome = await service.equip({
      characterId: second.id,
      commandId: sharedCommandId,
      itemId: secondSword.id,
    });

    expect(firstOutcome.deduplicated).toBe(false);
    expect(secondOutcome.deduplicated).toBe(false);
    expect(firstOutcome.snapshot.equipment.weapon?.itemId).toBe(firstSword.id);
    expect(secondOutcome.snapshot.equipment.weapon?.itemId).toBe(secondSword.id);
  });

  it('upgrades equipment with gold and stones in one idempotent transaction (ADR-054)', async () => {
    const warrior = await createCharacter(db, 'warrior', { gold: 2_000 });
    const sword = await inventoryItem(db, warrior.id, 'warrior_sword');
    await db.insert(itemInstances).values({
      templateId: 'enhance_stone',
      characterId: warrior.id,
      container: 'inventory',
      slotIndex: 12,
      quantity: 3,
    });

    const commandId = randomUUID();
    const first = await service.enhance({
      characterId: warrior.id,
      commandId,
      itemId: sword.id,
    });
    expect(first.deduplicated).toBe(false);
    expect(first.enhancement).toMatchObject({
      itemId: sword.id,
      templateId: 'warrior_sword',
      name: '铁剑',
      level: 1,
      maxLevel: 5,
      goldSpent: 80,
      materialTemplateId: 'enhance_stone',
      materialSpent: 1,
    });
    expect(first.snapshot.gold).toBe(1_920);
    expect(first.snapshot.items.find((item) => item.templateId === 'enhance_stone')?.quantity).toBe(
      2,
    );
    const upgraded = first.snapshot.items.find((item) => item.itemId === sword.id);
    expect(upgraded?.enhancementLevel).toBe(1);
    expect(upgraded?.attackBonus).toBe(7);
    expect(first.snapshot.enhancement?.maxLevel).toBe(5);

    const ledger = await db
      .select()
      .from(currencyLedger)
      .where(
        and(eq(currencyLedger.characterId, warrior.id), eq(currencyLedger.reason, 'enhancement')),
      );
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ delta: -80, balanceAfter: 1_920 });

    const replay = await service.enhance({
      characterId: warrior.id,
      commandId,
      itemId: sword.id,
    });
    expect(replay.deduplicated).toBe(true);
    expect(replay.enhancement).toBeNull();
    expect(replay.snapshot.gold).toBe(1_920);
    expect(
      replay.snapshot.items.find((item) => item.templateId === 'enhance_stone')?.quantity,
    ).toBe(2);

    const second = await service.enhance({
      characterId: warrior.id,
      commandId: randomUUID(),
      itemId: sword.id,
    });
    expect(second.enhancement?.level).toBe(2);
    expect(second.snapshot.gold).toBe(1_720);
    expect(
      second.snapshot.items.find((item) => item.templateId === 'enhance_stone'),
    ).toBeUndefined();
    expect(second.snapshot.items.find((item) => item.itemId === sword.id)?.attackBonus).toBe(8);

    // The third step needs three stones; the rejected attempt must not keep
    // the 450 gold it would have spent.
    await expect(
      service.enhance({ characterId: warrior.id, commandId: randomUUID(), itemId: sword.id }),
    ).rejects.toMatchObject({
      code: 'ENHANCEMENT_MATERIALS_MISSING',
    } satisfies Partial<AssetError>);
    const afterReject = await service.loadAssets(warrior.id);
    expect(afterReject.snapshot.gold).toBe(1_720);
    expect(
      afterReject.snapshot.items.find((item) => item.itemId === sword.id)?.enhancementLevel,
    ).toBe(2);
  });

  it('rejects upgrades without gold, without a rule, at the cap, or of non-equipment', async () => {
    const poor = await createCharacter(db, 'warrior', { gold: 10 });
    const poorSword = await inventoryItem(db, poor.id, 'warrior_sword');
    await db.insert(itemInstances).values({
      templateId: 'enhance_stone',
      characterId: poor.id,
      container: 'inventory',
      slotIndex: 12,
      quantity: 5,
    });
    await expect(
      service.enhance({ characterId: poor.id, commandId: randomUUID(), itemId: poorSword.id }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_GOLD' } satisfies Partial<AssetError>);

    const rich = await createCharacter(db, 'warrior', { gold: 10_000 });
    const potion = await inventoryItem(db, rich.id, 'small_hp_potion');
    await expect(
      service.enhance({ characterId: rich.id, commandId: randomUUID(), itemId: potion.id }),
    ).rejects.toMatchObject({ code: 'ITEM_NOT_ENHANCEABLE' } satisfies Partial<AssetError>);

    const [maxedSword] = await db
      .insert(itemInstances)
      .values({
        templateId: 'warrior_sword',
        characterId: rich.id,
        container: 'inventory',
        slotIndex: 14,
        quantity: 1,
        enhancementLevel: 5,
      })
      .returning();
    await db.insert(itemInstances).values({
      templateId: 'enhance_stone',
      characterId: rich.id,
      container: 'inventory',
      slotIndex: 15,
      quantity: 10,
    });
    await expect(
      service.enhance({ characterId: rich.id, commandId: randomUUID(), itemId: maxedSword!.id }),
    ).rejects.toMatchObject({ code: 'ENHANCEMENT_MAXED' } satisfies Partial<AssetError>);

    const withoutUpgrades = new AssetService(db, {
      now: () => clock,
      rng: () => 0,
      content: { ...DEFAULT_CONTENT_BUNDLE, rules: {} },
    });
    await expect(
      withoutUpgrades.enhance({
        characterId: rich.id,
        commandId: randomUUID(),
        itemId: maxedSword!.id,
      }),
    ).rejects.toMatchObject({ code: 'ENHANCEMENT_UNAVAILABLE' } satisfies Partial<AssetError>);
  });

  it('applies an upgrade to equipped gear and raises the committed stats', async () => {
    const warrior = await createCharacter(db, 'warrior', { gold: 500 });
    const sword = await inventoryItem(db, warrior.id, 'warrior_sword');
    const equipped = await service.equip({
      characterId: warrior.id,
      commandId: randomUUID(),
      itemId: sword.id,
    });
    const attackBefore = equipped.snapshot.attack;
    await db.insert(itemInstances).values({
      templateId: 'enhance_stone',
      characterId: warrior.id,
      container: 'inventory',
      slotIndex: 12,
      quantity: 1,
    });

    const outcome = await service.enhance({
      characterId: warrior.id,
      commandId: randomUUID(),
      itemId: sword.id,
    });
    expect(outcome.snapshot.equipment.weapon?.enhancementLevel).toBe(1);
    expect(outcome.snapshot.attack).toBe(attackBefore + 1);
    expect(outcome.snapshot.items.some((item) => item.itemId === sword.id)).toBe(false);
  });

  it('refuses to unequip into a full bag', async () => {
    const warrior = await createCharacter(db, 'warrior');
    const sword = await inventoryItem(db, warrior.id, 'warrior_sword');
    await service.equip({ characterId: warrior.id, commandId: randomUUID(), itemId: sword.id });

    const rows = await db
      .select()
      .from(itemInstances)
      .where(eq(itemInstances.characterId, warrior.id));
    const used = new Set(rows.map((row) => row.slotIndex));
    const fillers = Array.from({ length: INVENTORY_CAPACITY }, (_, index) => index)
      .filter((slot) => !used.has(slot))
      .map((slot) => ({
        templateId: 'wolf_pelt',
        characterId: warrior.id,
        container: 'inventory' as const,
        slotIndex: slot,
        quantity: 1,
      }));
    await db.insert(itemInstances).values(fillers);

    await expect(
      service.unequip({
        characterId: warrior.id,
        commandId: randomUUID(),
        slot: 'weapon',
      }),
    ).rejects.toMatchObject({ code: 'INVENTORY_FULL' } satisfies Partial<AssetError>);
  });

  it('consumes a potion idempotently and persists the healed vitals', async () => {
    const warrior = await createCharacter(db, 'warrior', { hp: 40, mp: 0 });
    const potion = await inventoryItem(db, warrior.id, 'small_hp_potion');
    const commandId = randomUUID();

    const used = await service.use({
      characterId: warrior.id,
      commandId,
      itemId: potion.id,
      vitals: { hp: 40, mp: 0 },
    });
    expect(used.vitals).toEqual({ hp: 80, mp: 0 });
    expect(used.snapshot.hp).toBe(80);
    const remaining = used.snapshot.items.find((item) => item.itemId === potion.id);
    expect(remaining?.quantity).toBe(2);

    const repeat = await service.use({
      characterId: warrior.id,
      commandId,
      itemId: potion.id,
      vitals: { hp: 40, mp: 0 },
    });
    expect(repeat.deduplicated).toBe(true);
    expect(repeat.snapshot.items.find((item) => item.itemId === potion.id)?.quantity).toBe(2);

    const [stored] = await db.select().from(characters).where(eq(characters.id, warrior.id));
    expect(stored?.hp).toBe(80);
  });

  it('refuses a potion at full health and an item that is not consumable', async () => {
    const warrior = await createCharacter(db, 'warrior');
    const potion = await inventoryItem(db, warrior.id, 'small_hp_potion');
    const armor = requireItem('cloth_armor');
    const [armorRow] = await db
      .insert(itemInstances)
      .values({
        templateId: armor.id,
        characterId: warrior.id,
        container: 'inventory',
        slotIndex: 10,
        quantity: 1,
      })
      .returning();

    await expect(
      service.use({
        characterId: warrior.id,
        commandId: randomUUID(),
        itemId: potion.id,
        vitals: { hp: combatStatsFor('warrior', 1).maxHp, mp: 30 },
      }),
    ).rejects.toMatchObject({ code: 'ITEM_NOT_USABLE' } satisfies Partial<AssetError>);

    await expect(
      service.use({
        characterId: warrior.id,
        commandId: randomUUID(),
        itemId: armorRow!.id,
        vitals: { hp: 50, mp: 30 },
      }),
    ).rejects.toMatchObject({ code: 'ITEM_NOT_USABLE' } satisfies Partial<AssetError>);
  });

  it('reloads the committed bag, equipment and progress for a relogin', async () => {
    const warrior = await createCharacter(db, 'warrior');
    const sword = await inventoryItem(db, warrior.id, 'warrior_sword');
    await service.equip({ characterId: warrior.id, commandId: randomUUID(), itemId: sword.id });
    const reference = `test-relogin-${randomUUID()}`;
    await service.grantKillReward({
      characterId: warrior.id,
      mapId: 'starter_wilds',
      reference,
      monsterTemplateId: 'wild_slime',
      x: 7_500,
      y: 15_500,
    });

    const reloaded = await new AssetService(handle.db).loadAssets(warrior.id);
    expect(reloaded.snapshot.equipment.weapon?.templateId).toBe('warrior_sword');
    expect(reloaded.snapshot.gold).toBeGreaterThan(0);
    expect(reloaded.snapshot.exp).toBe(12);
    expect(reloaded.snapshot.items.length).toBeGreaterThan(0);
    expect(reloaded.stats.attack).toBe(combatStatsFor('warrior', 1).attack + 6);
  });

  it('uses the injected content release for stats, loot and item names', async () => {
    const bundle = JSON.parse(JSON.stringify(DEFAULT_CONTENT_BUNDLE)) as ContentBundle;
    const slimeLoot = bundle.lootTables['wild_slime'];
    const gel = bundle.items['slime_gel'];
    expect(slimeLoot).toBeDefined();
    expect(gel).toBeDefined();
    if (slimeLoot === undefined || gel === undefined) {
      return;
    }
    slimeLoot.exp = 999;
    gel.name = '训练凝胶';
    bundle.classes.mage.baseMaxMp = 200;
    const themed = new AssetService(db, { now: () => clock, rng: () => 0, content: bundle });
    const character = await createCharacter(db, 'mage');

    const loaded = await themed.loadAssets(character.id);
    expect(loaded.snapshot.maxMp).toBe(200);

    const outcome = await themed.grantKillReward({
      characterId: character.id,
      mapId: 'starter_wilds',
      reference: `test-content-${randomUUID()}`,
      monsterTemplateId: 'wild_slime',
      x: 7_500,
      y: 15_500,
    });
    expect(outcome?.expGained).toBe(999);
    expect(outcome?.drops.map((drop) => drop.displayName)).toContain('训练凝胶');
  });

  it('buys from the merchant with wallet and ledger committed once', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 100 });
    const commandId = randomUUID();

    const outcome = await service.buy({
      characterId: character.id,
      commandId,
      merchantId: 'town_merchant',
      templateId: 'small_hp_potion',
      quantity: 2,
    });
    expect(outcome.purchased).toEqual({
      templateId: 'small_hp_potion',
      quantity: 2,
      unitPrice: 15,
      totalCost: 30,
      currency: 'gold',
    });
    expect(outcome.snapshot.gold).toBe(70);

    const ledgerRows = await db
      .select()
      .from(currencyLedger)
      .where(
        and(
          eq(currencyLedger.characterId, character.id),
          eq(currencyLedger.reason, 'shop_purchase'),
        ),
      );
    expect(ledgerRows).toHaveLength(1);
    expect(ledgerRows[0]?.delta).toBe(-30);
    expect(ledgerRows[0]?.balanceAfter).toBe(70);

    const replay = await service.buy({
      characterId: character.id,
      commandId,
      merchantId: 'town_merchant',
      templateId: 'small_hp_potion',
      quantity: 2,
    });
    expect(replay.deduplicated).toBe(true);
    expect(replay.snapshot.gold).toBe(70);
    expect(
      await db
        .select()
        .from(currencyLedger)
        .where(
          and(
            eq(currencyLedger.characterId, character.id),
            eq(currencyLedger.reason, 'shop_purchase'),
          ),
        ),
    ).toHaveLength(1);
  });

  it('rejects purchases the character cannot afford without side effects', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 10 });
    await expect(
      service.buy({
        characterId: character.id,
        commandId: randomUUID(),
        merchantId: 'town_merchant',
        templateId: 'small_hp_potion',
        quantity: 1,
      }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_GOLD' } satisfies Partial<AssetError>);

    const loaded = await service.loadAssets(character.id);
    expect(loaded.snapshot.gold).toBe(10);
    expect(
      await db
        .select()
        .from(currencyLedger)
        .where(
          and(
            eq(currencyLedger.characterId, character.id),
            eq(currencyLedger.reason, 'shop_purchase'),
          ),
        ),
    ).toHaveLength(0);
  });

  it('rolls a purchase back when the bag is full', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 100 });
    await db.delete(itemInstances).where(eq(itemInstances.characterId, character.id));
    await db.insert(itemInstances).values(
      Array.from({ length: INVENTORY_CAPACITY }, (_, slot) => ({
        templateId: 'wolf_pelt',
        characterId: character.id,
        container: 'inventory' as const,
        slotIndex: slot,
        quantity: 1,
      })),
    );

    await expect(
      service.buy({
        characterId: character.id,
        commandId: randomUUID(),
        merchantId: 'town_merchant',
        templateId: 'small_hp_potion',
        quantity: 1,
      }),
    ).rejects.toMatchObject({ code: 'INVENTORY_FULL' } satisfies Partial<AssetError>);

    const loaded = await service.loadAssets(character.id);
    expect(loaded.snapshot.gold).toBe(100);
  });

  it('never lets concurrent purchases overdraw the wallet', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 20 });
    const buy = () =>
      service.buy({
        characterId: character.id,
        commandId: randomUUID(),
        merchantId: 'town_merchant',
        templateId: 'small_hp_potion',
        quantity: 1,
      });
    const results = await Promise.allSettled([buy(), buy()]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected');
    expect(rejected?.status === 'rejected' ? rejected.reason : null).toMatchObject({
      code: 'INSUFFICIENT_GOLD',
    });

    const loaded = await service.loadAssets(character.id);
    expect(loaded.snapshot.gold).toBe(5);
  });

  it('sells a stack partially and then clears it', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 0 });
    const potion = await inventoryItem(db, character.id, 'small_hp_potion');
    expect(potion.quantity).toBeGreaterThanOrEqual(2);

    const partial = await service.sell({
      characterId: character.id,
      commandId: randomUUID(),
      merchantId: 'town_merchant',
      itemId: potion.id,
      quantity: 1,
    });
    expect(partial.sold?.totalValue).toBe(5);
    expect(partial.snapshot.gold).toBe(5);

    const rest = await service.sell({
      characterId: character.id,
      commandId: randomUUID(),
      merchantId: 'town_merchant',
      itemId: potion.id,
      quantity: potion.quantity - 1,
    });
    expect(rest.sold?.quantity).toBe(potion.quantity - 1);
    expect(rest.snapshot.gold).toBe(5 * potion.quantity);
    const rows = await db.select().from(itemInstances).where(eq(itemInstances.id, potion.id));
    expect(rows).toHaveLength(0);

    const ledgerRows = await db
      .select()
      .from(currencyLedger)
      .where(
        and(eq(currencyLedger.characterId, character.id), eq(currencyLedger.reason, 'shop_sale')),
      );
    expect(ledgerRows).toHaveLength(2);
    expect(ledgerRows.reduce((sum, row) => sum + row.delta, 0)).toBe(5 * potion.quantity);
  });

  it('refuses to buy what the merchant does not stock or sell', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 500 });
    await expect(
      service.buy({
        characterId: character.id,
        commandId: randomUUID(),
        merchantId: 'town_merchant',
        templateId: 'slime_gel',
        quantity: 1,
      }),
    ).rejects.toMatchObject({ code: 'NOT_SOLD_HERE' } satisfies Partial<AssetError>);
    await expect(
      service.buy({
        characterId: character.id,
        commandId: randomUUID(),
        merchantId: 'town_merchant',
        templateId: 'cloth_armor',
        quantity: 2,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_QUANTITY' } satisfies Partial<AssetError>);
    await expect(
      service.buy({
        characterId: character.id,
        commandId: randomUUID(),
        merchantId: 'town_merchant',
        templateId: 'small_hp_potion',
        quantity: 21,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_QUANTITY' } satisfies Partial<AssetError>);
  });

  it('refuses to sell equipped, foreign or price-less items', async () => {
    const warrior = await createCharacter(db, 'warrior', { gold: 0 });
    const sword = await inventoryItem(db, warrior.id, 'warrior_sword');
    await service.equip({ characterId: warrior.id, commandId: randomUUID(), itemId: sword.id });
    await expect(
      service.sell({
        characterId: warrior.id,
        commandId: randomUUID(),
        merchantId: 'town_merchant',
        itemId: sword.id,
        quantity: 1,
      }),
    ).rejects.toMatchObject({ code: 'ITEM_NOT_FOUND' } satisfies Partial<AssetError>);

    const other = await createCharacter(db, 'warrior', { gold: 0 });
    const otherPotion = await inventoryItem(db, other.id, 'small_hp_potion');
    await expect(
      service.sell({
        characterId: warrior.id,
        commandId: randomUUID(),
        merchantId: 'town_merchant',
        itemId: otherPotion.id,
        quantity: 1,
      }),
    ).rejects.toMatchObject({ code: 'ITEM_NOT_FOUND' } satisfies Partial<AssetError>);

    const bundle = JSON.parse(JSON.stringify(DEFAULT_CONTENT_BUNDLE)) as ContentBundle;
    const gel = bundle.items['slime_gel'];
    expect(gel).toBeDefined();
    if (gel === undefined) {
      return;
    }
    gel.sellPrice = 0;
    const noSale = new AssetService(db, { now: () => clock, rng: () => 0, content: bundle });
    await db.delete(itemInstances).where(eq(itemInstances.characterId, warrior.id));
    const [item] = await db
      .insert(itemInstances)
      .values({
        templateId: 'slime_gel',
        characterId: warrior.id,
        container: 'inventory',
        slotIndex: 0,
        quantity: 3,
      })
      .returning();
    await expect(
      noSale.sell({
        characterId: warrior.id,
        commandId: randomUUID(),
        merchantId: 'town_merchant',
        itemId: item!.id,
        quantity: 1,
      }),
    ).rejects.toMatchObject({ code: 'CANNOT_SELL' } satisfies Partial<AssetError>);
  });

  it('keeps buy and sell ledger idempotency independent for one command id', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 100 });
    const commandId = randomUUID();
    const bought = await service.buy({
      characterId: character.id,
      commandId,
      merchantId: 'town_merchant',
      templateId: 'small_hp_potion',
      quantity: 1,
    });
    const potion = bought.snapshot.items.find((item) => item.templateId === 'small_hp_potion');
    expect(potion).toBeDefined();

    // The same UUID is claimed once per kind, so the sell must still settle.
    const sold = await service.sell({
      characterId: character.id,
      commandId,
      merchantId: 'town_merchant',
      itemId: potion!.itemId,
      quantity: 1,
    });
    expect(sold.sold?.quantity).toBe(1);
    expect(sold.snapshot.gold).toBe(90);
  });

  it('enforces class restrictions on priced items', async () => {
    const bundle = JSON.parse(JSON.stringify(DEFAULT_CONTENT_BUNDLE)) as ContentBundle;
    const sword = bundle.items['warrior_sword'];
    expect(sword).toBeDefined();
    if (sword === undefined) {
      return;
    }
    sword.buyPrice = 100;
    const themed = new AssetService(db, { now: () => clock, rng: () => 0, content: bundle });
    const mage = await createCharacter(db, 'mage', { gold: 100 });
    await expect(
      themed.buy({
        characterId: mage.id,
        commandId: randomUUID(),
        merchantId: 'town_merchant',
        templateId: 'warrior_sword',
        quantity: 1,
      }),
    ).rejects.toMatchObject({ code: 'CLASS_RESTRICTED' } satisfies Partial<AssetError>);

    const warrior = await createCharacter(db, 'warrior', { gold: 100 });
    const bought = await themed.buy({
      characterId: warrior.id,
      commandId: randomUUID(),
      merchantId: 'town_merchant',
      templateId: 'warrior_sword',
      quantity: 1,
    });
    expect(bought.purchased?.templateId).toBe('warrior_sword');
    expect(bought.snapshot.gold).toBe(0);
  });

  it('lets only one concurrent full-stack sale win', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 0 });
    const potion = await inventoryItem(db, character.id, 'small_hp_potion');
    const sellAll = () =>
      service.sell({
        characterId: character.id,
        commandId: randomUUID(),
        merchantId: 'town_merchant',
        itemId: potion.id,
        quantity: potion.quantity,
      });
    const results = await Promise.allSettled([sellAll(), sellAll()]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected');
    expect(rejected?.status === 'rejected' ? rejected.reason : null).toMatchObject({
      code: 'ITEM_NOT_FOUND',
    });

    const loaded = await service.loadAssets(character.id);
    expect(loaded.snapshot.gold).toBe(5 * potion.quantity);
  });

  it('replays a duplicate sell without crediting twice', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 0 });
    const potion = await inventoryItem(db, character.id, 'small_hp_potion');
    const commandId = randomUUID();
    const first = await service.sell({
      characterId: character.id,
      commandId,
      merchantId: 'town_merchant',
      itemId: potion.id,
      quantity: 1,
    });
    const replay = await service.sell({
      characterId: character.id,
      commandId,
      merchantId: 'town_merchant',
      itemId: potion.id,
      quantity: 1,
    });
    expect(replay.deduplicated).toBe(true);
    expect(replay.snapshot.gold).toBe(first.snapshot.gold);
    expect(
      await db
        .select()
        .from(currencyLedger)
        .where(
          and(eq(currencyLedger.characterId, character.id), eq(currencyLedger.reason, 'shop_sale')),
        ),
    ).toHaveLength(1);
  });

  it('accepts a quest only when the level and prerequisite allow it', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 0 });
    const commandId = randomUUID();
    const accepted = await service.acceptQuest({
      characterId: character.id,
      commandId,
      questId: 'quest_slime_cleanup',
    });
    expect(accepted.deduplicated).toBe(false);
    expect(accepted.record).toEqual({
      questId: 'quest_slime_cleanup',
      periodKey: '',
      status: 'active',
      progress: 0,
    });

    const replay = await service.acceptQuest({
      characterId: character.id,
      commandId,
      questId: 'quest_slime_cleanup',
    });
    expect(replay.deduplicated).toBe(true);
    expect(replay.record.status).toBe('active');

    await expect(
      service.acceptQuest({
        characterId: character.id,
        commandId: randomUUID(),
        questId: 'quest_wolf_patrol',
      }),
    ).rejects.toMatchObject({ code: 'QUEST_UNAVAILABLE' });
  });

  it('advances kill objectives inside the kill reward transaction', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 0 });
    await service.acceptQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_slime_cleanup',
    });

    const kill = (reference: string) =>
      service.grantKillReward({
        characterId: character.id,
        mapId: 'starter_wilds',
        reference,
        monsterTemplateId: 'wild_slime',
        x: 7_500,
        y: 15_500,
      });

    const firstReference = `quest-kill-${randomUUID()}`;
    const first = await kill(firstReference);
    expect(first?.questUpdates).toHaveLength(1);
    expect(first?.questUpdates[0]?.record).toMatchObject({ progress: 1, status: 'active' });
    expect(first?.questUpdates[0]?.completedNow).toBe(false);

    const duplicate = await kill(firstReference);
    expect(duplicate).toBeNull();

    const wrongMonster = await service.grantKillReward({
      characterId: character.id,
      mapId: 'starter_wilds',
      reference: `quest-kill-${randomUUID()}`,
      monsterTemplateId: 'forest_wolf',
      x: 7_500,
      y: 15_500,
    });
    expect(wrongMonster?.questUpdates).toEqual([]);

    await kill(`quest-kill-${randomUUID()}`);
    const last = await kill(`quest-kill-${randomUUID()}`);
    expect(last?.questUpdates[0]).toMatchObject({
      record: { progress: 3, status: 'completed' },
      completedNow: true,
    });

    const records = await service.loadQuestRecords(character.id);
    expect(records).toEqual([
      { questId: 'quest_slime_cleanup', periodKey: '', status: 'completed', progress: 3 },
    ]);
  });

  it('records an arrival completion idempotently without paying early', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 0 });
    await service.acceptQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_town_east_gate',
    });

    const first = await service.completeReachQuest({
      characterId: character.id,
      questId: 'quest_town_east_gate',
    });
    expect(first.completedNow).toBe(true);
    expect(first.record).toEqual({
      questId: 'quest_town_east_gate',
      periodKey: '',
      status: 'completed',
      progress: 1,
    });
    const replay = await service.completeReachQuest({
      characterId: character.id,
      questId: 'quest_town_east_gate',
    });
    expect(replay.completedNow).toBe(false);
    expect(replay.record.status).toBe('completed');

    // Only an active arrival quest can be completed; a kill quest is rejected
    // before its record is touched.
    await expect(
      service.completeReachQuest({
        characterId: character.id,
        questId: 'quest_slime_cleanup',
      }),
    ).rejects.toMatchObject({ code: 'QUEST_UNAVAILABLE' });

    const before = await service.loadAssets(character.id);
    const claimed = await service.claimQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_town_east_gate',
    });
    expect(claimed.record.status).toBe('claimed');
    expect(claimed.expGained).toBe(15);
    expect(claimed.goldGained).toBe(5);
    expect(claimed.snapshot.gold).toBe(before.snapshot.gold + 5);
  });

  it('completes a daily arrival quest only in its own period', async () => {
    const character = await createCharacter(db, 'warrior', { level: 8, gold: 0 });
    let clock = new Date('2026-11-27T12:00:00.000Z'); // 20:00 at +08:00
    const daily = new AssetService(db, { now: () => clock, rng: () => 0 });

    const accepted = await daily.acceptQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_daily_ruins_patrol',
    });
    expect(accepted.record.periodKey).toBe('2026-11-27');

    const first = await daily.completeReachQuest({
      characterId: character.id,
      questId: 'quest_daily_ruins_patrol',
    });
    expect(first).toMatchObject({
      completedNow: true,
      record: { periodKey: '2026-11-27', status: 'completed', progress: 1 },
    });

    // The next realm day hides yesterday's row; a late observation cannot
    // complete or revive it.
    clock = new Date('2026-11-27T21:00:00.000Z');
    expect(await daily.loadQuestRecords(character.id)).toEqual([]);
    await expect(
      daily.completeReachQuest({
        characterId: character.id,
        questId: 'quest_daily_ruins_patrol',
      }),
    ).rejects.toMatchObject({ code: 'QUEST_NOT_ACTIVE' });

    const again = await daily.acceptQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_daily_ruins_patrol',
    });
    expect(again.record).toMatchObject({ periodKey: '2026-11-28', status: 'active', progress: 0 });
    const second = await daily.completeReachQuest({
      characterId: character.id,
      questId: 'quest_daily_ruins_patrol',
    });
    expect(second.completedNow).toBe(true);
    expect(second.record.periodKey).toBe('2026-11-28');
  });

  it('claims a completed quest with rewards committed exactly once', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 0 });
    await service.acceptQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_slime_cleanup',
    });
    for (let index = 0; index < 3; index += 1) {
      await service.grantKillReward({
        characterId: character.id,
        mapId: 'starter_wilds',
        reference: `quest-claim-${randomUUID()}`,
        monsterTemplateId: 'wild_slime',
        x: 7_500,
        y: 15_500,
      });
    }
    const before = await service.loadAssets(character.id);
    const potionsBefore = before.snapshot.items.find(
      (item) => item.templateId === 'small_hp_potion',
    );
    const commandId = randomUUID();
    const claimed = await service.claimQuest({
      characterId: character.id,
      commandId,
      questId: 'quest_slime_cleanup',
    });
    expect(claimed.deduplicated).toBe(false);
    expect(claimed.record.status).toBe('claimed');
    expect(claimed.expGained).toBe(60);
    expect(claimed.goldGained).toBe(20);
    expect(claimed.snapshot.gold).toBe(before.snapshot.gold + 20);
    const potionsAfter = claimed.snapshot.items.find(
      (item) => item.templateId === 'small_hp_potion',
    );
    expect(potionsAfter?.quantity).toBe((potionsBefore?.quantity ?? 0) + 1);

    const ledger = await db
      .select()
      .from(currencyLedger)
      .where(
        and(
          eq(currencyLedger.characterId, character.id),
          eq(currencyLedger.reason, 'quest_reward'),
        ),
      );
    expect(ledger).toHaveLength(1);
    expect(ledger[0]?.delta).toBe(20);
    expect(ledger[0]?.referenceId).toBe('quest_slime_cleanup');

    const replay = await service.claimQuest({
      characterId: character.id,
      commandId,
      questId: 'quest_slime_cleanup',
    });
    expect(replay.deduplicated).toBe(true);
    expect(replay.snapshot.gold).toBe(claimed.snapshot.gold);

    await expect(
      service.claimQuest({
        characterId: character.id,
        commandId: randomUUID(),
        questId: 'quest_slime_cleanup',
      }),
    ).rejects.toMatchObject({ code: 'QUEST_ALREADY_CLAIMED' });
  });

  it('refuses to claim an unfinished quest without spending the command', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 0 });
    await service.acceptQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_slime_cleanup',
    });
    const commandId = randomUUID();
    await expect(
      service.claimQuest({
        characterId: character.id,
        commandId,
        questId: 'quest_slime_cleanup',
      }),
    ).rejects.toMatchObject({ code: 'QUEST_NOT_COMPLETE' });

    // The failed transaction rolled back its idempotency row, so the same
    // command id still works after the objective is completed.
    for (let index = 0; index < 3; index += 1) {
      await service.grantKillReward({
        characterId: character.id,
        mapId: 'starter_wilds',
        reference: `quest-retry-${randomUUID()}`,
        monsterTemplateId: 'wild_slime',
        x: 7_500,
        y: 15_500,
      });
    }
    const claimed = await service.claimQuest({
      characterId: character.id,
      commandId,
      questId: 'quest_slime_cleanup',
    });
    expect(claimed.record.status).toBe('claimed');
  });

  it('turns in a collect quest by consuming bag items exactly once', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 0 });
    const before = await service.loadAssets(character.id);
    const potionsBefore =
      before.snapshot.items.find((item) => item.templateId === 'small_hp_potion')?.quantity ?? 0;
    expect(potionsBefore).toBeGreaterThanOrEqual(1);

    await service.acceptQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_supply_delivery',
    });
    const commandId = randomUUID();
    const claimed = await service.claimQuest({
      characterId: character.id,
      commandId,
      questId: 'quest_supply_delivery',
    });
    expect(claimed.deduplicated).toBe(false);
    expect(claimed.record.status).toBe('claimed');
    expect(claimed.record.progress).toBe(1);
    expect(claimed.expGained).toBe(20);
    expect(claimed.goldGained).toBe(15);
    expect(claimed.snapshot.gold).toBe(15);
    expect(
      claimed.snapshot.items.find((item) => item.templateId === 'small_hp_potion')?.quantity ?? 0,
    ).toBe(potionsBefore - 1);

    const replay = await service.claimQuest({
      characterId: character.id,
      commandId,
      questId: 'quest_supply_delivery',
    });
    expect(replay.deduplicated).toBe(true);
    expect(
      replay.snapshot.items.find((item) => item.templateId === 'small_hp_potion')?.quantity ?? 0,
    ).toBe(potionsBefore - 1);

    await expect(
      service.claimQuest({
        characterId: character.id,
        commandId: randomUUID(),
        questId: 'quest_supply_delivery',
      }),
    ).rejects.toMatchObject({ code: 'QUEST_ALREADY_CLAIMED' });

    const ledger = await db
      .select()
      .from(currencyLedger)
      .where(
        and(
          eq(currencyLedger.characterId, character.id),
          eq(currencyLedger.reason, 'quest_reward'),
        ),
      );
    expect(ledger).toHaveLength(1);
    expect(ledger[0]?.delta).toBe(15);
    expect(ledger[0]?.referenceId).toBe('quest_supply_delivery');
  });

  it('refuses a collect turn-in when the bag no longer holds the items', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 0 });
    await db
      .delete(itemInstances)
      .where(
        and(eq(itemInstances.characterId, character.id), eq(itemInstances.container, 'inventory')),
      );
    await service.acceptQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_supply_delivery',
    });
    const commandId = randomUUID();
    await expect(
      service.claimQuest({
        characterId: character.id,
        commandId,
        questId: 'quest_supply_delivery',
      }),
    ).rejects.toMatchObject({ code: 'QUEST_ITEMS_MISSING' });

    const records = await service.loadQuestRecords(character.id);
    expect(records).toEqual([
      { questId: 'quest_supply_delivery', periodKey: '', status: 'active', progress: 0 },
    ]);
    const ledger = await db
      .select()
      .from(currencyLedger)
      .where(
        and(
          eq(currencyLedger.characterId, character.id),
          eq(currencyLedger.reason, 'quest_reward'),
        ),
      );
    expect(ledger).toHaveLength(0);

    // The rejected transaction released the command id, so the same command can
    // complete the turn-in once the item is in the bag.
    await db.insert(itemInstances).values({
      templateId: 'small_hp_potion',
      characterId: character.id,
      container: 'inventory',
      slotIndex: 0,
      quantity: 1,
    });
    const claimed = await service.claimQuest({
      characterId: character.id,
      commandId,
      questId: 'quest_supply_delivery',
    });
    expect(claimed.record.status).toBe('claimed');
  });

  it('consumes a multi-item collect quest across bag stacks', async () => {
    const character = await createCharacter(db, 'mage', { level: 8, gold: 0 });
    await db
      .delete(itemInstances)
      .where(
        and(eq(itemInstances.characterId, character.id), eq(itemInstances.container, 'inventory')),
      );
    await db.insert(itemInstances).values([
      {
        templateId: 'spider_leg',
        characterId: character.id,
        container: 'inventory',
        slotIndex: 0,
        quantity: 2,
      },
      {
        templateId: 'spider_leg',
        characterId: character.id,
        container: 'inventory',
        slotIndex: 1,
        quantity: 4,
      },
    ]);

    await service.acceptQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_daily_ruins_stock',
    });
    const claimed = await service.claimQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_daily_ruins_stock',
    });
    expect(claimed.record.status).toBe('claimed');
    expect(claimed.record.progress).toBe(3);
    const legs = claimed.snapshot.items.filter((item) => item.templateId === 'spider_leg');
    expect(legs).toHaveLength(1);
    expect(legs[0]?.quantity).toBe(3);
  });

  it('completes the ten-step main chain with every step paid once', async () => {
    // A high-level character isolates the chain itself from levelling: every
    // step must still accept, advance and pay out with the shipped content.
    const character = await createCharacter(db, 'warrior', { level: 12, gold: 0 });
    const chain = [
      { questId: 'quest_slime_cleanup', monsterId: 'wild_slime', count: 3, mapId: 'starter_wilds' },
      { questId: 'quest_wolf_patrol', monsterId: 'forest_wolf', count: 3, mapId: 'starter_wilds' },
      { questId: 'quest_spider_nest', monsterId: 'venom_spider', count: 4, mapId: 'starter_wilds' },
      { questId: 'quest_stone_guard', monsterId: 'stone_guard', count: 2, mapId: 'starter_wilds' },
      { questId: 'quest_alpha_wolf', monsterId: 'alpha_wolf', count: 1, mapId: 'starter_wilds' },
      {
        questId: 'quest_ruins_bones',
        monsterId: 'skeleton_warrior',
        count: 5,
        mapId: 'ruined_fields',
      },
      {
        questId: 'quest_ruins_corruption',
        monsterId: 'corrupt_warlock',
        count: 4,
        mapId: 'ruined_fields',
      },
      {
        questId: 'quest_ruins_gargoyle',
        monsterId: 'ruin_gargoyle',
        count: 1,
        mapId: 'ruined_fields',
      },
      {
        questId: 'quest_ruins_purge',
        monsterId: 'skeleton_warrior',
        count: 8,
        mapId: 'ruined_fields',
      },
      {
        questId: 'quest_ruins_colossus',
        monsterId: 'ashen_colossus',
        count: 1,
        mapId: 'ruined_fields',
      },
    ] as const;

    for (const step of chain) {
      const accepted = await service.acceptQuest({
        characterId: character.id,
        commandId: randomUUID(),
        questId: step.questId,
      });
      expect(accepted.record).toMatchObject({ questId: step.questId, progress: 0 });

      for (let index = 0; index < step.count; index += 1) {
        await service.grantKillReward({
          characterId: character.id,
          mapId: step.mapId,
          reference: `chain-kill-${step.questId}-${randomUUID()}`,
          monsterTemplateId: step.monsterId,
          x: 7_500,
          y: 15_500,
        });
      }

      const record = (await service.loadQuestRecords(character.id)).find(
        (entry) => entry.questId === step.questId,
      );
      expect(record).toMatchObject({ status: 'completed', progress: step.count });

      const claimed = await service.claimQuest({
        characterId: character.id,
        commandId: randomUUID(),
        questId: step.questId,
      });
      expect(claimed.deduplicated).toBe(false);
      expect(claimed.record.status).toBe('claimed');
    }

    const claimedRows = (await service.loadQuestRecords(character.id)).filter(
      (record) => record.status === 'claimed',
    );
    expect(claimedRows).toHaveLength(chain.length);
    const ledger = await db
      .select()
      .from(currencyLedger)
      .where(
        and(
          eq(currencyLedger.characterId, character.id),
          eq(currencyLedger.reason, 'quest_reward'),
        ),
      );
    expect(ledger).toHaveLength(chain.length);
  });

  it('resets a daily quest at the realm hour and keeps periods isolated', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 0 });
    let dailyClock = new Date('2026-11-27T12:00:00.000Z'); // 20:00 at +08:00
    const daily = new AssetService(db, { now: () => dailyClock, rng: () => 0 });

    const accepted = await daily.acceptQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_daily_slime_cleanup',
    });
    expect(accepted.record).toMatchObject({
      questId: 'quest_daily_slime_cleanup',
      periodKey: '2026-11-27',
      status: 'active',
      progress: 0,
    });

    await expect(
      daily.acceptQuest({
        characterId: character.id,
        commandId: randomUUID(),
        questId: 'quest_daily_slime_cleanup',
      }),
    ).rejects.toMatchObject({ code: 'QUEST_UNAVAILABLE' });

    for (let index = 0; index < 5; index += 1) {
      await daily.grantKillReward({
        characterId: character.id,
        mapId: 'starter_wilds',
        reference: `daily-kill-${randomUUID()}`,
        monsterTemplateId: 'wild_slime',
        x: 7_500,
        y: 15_500,
      });
    }
    expect(await daily.loadQuestRecords(character.id)).toEqual([
      {
        questId: 'quest_daily_slime_cleanup',
        periodKey: '2026-11-27',
        status: 'completed',
        progress: 5,
      },
    ]);

    const claimed = await daily.claimQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_daily_slime_cleanup',
    });
    expect(claimed.goldGained).toBe(15);
    await expect(
      daily.claimQuest({
        characterId: character.id,
        commandId: randomUUID(),
        questId: 'quest_daily_slime_cleanup',
      }),
    ).rejects.toMatchObject({ code: 'QUEST_ALREADY_CLAIMED' });

    // 21:00Z is the 05:00 +08:00 reset: yesterday's row disappears from play.
    dailyClock = new Date('2026-11-27T21:00:00.000Z');
    expect(await daily.loadQuestRecords(character.id)).toEqual([]);

    const again = await daily.acceptQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_daily_slime_cleanup',
    });
    expect(again.record).toMatchObject({ periodKey: '2026-11-28', progress: 0 });

    await daily.grantKillReward({
      characterId: character.id,
      mapId: 'starter_wilds',
      reference: `daily-kill-${randomUUID()}`,
      monsterTemplateId: 'wild_slime',
      x: 7_500,
      y: 15_500,
    });
    expect(await daily.loadQuestRecords(character.id)).toEqual([
      {
        questId: 'quest_daily_slime_cleanup',
        periodKey: '2026-11-28',
        status: 'active',
        progress: 1,
      },
    ]);
  });

  it('rolls the claim back when the reward cannot fit in the bag', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 0 });
    await db
      .delete(itemInstances)
      .where(
        and(eq(itemInstances.characterId, character.id), eq(itemInstances.container, 'inventory')),
      );
    await db.insert(itemInstances).values(
      Array.from({ length: INVENTORY_CAPACITY }, (_, slotIndex) => ({
        templateId: 'cloth_armor',
        characterId: character.id,
        container: 'inventory' as const,
        slotIndex,
        quantity: 1,
      })),
    );
    await service.acceptQuest({
      characterId: character.id,
      commandId: randomUUID(),
      questId: 'quest_slime_cleanup',
    });
    for (let index = 0; index < 3; index += 1) {
      await service.grantKillReward({
        characterId: character.id,
        mapId: 'starter_wilds',
        reference: `quest-full-${randomUUID()}`,
        monsterTemplateId: 'wild_slime',
        x: 7_500,
        y: 15_500,
      });
    }
    const before = await service.loadAssets(character.id);
    await expect(
      service.claimQuest({
        characterId: character.id,
        commandId: randomUUID(),
        questId: 'quest_slime_cleanup',
      }),
    ).rejects.toMatchObject({ code: 'INVENTORY_FULL' });

    const after = await service.loadAssets(character.id);
    expect(after.snapshot.gold).toBe(before.snapshot.gold);
    const records = await service.loadQuestRecords(character.id);
    expect(records[0]?.status).toBe('completed');
    expect(
      await db
        .select()
        .from(currencyLedger)
        .where(
          and(
            eq(currencyLedger.characterId, character.id),
            eq(currencyLedger.reason, 'quest_reward'),
          ),
        ),
    ).toHaveLength(0);
  });

  it('serializes concurrent kill rewards on one character', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 0 });
    const reward = () =>
      service.grantKillReward({
        characterId: character.id,
        mapId: 'starter_wilds',
        reference: `test-concurrent-kill-${randomUUID()}`,
        monsterTemplateId: 'wild_slime',
        x: 7_500,
        y: 15_500,
      });
    const outcomes = await Promise.all([reward(), reward()]);
    expect(outcomes[0]).not.toBeNull();
    expect(outcomes[1]).not.toBeNull();

    const loaded = await service.loadAssets(character.id);
    const expectedGold = (outcomes[0]?.goldGained ?? 0) + (outcomes[1]?.goldGained ?? 0);
    expect(loaded.snapshot.gold).toBe(expectedGold);
    expect(
      await db
        .select()
        .from(currencyLedger)
        .where(
          and(
            eq(currencyLedger.characterId, character.id),
            eq(currencyLedger.reason, 'monster_kill'),
          ),
        ),
    ).toHaveLength(2);
  });

  it('shares kill experience with a party member exactly once per kill', async () => {
    const killer = await createCharacter(db, 'warrior', { level: 3 });
    const mate = await createCharacter(db, 'mage', { level: 3 });
    const reference = `test-party-${randomUUID()}`;
    const input = {
      characterId: mate.id,
      reference,
      monsterTemplateId: 'wild_slime',
      sharePermille: 500,
    };

    const first = await service.grantPartyKillExperience(input);
    expect(first?.expGained).toBe(6);
    expect(first?.snapshot.exp).toBe(6);
    expect(first?.leveledUp).toBe(false);
    expect(await service.grantPartyKillExperience(input)).toBeNull();

    const [mateRow] = await db.select().from(characters).where(eq(characters.id, mate.id));
    expect(mateRow?.exp).toBe(6);
    const [killerRow] = await db.select().from(characters).where(eq(characters.id, killer.id));
    expect(killerRow?.exp).toBe(0);
    expect(
      await db
        .select()
        .from(assetCommands)
        .where(
          and(eq(assetCommands.characterId, mate.id), eq(assetCommands.kind, 'party_kill_reward')),
        ),
    ).toHaveLength(1);
  });

  it('levels a member up and refills vitals when the share crosses the threshold', async () => {
    const mate = await createCharacter(db, 'warrior', { level: 1, exp: 27, hp: 1 });
    const outcome = await service.grantPartyKillExperience({
      characterId: mate.id,
      reference: `test-party-level-${randomUUID()}`,
      monsterTemplateId: 'wild_slime',
      sharePermille: 500,
    });
    expect(outcome?.leveledUp).toBe(true);
    expect(outcome?.snapshot.level).toBe(2);
    expect(outcome?.snapshot.exp).toBe(3);
    expect(outcome?.snapshot.hp).toBe(outcome?.snapshot.maxHp);
  });

  it('pays nothing when the configured share rounds to zero', async () => {
    const mate = await createCharacter(db, 'taoist', { level: 2 });
    const outcome = await service.grantPartyKillExperience({
      characterId: mate.id,
      reference: `test-party-zero-${randomUUID()}`,
      monsterTemplateId: 'wild_slime',
      sharePermille: 0,
    });
    expect(outcome).toBeNull();
    expect(
      await db.select().from(assetCommands).where(eq(assetCommands.characterId, mate.id)),
    ).toHaveLength(0);
  });

  it('credits the assisting member with one kill quest step per shared kill', async () => {
    const mate = await createCharacter(db, 'taoist', { level: 2 });
    await service.acceptQuest({
      characterId: mate.id,
      commandId: randomUUID(),
      questId: 'quest_slime_cleanup',
    });
    const reference = `test-party-quest-${randomUUID()}`;
    const input = {
      characterId: mate.id,
      reference,
      monsterTemplateId: 'wild_slime',
      sharePermille: 500,
    };

    const first = await service.grantPartyKillExperience(input);
    expect(first?.expGained).toBe(6);
    expect(first?.questUpdates).toHaveLength(1);
    expect(first?.questUpdates[0]?.record).toMatchObject({
      questId: 'quest_slime_cleanup',
      progress: 1,
      status: 'active',
    });
    expect(first?.questUpdates[0]?.completedNow).toBe(false);

    // A retried share is deduplicated and must not advance the quest twice.
    expect(await service.grantPartyKillExperience(input)).toBeNull();
    const [row] = await db
      .select()
      .from(characterQuests)
      .where(
        and(
          eq(characterQuests.characterId, mate.id),
          eq(characterQuests.questId, 'quest_slime_cleanup'),
        ),
      );
    expect(row?.progress).toBe(1);

    // A different monster leaves the slime objective untouched.
    const other = await service.grantPartyKillExperience({
      ...input,
      reference: `test-party-quest-wolf-${randomUUID()}`,
      monsterTemplateId: 'forest_wolf',
    });
    expect(other?.questUpdates).toHaveLength(0);
    const [unchanged] = await db
      .select()
      .from(characterQuests)
      .where(
        and(
          eq(characterQuests.characterId, mate.id),
          eq(characterQuests.questId, 'quest_slime_cleanup'),
        ),
      );
    expect(unchanged?.progress).toBe(1);
  });

  it('lets a party member loot a kill inside the owner window', async () => {
    const killer = await createCharacter(db, 'warrior', { level: 3 });
    const member = await createCharacter(db, 'mage', { level: 3 });
    const stranger = await createCharacter(db, 'taoist', { level: 3 });
    const reward = await service.grantKillReward({
      characterId: killer.id,
      mapId: 'starter_wilds',
      reference: `test-party-loot-${randomUUID()}`,
      monsterTemplateId: 'wild_slime',
      x: 7_500,
      y: 15_500,
    });
    const drop = reward?.drops[0];
    expect(drop).toBeDefined();
    if (drop === undefined) {
      return;
    }

    await expect(
      service.pickup({
        characterId: stranger.id,
        commandId: randomUUID(),
        dropId: drop.dropId,
        mapId: 'starter_wilds',
      }),
    ).rejects.toMatchObject({ code: 'NOT_OWNER' });

    const claimed = await service.pickup({
      characterId: member.id,
      commandId: randomUUID(),
      dropId: drop.dropId,
      mapId: 'starter_wilds',
      partyMemberIds: [killer.id, member.id],
    });
    expect(claimed.deduplicated).toBe(false);
    expect(claimed.claimed?.claimerId).toBe(member.id);

    const assets = await service.loadAssets(member.id);
    expect(assets.snapshot.items.some((item) => item.templateId === 'slime_gel')).toBe(true);
  });

  it('releases the owner window to everyone after it expires', async () => {
    const killer = await createCharacter(db, 'warrior', { level: 3 });
    const stranger = await createCharacter(db, 'mage', { level: 3 });
    const reward = await service.grantKillReward({
      characterId: killer.id,
      mapId: 'starter_wilds',
      reference: `test-owner-window-${randomUUID()}`,
      monsterTemplateId: 'wild_slime',
      x: 7_500,
      y: 15_500,
    });
    const drop = reward?.drops[0];
    if (drop === undefined) {
      throw new Error('kill reward produced no drop');
    }

    clock = new Date(clock.getTime() + LOOT_OWNER_WINDOW_MS + 1_000);
    const claimed = await service.pickup({
      characterId: stranger.id,
      commandId: randomUUID(),
      dropId: drop.dropId,
      mapId: 'starter_wilds',
    });
    expect(claimed.claimed?.claimerId).toBe(stranger.id);
  });

  it('records a counted PvP kill once and pays content honour', async () => {
    const killer = await createCharacter(db, 'warrior', { level: 12 });
    const victim = await createCharacter(db, 'mage', { level: 11 });
    const deathId = randomUUID();
    const input = {
      killerCharacterId: killer.id,
      victimCharacterId: victim.id,
      deathId,
    };

    const outcome = await service.recordPvpKill(input);
    expect(outcome).toEqual({
      counted: true,
      honorBase: 10,
      honorGained: 10,
      honorSuppressed: false,
      killerKills: 1,
      killerHonor: 10,
      victimDeaths: 1,
    });
    expect(await service.recordPvpKill(input)).toBeNull();

    const [killerRow] = await db.select().from(characters).where(eq(characters.id, killer.id));
    const [victimRow] = await db.select().from(characters).where(eq(characters.id, victim.id));
    expect(killerRow).toMatchObject({ pvpKills: 1, pvpDeaths: 0, honor: 10, bossKills: 0 });
    expect(victimRow).toMatchObject({ pvpKills: 0, pvpDeaths: 1, honor: 0 });
  });

  it('withholds the kill and honour when the victim is far below the killer', async () => {
    const killer = await createCharacter(db, 'warrior', { level: 25 });
    const victim = await createCharacter(db, 'mage', { level: 5 });

    const outcome = await service.recordPvpKill({
      killerCharacterId: killer.id,
      victimCharacterId: victim.id,
      deathId: randomUUID(),
    });
    expect(outcome).toEqual({
      counted: false,
      honorBase: 0,
      honorGained: 0,
      honorSuppressed: false,
      killerKills: 0,
      killerHonor: 0,
      victimDeaths: 1,
    });

    const [killerRow] = await db.select().from(characters).where(eq(characters.id, killer.id));
    const [victimRow] = await db.select().from(characters).where(eq(characters.id, victim.id));
    expect(killerRow).toMatchObject({ pvpKills: 0, honor: 0 });
    expect(victimRow).toMatchObject({ pvpDeaths: 1 });
  });

  it('rejects a self kill without touching the character row', async () => {
    const character = await createCharacter(db, 'warrior', { level: 3 });
    await expect(
      service.recordPvpKill({
        killerCharacterId: character.id,
        victimCharacterId: character.id,
        deathId: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: 'INVALID_PAYLOAD' } satisfies Partial<AssetError>);

    const [row] = await db.select().from(characters).where(eq(characters.id, character.id));
    expect(row).toMatchObject({ pvpKills: 0, pvpDeaths: 0, honor: 0 });
  });

  it('credits boss kills to the reward owner exactly once', async () => {
    const character = await createCharacter(db, 'warrior', { level: 12 });
    const reference = `test-boss-kill-${randomUUID()}`;
    const input = {
      characterId: character.id,
      mapId: 'ruined_fields',
      reference,
      monsterTemplateId: 'ashen_colossus',
      x: 30_500,
      y: 33_500,
    };

    expect(await service.grantKillReward(input)).not.toBeNull();
    let [row] = await db.select().from(characters).where(eq(characters.id, character.id));
    expect(row?.bossKills).toBe(1);

    expect(await service.grantKillReward(input)).toBeNull();
    [row] = await db.select().from(characters).where(eq(characters.id, character.id));
    expect(row?.bossKills).toBe(1);

    // An ordinary kill never moves the boss counter.
    await service.grantKillReward({
      characterId: character.id,
      mapId: 'starter_wilds',
      reference: `test-normal-kill-${randomUUID()}`,
      monsterTemplateId: 'wild_slime',
      x: 7_500,
      y: 15_500,
    });
    [row] = await db.select().from(characters).where(eq(characters.id, character.id));
    expect(row?.bossKills).toBe(1);
  });

  it('diminishes honour for repeated same-victim kills and resets after the window', async () => {
    const original = new Date(clock);
    try {
      const killer = await createCharacter(db, 'warrior', { level: 12 });
      const victim = await createCharacter(db, 'mage', { level: 11 });
      const honors: number[] = [];
      for (let index = 0; index < 7; index += 1) {
        clock = new Date(clock.getTime() + 1_000);
        const outcome = await service.recordPvpKill({
          killerCharacterId: killer.id,
          victimCharacterId: victim.id,
          deathId: randomUUID(),
        });
        expect(outcome).not.toBeNull();
        honors.push(outcome?.honorGained ?? -1);
      }
      expect(honors).toEqual([10, 10, 10, 5, 5, 5, 0]);

      const events = await db
        .select()
        .from(pvpKillEvents)
        .where(eq(pvpKillEvents.killerId, killer.id));
      expect(events).toHaveLength(7);
      expect(events.reduce((sum, event) => sum + event.honorAwarded, 0)).toBe(45);

      // The rolling window starts again, so the next kill pays in full.
      clock = new Date(clock.getTime() + 31 * 60 * 1_000);
      const reset = await service.recordPvpKill({
        killerCharacterId: killer.id,
        victimCharacterId: victim.id,
        deathId: randomUUID(),
      });
      expect(reset).toMatchObject({
        counted: true,
        honorBase: 10,
        honorGained: 10,
        honorSuppressed: false,
      });

      const [row] = await db.select().from(characters).where(eq(characters.id, killer.id));
      expect(row?.honor).toBe(55);
      const ledger = await db
        .select()
        .from(currencyLedger)
        .where(
          and(eq(currencyLedger.characterId, killer.id), eq(currencyLedger.currencyType, 'honor')),
        );
      expect(ledger.reduce((sum, entry) => sum + entry.delta, 0)).toBe(55);
    } finally {
      clock = original;
    }
  });

  it('buys honour items with honour, writes the ledger and replays once', async () => {
    const character = await createCharacter(db, 'warrior', { level: 10 });
    await seedHonor(db, character.id, 60, clock);
    const commandId = randomUUID();
    const input = {
      characterId: character.id,
      commandId,
      merchantId: 'honor_keeper',
      templateId: 'honor_tonic',
      quantity: 2,
    };

    const outcome = await service.buy(input);
    expect(outcome.purchased).toEqual({
      templateId: 'honor_tonic',
      quantity: 2,
      unitPrice: 10,
      totalCost: 20,
      currency: 'honor',
    });
    expect(outcome.snapshot.honor).toBe(40);
    const item = await inventoryItem(db, character.id, 'honor_tonic');
    expect(item.quantity).toBe(2);

    const replay = await service.buy(input);
    expect(replay.deduplicated).toBe(true);
    expect(replay.purchased).toBeNull();
    expect(replay.snapshot.honor).toBe(40);

    const ledger = await db
      .select()
      .from(currencyLedger)
      .where(
        and(eq(currencyLedger.characterId, character.id), eq(currencyLedger.currencyType, 'honor')),
      );
    expect(ledger.map((entry) => entry.reason).sort()).toEqual(['honor_purchase', 'test_setup']);
    expect(ledger.reduce((sum, entry) => sum + entry.delta, 0)).toBe(40);
  });

  it('rejects honour purchases without enough honour or the required level', async () => {
    const poor = await createCharacter(db, 'warrior', { level: 10 });
    await expect(
      service.buy({
        characterId: poor.id,
        commandId: randomUUID(),
        merchantId: 'honor_keeper',
        templateId: 'honor_guard_armor',
        quantity: 1,
      }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_HONOR' } satisfies Partial<AssetError>);
    expect((await service.loadAssets(poor.id)).snapshot.honor).toBe(0);

    const lowLevel = await createCharacter(db, 'warrior', { level: 9 });
    await seedHonor(db, lowLevel.id, 400, clock);
    await expect(
      service.buy({
        characterId: lowLevel.id,
        commandId: randomUUID(),
        merchantId: 'honor_keeper',
        templateId: 'honor_guard_armor',
        quantity: 1,
      }),
    ).rejects.toMatchObject({ code: 'LEVEL_TOO_LOW' } satisfies Partial<AssetError>);
    expect((await service.loadAssets(lowLevel.id)).snapshot.honor).toBe(400);

    const mage = await createCharacter(db, 'mage', { level: 10 });
    await seedHonor(db, mage.id, 600, clock);
    await expect(
      service.buy({
        characterId: mage.id,
        commandId: randomUUID(),
        merchantId: 'honor_keeper',
        templateId: 'warrior_honor_blade',
        quantity: 1,
      }),
    ).rejects.toMatchObject({ code: 'CLASS_RESTRICTED' } satisfies Partial<AssetError>);
    expect((await service.loadAssets(mage.id)).snapshot.honor).toBe(600);
  });

  it('rolls an honour purchase back when the bag is full', async () => {
    const character = await createCharacter(db, 'warrior', { level: 10 });
    await seedHonor(db, character.id, 60, clock);
    await db.delete(itemInstances).where(eq(itemInstances.characterId, character.id));
    await db.insert(itemInstances).values(
      Array.from({ length: INVENTORY_CAPACITY }, (_, slot) => ({
        templateId: 'wolf_pelt',
        characterId: character.id,
        container: 'inventory' as const,
        slotIndex: slot,
        quantity: 1,
      })),
    );

    await expect(
      service.buy({
        characterId: character.id,
        commandId: randomUUID(),
        merchantId: 'honor_keeper',
        templateId: 'honor_tonic',
        quantity: 1,
      }),
    ).rejects.toMatchObject({ code: 'INVENTORY_FULL' } satisfies Partial<AssetError>);
    expect((await service.loadAssets(character.id)).snapshot.honor).toBe(60);
  });
});
