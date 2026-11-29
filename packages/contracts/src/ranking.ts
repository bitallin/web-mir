import { z } from 'zod';

import { characterClassSchema } from './character';
import { GUILD_MEMBER_LIMIT, GUILD_NAME_MAX_LENGTH, GUILD_NAME_MIN_LENGTH } from './guild';

/**
 * Realm rankings are read-only projections of committed data (ADR-053). The
 * level board reads character progress, the wealth board reads wallet balances,
 * the guild board sums member levels, and the combat boards read the PvP and
 * boss counters committed by the asset transaction layer (ADR-058). Nothing
 * here is client-supplied beyond which board to read, so a forged payload
 * cannot change a placement.
 */

export const RANKING_BOARDS = ['level', 'wealth', 'guild', 'pvp', 'boss'] as const;
export const rankingBoardSchema = z.enum(RANKING_BOARDS);
export type RankingBoard = z.infer<typeof rankingBoardSchema>;

/** Wire bound for one response; the client also shows the caller's own rank. */
export const RANKING_ENTRY_LIMIT = 50 as const;

const rankSchema = z.number().int().min(1);

export const rankingPlayerEntrySchema = z
  .object({
    rank: rankSchema,
    playerId: z.uuid(),
    displayName: z.string().min(1).max(32),
    classId: characterClassSchema,
    level: z.number().int().min(1).max(100),
    /** Experience on the level board, gold on the wealth board. */
    value: z.number().int().nonnegative(),
    guildName: z.string().min(GUILD_NAME_MIN_LENGTH).max(GUILD_NAME_MAX_LENGTH).nullable(),
    /** Merged from process-wide presence when the snapshot is built. */
    online: z.boolean(),
    /** PvP deaths; sent on the PvP board only. */
    deaths: z.number().int().nonnegative().optional(),
    /** Non-spendable PvP honour; sent on the PvP board only. */
    honor: z.number().int().nonnegative().optional(),
  })
  .strict();

export type RankingPlayerEntry = z.infer<typeof rankingPlayerEntrySchema>;

export const rankingGuildEntrySchema = z
  .object({
    rank: rankSchema,
    guildId: z.uuid(),
    name: z.string().min(GUILD_NAME_MIN_LENGTH).max(GUILD_NAME_MAX_LENGTH),
    leaderName: z.string().min(1).max(32),
    memberCount: z.number().int().min(1).max(GUILD_MEMBER_LIMIT),
    /** Prestige is the sum of current member levels (ADR-053 §4). */
    totalLevel: z.number().int().nonnegative(),
  })
  .strict();

export type RankingGuildEntry = z.infer<typeof rankingGuildEntrySchema>;

/** The caller's placement, even when it falls outside the top entries. */
export const rankingPlayerSelfSchema = z
  .object({
    rank: rankSchema,
    value: z.number().int().nonnegative(),
    /** PvP deaths; sent on the PvP board only. */
    deaths: z.number().int().nonnegative().optional(),
    /** Non-spendable PvP honour; sent on the PvP board only. */
    honor: z.number().int().nonnegative().optional(),
  })
  .strict();

export type RankingPlayerSelf = z.infer<typeof rankingPlayerSelfSchema>;

export const rankingGuildSelfSchema = z
  .object({
    guildId: z.uuid(),
    guildName: z.string().min(GUILD_NAME_MIN_LENGTH).max(GUILD_NAME_MAX_LENGTH),
    rank: rankSchema,
    totalLevel: z.number().int().nonnegative(),
  })
  .strict();

export type RankingGuildSelf = z.infer<typeof rankingGuildSelfSchema>;

const serverTimeSchema = z.number().nonnegative();

export const levelRankingSnapshotSchema = z
  .object({
    board: z.literal('level'),
    entries: z.array(rankingPlayerEntrySchema).max(RANKING_ENTRY_LIMIT),
    self: rankingPlayerSelfSchema.nullable(),
    serverTime: serverTimeSchema,
  })
  .strict();

export const wealthRankingSnapshotSchema = z
  .object({
    board: z.literal('wealth'),
    entries: z.array(rankingPlayerEntrySchema).max(RANKING_ENTRY_LIMIT),
    self: rankingPlayerSelfSchema.nullable(),
    serverTime: serverTimeSchema,
  })
  .strict();

export const guildRankingSnapshotSchema = z
  .object({
    board: z.literal('guild'),
    entries: z.array(rankingGuildEntrySchema).max(RANKING_ENTRY_LIMIT),
    self: rankingGuildSelfSchema.nullable(),
    serverTime: serverTimeSchema,
  })
  .strict();

/** PvP board: `value` is counted kills; deaths and honour add context. */
export const pvpRankingSnapshotSchema = z
  .object({
    board: z.literal('pvp'),
    entries: z.array(rankingPlayerEntrySchema).max(RANKING_ENTRY_LIMIT),
    self: rankingPlayerSelfSchema.nullable(),
    serverTime: serverTimeSchema,
  })
  .strict();

/** Boss board: `value` is the number of boss kills credited to the player. */
export const bossRankingSnapshotSchema = z
  .object({
    board: z.literal('boss'),
    entries: z.array(rankingPlayerEntrySchema).max(RANKING_ENTRY_LIMIT),
    self: rankingPlayerSelfSchema.nullable(),
    serverTime: serverTimeSchema,
  })
  .strict();

export const rankingSnapshotSchema = z.discriminatedUnion('board', [
  levelRankingSnapshotSchema,
  wealthRankingSnapshotSchema,
  guildRankingSnapshotSchema,
  pvpRankingSnapshotSchema,
  bossRankingSnapshotSchema,
]);

export type RankingSnapshot = z.infer<typeof rankingSnapshotSchema>;
export type LevelRankingSnapshot = z.infer<typeof levelRankingSnapshotSchema>;
export type WealthRankingSnapshot = z.infer<typeof wealthRankingSnapshotSchema>;
export type GuildRankingSnapshot = z.infer<typeof guildRankingSnapshotSchema>;
export type PvpRankingSnapshot = z.infer<typeof pvpRankingSnapshotSchema>;
export type BossRankingSnapshot = z.infer<typeof bossRankingSnapshotSchema>;

export const rankingListCommandSchema = z
  .object({
    protocolVersion: z.number().int().positive(),
    commandId: z.uuid(),
    clientSequence: z.number().int().min(0).max(2_147_483_647),
    board: rankingBoardSchema,
  })
  .strict();

export type RankingListCommand = z.infer<typeof rankingListCommandSchema>;
