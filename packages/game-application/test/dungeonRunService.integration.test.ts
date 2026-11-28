import { randomUUID } from 'node:crypto';

import { DEFAULT_CONTENT_BUNDLE } from '@web-legend/game-domain';
import {
  characterDungeonEntries,
  createDatabase,
  currencyLedger,
  insertAccount,
  insertCharacterWithItems,
  realms,
  wallets,
  type Character,
  type CharacterClassId,
  type Database,
  type DatabaseHandle,
} from '@web-legend/persistence';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AssetService, DungeonDailyLimitError, DungeonRunService } from '../src/index';

const databaseUrl = process.env.DATABASE_URL;
const PASSWORD_HASH = 'alpha-three-dungeon-hash';
const REALM_CODE = 'classic-01';
const DUNGEON_MAP_ID = 'ashen_altar';
/** 2026-11-28 09:00 UTC is after the 05:00 +08:00 realm reset. */
const DAY_ONE = new Date('2026-11-28T09:00:00.000Z');
const DAY_TWO = new Date('2026-11-29T09:00:00.000Z');

let sequence = 0;

function suffix(): string {
  sequence += 1;
  return `${randomUUID().replace(/-/gu, '').slice(0, 6)}${sequence.toString(36)}`;
}

async function createCharacter(
  db: Database,
  classId: CharacterClassId = 'warrior',
): Promise<Character> {
  const [realm] = await db.select().from(realms).where(eq(realms.code, REALM_CODE)).limit(1);
  if (realm === undefined) {
    throw new Error('test realm is missing');
  }
  const token = suffix();
  const account = await insertAccount(db, {
    username: `dungeon_${token}`.slice(0, 24),
    usernameNormalized: `dungeon_${token}`.slice(0, 24),
    passwordHash: PASSWORD_HASH,
  });
  return insertCharacterWithItems(
    db,
    {
      accountId: account.id,
      realmId: realm.id,
      name: `D${token}`.slice(0, 12),
      nameNormalized: `d${token}`.slice(0, 12).toLowerCase(),
      classId,
      level: 1,
      exp: 0,
      hp: 80,
      maxHp: 80,
      mp: 20,
      maxMp: 20,
      mapId: 'starter_town',
      x: 2_500,
      y: 16_500,
      facing: 2,
    },
    [],
    0,
  );
}

async function usedEntries(db: Database, characterId: string): Promise<number> {
  const [row] = await db
    .select({ used: characterDungeonEntries.used })
    .from(characterDungeonEntries)
    .where(eq(characterDungeonEntries.characterId, characterId));
  return row?.used ?? 0;
}

