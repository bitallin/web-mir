import type { CharacterClass } from '@web-legend/contracts';
import { RANKING_ENTRY_LIMIT } from '@web-legend/contracts';
import {
  countLevelRankingAhead,
  countWealthRankingAhead,
  findCharacterById,
  findGuildMembership,
  findWallet,
  listGuildRanking,
  listLevelRanking,
  listWealthRanking,
  type Database,
} from '@web-legend/persistence';

import { SocialError } from './errors';

/**
 * Read-only realm rankings (ADR-053). Placement is always derived from the
 * caller's committed character and wallet state, never from the client, and the
 * board is scoped to the caller's realm so cross-realm rows never leak.
 */

export type PlayerRankingRecord = {
  rank: number;
  playerId: string;
  displayName: string;
  classId: CharacterClass;
  level: number;
  value: number;
  guildName: string | null;
};

export type PlayerRankingSelf = {
  rank: number;
  value: number;
};

export type PlayerBoardRecord = {
  entries: PlayerRankingRecord[];
  self: PlayerRankingSelf | null;
};

export type GuildRankingRecord = {
  rank: number;
  guildId: string;
  name: string;
  leaderName: string;
  memberCount: number;
  totalLevel: number;
};

export type GuildRankingSelf = {
  guildId: string;
  guildName: string;
  rank: number;
  totalLevel: number;
};

export type GuildBoardRecord = {
  entries: GuildRankingRecord[];
  self: GuildRankingSelf | null;
};

export class RankingService {
  constructor(private readonly database: Database) {}

  async levelBoard(characterId: string): Promise<PlayerBoardRecord> {
    const character = await this.requireCharacter(characterId);
    const rows = await listLevelRanking(this.database, character.realmId, RANKING_ENTRY_LIMIT);
    const ahead = await countLevelRankingAhead(
      this.database,
      character.realmId,
      character.level,
      character.exp,
      character.id,
    );
    return {
      entries: rows.map((row, index) => toPlayerRecord(row, index + 1)),
      self: { rank: ahead + 1, value: character.exp },
    };
  }

  async wealthBoard(characterId: string): Promise<PlayerBoardRecord> {
    const character = await this.requireCharacter(characterId);
    const [rows, wallet] = await Promise.all([
      listWealthRanking(this.database, character.realmId, RANKING_ENTRY_LIMIT),
      findWallet(this.database, character.id),
    ]);
    const balance = wallet?.balance ?? 0;
    if (balance <= 0) {
      return { entries: rows.map((row, index) => toPlayerRecord(row, index + 1)), self: null };
    }
    const ahead = await countWealthRankingAhead(
      this.database,
      character.realmId,
      balance,
      character.id,
    );
    return {
      entries: rows.map((row, index) => toPlayerRecord(row, index + 1)),
      self: { rank: ahead + 1, value: balance },
    };
  }

  async guildBoard(characterId: string): Promise<GuildBoardRecord> {
    const character = await this.requireCharacter(characterId);
    const [rows, membership] = await Promise.all([
      listGuildRanking(this.database, character.realmId),
      findGuildMembership(this.database, character.id),
    ]);
    const ranked = rows
      .filter((row) => row.memberCount > 0)
      .map((row, index) => ({
        rank: index + 1,
        guildId: row.guildId,
        name: row.name,
        leaderName: row.leaderName ?? '未知',
        memberCount: row.memberCount,
        totalLevel: row.totalLevel,
      }));
    const own =
      membership === undefined
        ? undefined
        : ranked.find((row) => row.guildId === membership.guild.id);
    return {
      entries: ranked.slice(0, RANKING_ENTRY_LIMIT),
      self:
        own === undefined
          ? null
          : {
              guildId: own.guildId,
              guildName: own.name,
              rank: own.rank,
              totalLevel: own.totalLevel,
            },
    };
  }

  private async requireCharacter(characterId: string) {
    const character = await findCharacterById(this.database, characterId);
    if (character === undefined) {
      throw new SocialError('INVALID_SESSION');
    }
    return character;
  }
}

function toPlayerRecord(
  row: {
    playerId: string;
    displayName: string;
    classId: string;
    level: number;
    value: number;
    guildName: string | null;
  },
  rank: number,
): PlayerRankingRecord {
  return {
    rank,
    playerId: row.playerId,
    displayName: row.displayName,
    classId: row.classId as CharacterClass,
    level: row.level,
    value: row.value,
    guildName: row.guildName,
  };
}
