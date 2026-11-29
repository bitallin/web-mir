import { randomUUID } from 'node:crypto';

import {
  characters,
  createDatabase,
  guildMembers,
  guilds,
  insertAccount,
  insertCharacter,
  realms,
  wallets,
  type CharacterClassId,
  type Database,
  type DatabaseHandle,
} from '@web-legend/persistence';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { RankingService } from '../src/index';

const databaseUrl = process.env.DATABASE_URL;
const REALM_CODE = 'ranking-test-a';
const OTHER_REALM_CODE = 'ranking-test-b';
const PASSWORD_HASH = 'ranking-test-hash';

function requireDatabaseUrl(): string {
  if (databaseUrl === undefined || databaseUrl.length === 0) {
    throw new Error('DATABASE_URL is required for ranking application integration tests');
  }
  return databaseUrl;
}

let sequence = 0;

function suffix(): string {
  sequence += 1;
  return `${randomUUID().replace(/-/gu, '').slice(0, 6)}${sequence.toString(36)}`;
}

async function realmIdOf(db: Database, code: string): Promise<string> {
  const [realm] = await db.select().from(realms).where(eq(realms.code, code)).limit(1);
  if (realm === undefined) {
    throw new Error(`test realm "${code}" is missing`);
  }
  return realm.id;
}

async function createCharacter(
  db: Database,
  realmId: string,
  name: string,
  level: number,
  exp: number,
  classId: CharacterClassId = 'warrior',
): Promise<string> {
  const token = suffix();
  const account = await insertAccount(db, {
    username: `rank_${token}`.slice(0, 24),
    usernameNormalized: `rank_${token}`.slice(0, 24),
    passwordHash: PASSWORD_HASH,
  });
  const character = await insertCharacter(db, {
    accountId: account.id,
    realmId,
    name,
    nameNormalized: name.toLowerCase(),
    classId,
    level,
    exp,
    hp: 100,
    maxHp: 100,
    mp: 30,
    maxMp: 30,
    mapId: 'starter_wilds',
    x: 7_500,
    y: 15_500,
    facing: 2,
  });
  return character.id;
}

async function insertGuild(
  db: Database,
  realmId: string,
  name: string,
  members: { characterId: string; leader: boolean }[],
): Promise<string> {
  const [guild] = await db
    .insert(guilds)
    .values({ realmId, name, nameNormalized: name.toLowerCase() })
    .returning();
  if (guild === undefined) {
    throw new Error('failed to insert test guild');
  }
  await db.insert(guildMembers).values(
    members.map((member) => ({
      guildId: guild.id,
      characterId: member.characterId,
      role: member.leader ? ('leader' as const) : ('member' as const),
    })),
  );
  return guild.id;
}