describe.skipIf(databaseUrl === undefined)('DungeonRunService with PostgreSQL', () => {
  let handle: DatabaseHandle;
  let db: Database;

  beforeAll(async () => {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Refusing to run database-mutating tests with NODE_ENV=production');
    }
    handle = createDatabase(databaseUrl as string, { max: 10 });
    db = handle.db;
    await db
      .insert(realms)
      .values({ code: REALM_CODE, name: '经典一区', status: 'active' })
      .onConflictDoNothing({ target: realms.code });
  });

  afterAll(async () => {
    await handle.close();
  });

  function serviceAt(now: Date): DungeonRunService {
    return new DungeonRunService(db, DEFAULT_CONTENT_BUNDLE, { now: () => now });
  }

  it('charges one entry per member and reports the remaining budget', async () => {
    const alice = await createCharacter(db);
    const bob = await createCharacter(db, 'mage');
    const service = serviceAt(DAY_ONE);

    const before = await service.status(alice.id, DUNGEON_MAP_ID);
    expect(before).toEqual({
      dungeonMapId: DUNGEON_MAP_ID,
      dailyLimit: 3,
      used: 0,
      remaining: 3,
    });

    const remaining = await service.consume([alice.id, bob.id], DUNGEON_MAP_ID);
    expect(remaining.get(alice.id)).toBe(2);
    expect(remaining.get(bob.id)).toBe(2);
    expect(await usedEntries(db, alice.id)).toBe(1);
    expect(await usedEntries(db, bob.id)).toBe(1);

    const after = await service.status(alice.id, DUNGEON_MAP_ID);
    expect(after.remaining).toBe(2);
  });

  it('rolls the budget over with the realm day', async () => {
    const alice = await createCharacter(db);
    await serviceAt(DAY_ONE).consume([alice.id], DUNGEON_MAP_ID);
    await serviceAt(DAY_ONE).consume([alice.id], DUNGEON_MAP_ID);
    await serviceAt(DAY_ONE).consume([alice.id], DUNGEON_MAP_ID);
    expect(await serviceAt(DAY_ONE).status(alice.id, DUNGEON_MAP_ID)).toMatchObject({
      used: 3,
      remaining: 0,
    });

    const nextDay = await serviceAt(DAY_TWO).status(alice.id, DUNGEON_MAP_ID);
    expect(nextDay).toMatchObject({ used: 0, remaining: 3 });
    const remaining = await serviceAt(DAY_TWO).consume([alice.id], DUNGEON_MAP_ID);
    expect(remaining.get(alice.id)).toBe(2);
    // Yesterday's row is kept as period history, not overwritten.
    const rows = await db
      .select()
      .from(characterDungeonEntries)
      .where(eq(characterDungeonEntries.characterId, alice.id));
    expect(rows).toHaveLength(2);
  });

  it('rejects the whole party when any member is out of runs', async () => {
    const alice = await createCharacter(db);
    const bob = await createCharacter(db);
    const service = serviceAt(DAY_ONE);
    for (let run = 0; run < 3; run += 1) {
      await service.consume([bob.id], DUNGEON_MAP_ID);
    }
    expect(await usedEntries(db, bob.id)).toBe(3);

    await expect(service.consume([alice.id, bob.id], DUNGEON_MAP_ID)).rejects.toBeInstanceOf(
      DungeonDailyLimitError,
    );
    // Alice was charged in the transaction before Bob's row failed, so the
    // rollback is what keeps her budget intact.
    expect(await usedEntries(db, alice.id)).toBe(0);
    expect(await usedEntries(db, bob.id)).toBe(3);
  });

  it('treats a release without rules.dungeon as unlimited', async () => {
    const alice = await createCharacter(db);
    const rules = { ...DEFAULT_CONTENT_BUNDLE.rules };
    delete rules.dungeon;
    const service = new DungeonRunService(
      db,
      { ...DEFAULT_CONTENT_BUNDLE, rules },
      { now: () => DAY_ONE },
    );
    expect(await service.status(alice.id, DUNGEON_MAP_ID)).toMatchObject({ dailyLimit: 0 });
    const remaining = await service.consume([alice.id], DUNGEON_MAP_ID);
    expect(remaining.size).toBe(0);
    expect(await usedEntries(db, alice.id)).toBe(0);
  });

  it('pays the clear bonus once per instance and member', async () => {
    const alice = await createCharacter(db);
    const assets = new AssetService(db, { content: DEFAULT_CONTENT_BUNDLE });
    const instanceId = `dungeon-${suffix()}`;

    const first = await assets.grantDungeonClearReward({
      characterId: alice.id,
      instanceId,
    });
    expect(first).not.toBeNull();
    expect(first?.expGained).toBe(500);
    expect(first?.goldGained).toBe(120);
    expect(first?.snapshot.gold).toBe(120);

    const second = await assets.grantDungeonClearReward({
      characterId: alice.id,
      instanceId,
    });
    expect(second).toBeNull();

    const [wallet] = await db.select().from(wallets).where(eq(wallets.characterId, alice.id));
    expect(wallet?.balance).toBe(120);
    const ledger = await db
      .select()
      .from(currencyLedger)
      .where(
        and(eq(currencyLedger.characterId, alice.id), eq(currencyLedger.reason, 'dungeon_clear')),
      );
    expect(ledger).toHaveLength(1);
    expect(ledger[0]?.referenceId).toBe(instanceId);
    expect(ledger[0]?.delta).toBe(120);
  });
});
