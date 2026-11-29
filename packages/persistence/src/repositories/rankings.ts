import { and, asc, count, desc, eq, gt, lt, or, sql } from 'drizzle-orm';

import type { DbExecutor } from '../client';
import { characters, guildMembers, guilds, wallets } from '../schema/index';

/**
 * Realm ranking reads (ADR-053). These are plain projections of committed rows:
 * no denormalised totals to keep in sync, and no writes on the ranking path.
 * Ordering always ends with the character id so ties rank deterministically and
 * the "ahead" counts match the list order exactly.
 */

export type RankingPlayerRow = {
  playerId: string;
  displayName: string;
  classId: string;
  level: number;
  value: number;
  guildName: string | null;
  /** PvP deaths; present on the PvP board only (ADR-058). */
  deaths?: number;
  /** PvP honour; present on the PvP board only (ADR-058). */
  honor?: number;
};

export type RankingGuildRow = {
  guildId: string;
  name: string;
  leaderName: string | null;
  memberCount: number;
  totalLevel: number;
};

export async function listLevelRanking(
  executor: DbExecutor,
  realmId: string,
  limit: number,
): Promise<RankingPlayerRow[]> {
  return executor
    .select({
      playerId: characters.id,
      displayName: characters.name,
      classId: characters.classId,
      level: characters.level,
      value: characters.exp,
      guildName: guilds.name,
    })
    .from(characters)
    .leftJoin(guildMembers, eq(guildMembers.characterId, characters.id))
    .leftJoin(guilds, eq(guilds.id, guildMembers.guildId))
    .where(eq(characters.realmId, realmId))
    .orderBy(desc(characters.level), desc(characters.exp), asc(characters.id))
    .limit(limit);
}

export async function countLevelRankingAhead(
  executor: DbExecutor,
  realmId: string,
  level: number,
  exp: number,
  playerId: string,
): Promise<number> {
  const [row] = await executor
    .select({ ahead: count() })
    .from(characters)
    .where(
      and(
        eq(characters.realmId, realmId),
        or(
          gt(characters.level, level),
          and(eq(characters.level, level), gt(characters.exp, exp)),
          and(eq(characters.level, level), eq(characters.exp, exp), lt(characters.id, playerId)),
        ),
      ),
    );
  return Number(row?.ahead ?? 0);
}

export async function listWealthRanking(
  executor: DbExecutor,
  realmId: string,
  limit: number,
): Promise<RankingPlayerRow[]> {
  return executor
    .select({
      playerId: characters.id,
      displayName: characters.name,
      classId: characters.classId,
      level: characters.level,
      value: wallets.balance,
      guildName: guilds.name,
    })
    .from(wallets)
    .innerJoin(characters, eq(characters.id, wallets.characterId))
    .leftJoin(guildMembers, eq(guildMembers.characterId, characters.id))
    .leftJoin(guilds, eq(guilds.id, guildMembers.guildId))
    .where(and(eq(characters.realmId, realmId), gt(wallets.balance, 0)))
    .orderBy(desc(wallets.balance), asc(characters.id))
    .limit(limit);
}

export async function countWealthRankingAhead(
  executor: DbExecutor,
  realmId: string,
  balance: number,
  playerId: string,
): Promise<number> {
  const [row] = await executor
    .select({ ahead: count() })
    .from(wallets)
    .innerJoin(characters, eq(characters.id, wallets.characterId))
    .where(
      and(
        eq(characters.realmId, realmId),
        gt(wallets.balance, 0),
        or(
          gt(wallets.balance, balance),
          and(eq(wallets.balance, balance), lt(characters.id, playerId)),
        ),
      ),
    );
  return Number(row?.ahead ?? 0);
}

/**
 * PvP board (ADR-058). Only counted kills appear: the asset transaction has
 * already rejected kills below the content level gap, so the board cannot be
 * padded with low-level alts. Honour is the secondary order and the character
 * id closes ties so the "ahead" count matches the list order exactly.
 */