describe.runIf(databaseUrl !== undefined)('RankingService with PostgreSQL', () => {
  let handle: DatabaseHandle;
  let db: Database;
  let service: RankingService;
  let realmId: string;
  let otherRealmId: string;
  const ids = {
    alpha: '',
    beta: '',
    gamma: '',
    delta: '',
    outsider: '',
    guildless: '',
  };

  beforeAll(async () => {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Refusing to run database-mutating tests with NODE_ENV=production');
    }
    handle = createDatabase(requireDatabaseUrl(), { max: 5 });
    db = handle.db;
    await db
      .insert(realms)
      .values([
        { code: REALM_CODE, name: '排行测试一区', status: 'active' },
        { code: OTHER_REALM_CODE, name: '排行测试二区', status: 'active' },
      ])
      .onConflictDoNothing({ target: realms.code });
    realmId = await realmIdOf(db, REALM_CODE);
    otherRealmId = await realmIdOf(db, OTHER_REALM_CODE);

    const token = suffix();
    ids.alpha = await createCharacter(db, realmId, `Alpha${token}`, 10, 500, 'warrior');
    ids.beta = await createCharacter(db, realmId, `Beta${token}`, 10, 900, 'mage');
    ids.gamma = await createCharacter(db, realmId, `Gamma${token}`, 12, 0, 'taoist');
    ids.delta = await createCharacter(db, realmId, `Delta${token}`, 1, 0);
    ids.guildless = await createCharacter(db, realmId, `Lone${token}`, 3, 10);
    ids.outsider = await createCharacter(db, otherRealmId, `Outsider${token}`, 40, 9_000);

    await db.insert(wallets).values([
      { characterId: ids.alpha, balance: 1_000 },
      { characterId: ids.beta, balance: 700 },
      { characterId: ids.gamma, balance: 250 },
      { characterId: ids.delta, balance: 0 },
      { characterId: ids.outsider, balance: 50_000 },
    ]);

    await insertGuild(db, realmId, 'Ashen', [
      { characterId: ids.gamma, leader: true },
      { characterId: ids.alpha, leader: false },
    ]);
    await insertGuild(db, realmId, 'Ember', [
      { characterId: ids.beta, leader: true },
      { characterId: ids.delta, leader: false },
    ]);
    await insertGuild(db, otherRealmId, 'Elsewhere', [{ characterId: ids.outsider, leader: true }]);

    service = new RankingService(db);
  });

  afterAll(async () => {
    await handle.close();
  });

  it('orders the level board by level, experience, and excludes other realms', async () => {
    const board = await service.levelBoard(ids.delta);
    const names = board.entries.map((entry) => entry.playerId);
    expect(names.slice(0, 5)).toEqual([ids.gamma, ids.beta, ids.alpha, ids.guildless, ids.delta]);
    expect(names).not.toContain(ids.outsider);
    expect(board.entries.map((entry) => entry.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(board.self).toEqual({ rank: 5, value: 0 });

    const top = board.entries[0];
    expect(top?.level).toBe(12);
    expect(top?.guildName).toBe('Ashen');
  });

  it('ranks wealth from positive wallets and leaves an empty purse unranked', async () => {
    const board = await service.wealthBoard(ids.beta);
    expect(board.entries.map((entry) => entry.playerId)).toEqual([ids.alpha, ids.beta, ids.gamma]);
    expect(board.entries.map((entry) => entry.value)).toEqual([1_000, 700, 250]);
    expect(board.entries.map((entry) => entry.rank)).toEqual([1, 2, 3]);
    expect(board.entries.some((entry) => entry.playerId === ids.delta)).toBe(false);
    expect(board.entries.some((entry) => entry.playerId === ids.outsider)).toBe(false);
    expect(board.self).toEqual({ rank: 2, value: 700 });

    const broke = await service.wealthBoard(ids.delta);
    expect(broke.self).toBeNull();
  });

  it('ranks guilds by total member levels and reports the caller guild', async () => {
    const board = await service.guildBoard(ids.alpha);
    expect(board.entries.map((entry) => entry.name)).toEqual(['Ashen', 'Ember']);
    expect(board.entries[0]).toMatchObject({
      rank: 1,
      name: 'Ashen',
      memberCount: 2,
      totalLevel: 22,
    });
    expect(board.entries[0]?.leaderName.length).toBeGreaterThan(0);
    expect(board.entries[1]).toMatchObject({ rank: 2, name: 'Ember', totalLevel: 11 });
    expect(board.self).toMatchObject({ rank: 1, totalLevel: 22 });
    expect(board.self?.guildName).toBe('Ashen');

    const second = await service.guildBoard(ids.beta);
    expect(second.self).toMatchObject({ rank: 2, totalLevel: 11 });

    const guildless = await service.guildBoard(ids.guildless);
    expect(guildless.self).toBeNull();
    expect(guildless.entries.every((entry) => entry.name !== 'Elsewhere')).toBe(true);
  });

  it('orders the PvP board by counted kills and honour, with deaths as context', async () => {
    await db
      .update(characters)
      .set({ pvpKills: 3, pvpDeaths: 1, honor: 30 })
      .where(eq(characters.id, ids.gamma));
    await db
      .update(characters)
      .set({ pvpKills: 2, pvpDeaths: 2, honor: 20 })
      .where(eq(characters.id, ids.beta));
    // Same kills and honour as beta: the smaller id must win the tie.
    await db
      .update(characters)
      .set({ pvpKills: 2, pvpDeaths: 5, honor: 20 })
      .where(eq(characters.id, ids.delta));
    await db
      .update(characters)
      .set({ pvpKills: 1, pvpDeaths: 0, honor: 10 })
      .where(eq(characters.id, ids.alpha));
    await db
      .update(characters)
      .set({ pvpKills: 9, pvpDeaths: 0, honor: 90 })
      .where(eq(characters.id, ids.outsider));

    const board = await service.pvpBoard(ids.beta);
    expect(board.entries.map((entry) => entry.playerId)).toEqual([
      ids.gamma,
      ids.beta,
      ids.delta,
      ids.alpha,
    ]);
    expect(board.entries.map((entry) => entry.value)).toEqual([3, 2, 2, 1]);
    expect(board.entries[0]).toMatchObject({ rank: 1, deaths: 1, honor: 30, level: 12 });
    expect(board.self).toEqual({ rank: 2, value: 2, deaths: 2, honor: 20 });
    expect(board.entries.some((entry) => entry.playerId === ids.outsider)).toBe(false);

    const none = await service.pvpBoard(ids.guildless);
    expect(none.self).toBeNull();
  });

  it('orders the boss board by credited boss kills', async () => {
    await db.update(characters).set({ bossKills: 2 }).where(eq(characters.id, ids.gamma));
    await db.update(characters).set({ bossKills: 1 }).where(eq(characters.id, ids.beta));
    await db.update(characters).set({ bossKills: 7 }).where(eq(characters.id, ids.outsider));

    const board = await service.bossBoard(ids.beta);
    expect(board.entries.map((entry) => entry.playerId)).toEqual([ids.gamma, ids.beta]);
    expect(board.entries.map((entry) => entry.value)).toEqual([2, 1]);
    expect(board.self).toEqual({ rank: 2, value: 1 });

    const none = await service.bossBoard(ids.alpha);
    expect(none.self).toBeNull();
  });

  it('rejects a board request for an unknown character', async () => {
    await expect(service.levelBoard(randomUUID())).rejects.toMatchObject({
      name: 'SocialError',
      code: 'INVALID_SESSION',
    });
  });
});
