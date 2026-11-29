import { describe, expect, it } from 'vitest';

import {
  RANKING_ENTRY_LIMIT,
  bossRankingSnapshotSchema,
  guildRankingSnapshotSchema,
  levelRankingSnapshotSchema,
  pvpRankingSnapshotSchema,
  rankingListCommandSchema,
  rankingSnapshotSchema,
  wealthRankingSnapshotSchema,
} from './ranking';

const COMMAND = '018f0f3e-6a6f-7c4a-9b3e-3f1f2b7c9d10';
const PLAYER = '018f0f3e-6a6f-7c4a-9b3e-3f1f2b7c9d11';
const GUILD = '018f0f3e-6a6f-7c4a-9b3e-3f1f2b7c9d12';

function command(overrides: Record<string, unknown> = {}) {
  return {
    protocolVersion: 1,
    commandId: COMMAND,
    clientSequence: 3,
    board: 'level',
    ...overrides,
  };
}

function playerEntry(overrides: Record<string, unknown> = {}) {
  return {
    rank: 1,
    playerId: PLAYER,
    displayName: '长风',
    classId: 'warrior',
    level: 12,
    value: 345,
    guildName: '灰烬',
    online: true,
    ...overrides,
  };
}

describe('ranking contracts', () => {
  it('accepts the five boards and rejects unknown ones', () => {
    for (const board of ['level', 'wealth', 'guild', 'pvp', 'boss']) {
      expect(rankingListCommandSchema.safeParse(command({ board })).success).toBe(true);
    }
    expect(rankingListCommandSchema.safeParse(command({ board: 'kill' })).success).toBe(false);
    expect(rankingListCommandSchema.safeParse(command({ extra: true })).success).toBe(false);
    expect(rankingListCommandSchema.safeParse(command({ commandId: 'nope' })).success).toBe(false);
  });

  it('parses level and wealth snapshots with an out-of-list self rank', () => {
    const entry = playerEntry();
    for (const schema of [levelRankingSnapshotSchema, wealthRankingSnapshotSchema]) {
      const parsed = schema.safeParse({
        board: schema === levelRankingSnapshotSchema ? 'level' : 'wealth',
        entries: [entry],
        self: { rank: 137, value: 12 },
        serverTime: Date.now(),
      });
      expect(parsed.success).toBe(true);
    }
  });

  it('parses the PvP and boss boards with their contextual fields', () => {
    const pvpPayload = {
      board: 'pvp',
      entries: [playerEntry({ value: 3, deaths: 2, honor: 30 })],
      self: { rank: 4, value: 3, deaths: 2, honor: 30 },
      serverTime: 1,
    };
    const pvp = pvpRankingSnapshotSchema.safeParse(pvpPayload);
    expect(pvp.success).toBe(true);
    expect(rankingSnapshotSchema.safeParse(pvpPayload).success).toBe(true);
    expect(
      pvpRankingSnapshotSchema.safeParse({
        ...pvpPayload,
        self: { rank: 1, value: 3, deaths: -1 },
      }).success,
    ).toBe(false);

    const bossPayload = {
      board: 'boss',
      entries: [playerEntry({ value: 2 })],
      self: { rank: 1, value: 2 },
      serverTime: 1,
    };
    expect(bossRankingSnapshotSchema.safeParse(bossPayload).success).toBe(true);
    expect(rankingSnapshotSchema.safeParse(bossPayload).success).toBe(true);
  });

  it('rejects entries past the wire bound and malformed guild names', () => {
    const entries = Array.from({ length: RANKING_ENTRY_LIMIT + 1 }, (_, index) =>
      playerEntry({ rank: index + 1 }),
    );
    expect(
      levelRankingSnapshotSchema.safeParse({
        board: 'level',
        entries,
        self: null,
        serverTime: 1,
      }).success,
    ).toBe(false);
    expect(
      levelRankingSnapshotSchema.safeParse({
        board: 'level',
        entries: [playerEntry({ guildName: 'x' })],
        self: null,
        serverTime: 1,
      }).success,
    ).toBe(false);
  });

  it('parses the guild board and dispatches on the board tag', () => {
    const guildId = GUILD;
    const payload = {
      board: 'guild',
      entries: [
        {
          rank: 1,
          guildId,
          name: '灰烬兄弟会',
          leaderName: '长风',
          memberCount: 12,
          totalLevel: 96,
        },
      ],
      self: { guildId, guildName: '灰烬兄弟会', rank: 1, totalLevel: 96 },
      serverTime: 1,
    };
    const parsed = rankingSnapshotSchema.safeParse(payload);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.board).toBe('guild');
      expect(guildRankingSnapshotSchema.safeParse(payload).success).toBe(true);
    }
    expect(rankingSnapshotSchema.safeParse({ ...payload, board: 'unknown' }).success).toBe(false);
  });
});