export async function listPvpRanking(
  executor: DbExecutor,
  realmId: string,
  limit: number,
): Promise<RankingPlayerRow[]> {
  return executor
    .select({
      playerId: characters.id,
      displayName: characters.name,
      classId: characters.classId,
      level: characters.level,
      value: characters.pvpKills,
      deaths: characters.pvpDeaths,
      honor: characters.honor,
      guildName: guilds.name,
    })
    .from(characters)
    .leftJoin(guildMembers, eq(guildMembers.characterId, characters.id))
    .leftJoin(guilds, eq(guilds.id, guildMembers.guildId))
    .where(and(eq(characters.realmId, realmId), gt(characters.pvpKills, 0)))
    .orderBy(desc(characters.pvpKills), desc(characters.honor), asc(characters.id))
    .limit(limit);
}

export async function countPvpRankingAhead(
  executor: DbExecutor,
  realmId: string,
  kills: number,
  honor: number,
  playerId: string,
): Promise<number> {
  const [row] = await executor
    .select({ ahead: count() })
    .from(characters)
    .where(
      and(
        eq(characters.realmId, realmId),
        gt(characters.pvpKills, 0),
        or(
          gt(characters.pvpKills, kills),
          and(eq(characters.pvpKills, kills), gt(characters.honor, honor)),
          and(
            eq(characters.pvpKills, kills),
            eq(characters.honor, honor),
            lt(characters.id, playerId),
          ),
        ),
      ),
    );
  return Number(row?.ahead ?? 0);
}

/** Boss board (ADR-058): credited boss kills, realm-scoped, id closes ties. */
export async function listBossRanking(
  executor: DbExecutor,
  realmId: string,
  limit: number,
): Promise<RankingPlayerRow[]> {
  return executor
    .select({
      playerId: characters.id,
      displayName: characters.name,
      classId: characters.classId,
      level: characters.level,
      value: characters.bossKills,
      guildName: guilds.name,
    })
    .from(characters)
    .leftJoin(guildMembers, eq(guildMembers.characterId, characters.id))
    .leftJoin(guilds, eq(guilds.id, guildMembers.guildId))
    .where(and(eq(characters.realmId, realmId), gt(characters.bossKills, 0)))
    .orderBy(desc(characters.bossKills), asc(characters.id))
    .limit(limit);
}

export async function countBossRankingAhead(
  executor: DbExecutor,
  realmId: string,
  bossKills: number,
  playerId: string,
): Promise<number> {
  const [row] = await executor
    .select({ ahead: count() })
    .from(characters)
    .where(
      and(
        eq(characters.realmId, realmId),
        gt(characters.bossKills, 0),
        or(
          gt(characters.bossKills, bossKills),
          and(eq(characters.bossKills, bossKills), lt(characters.id, playerId)),
        ),
      ),
    );
  return Number(row?.ahead ?? 0);
}

/**
 * Guild prestige is the sum of current member levels. The realm's guild list is
 * small (one guild per character at most), so it is ordered in full and the
 * caller slices the top entries; that lets a guild outside the top 50 still see
 * its own rank.
 */
export async function listGuildRanking(
  executor: DbExecutor,
  realmId: string,
): Promise<RankingGuildRow[]> {
  const totalLevel = sql<number>`coalesce(sum(${characters.level}), 0)`;
  const memberCount = count(guildMembers.characterId);
  const rows = await executor
    .select({
      guildId: guilds.id,
      name: guilds.name,
      leaderName: sql<
        string | null
      >`max(case when ${guildMembers.role} = 'leader' then ${characters.name} end)`,
      memberCount,
      totalLevel,
    })
    .from(guilds)
    .leftJoin(guildMembers, eq(guildMembers.guildId, guilds.id))
    .leftJoin(characters, eq(characters.id, guildMembers.characterId))
    .where(eq(guilds.realmId, realmId))
    .groupBy(guilds.id, guilds.name, guilds.createdAt)
    .orderBy(desc(totalLevel), desc(memberCount), asc(guilds.createdAt), asc(guilds.id));
  return rows.map((row) => ({
    guildId: row.guildId,
    name: row.name,
    leaderName: row.leaderName,
    memberCount: Number(row.memberCount),
    totalLevel: Number(row.totalLevel),
  }));
}
