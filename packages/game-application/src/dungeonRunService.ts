import { and, eq, lt, sql } from 'drizzle-orm';

import type { ContentBundle } from '@web-legend/contracts';
import { dailyPeriodKey } from '@web-legend/game-domain';
import { characterDungeonEntries, type Database } from '@web-legend/persistence';

/**
 * Daily dungeon entry budget (ADR-052). Counters are read and spent outside
 * the tick; the room only asks for a verdict. Spending is all-or-nothing: if
 * any party member is out of runs the whole transaction rolls back, so a party
 * never enters with only part of its members charged.
 */

export type DungeonDailyStatus = {
  dungeonMapId: string;
  /** 0 means the active release configures no limit. */
  dailyLimit: number;
  used: number;
  remaining: number;
};

export class DungeonDailyLimitError extends Error {
  constructor(readonly characterId: string) {
    super('character has no dungeon entries left today');
    this.name = 'DungeonDailyLimitError';
  }
}

export type DungeonRunServiceOptions = {
  now?: () => Date;
};

export class DungeonRunService {
  private readonly now: () => Date;

  constructor(
    private readonly db: Database,
    private readonly content: ContentBundle,
    options: DungeonRunServiceOptions = {},
  ) {
    this.now = options.now ?? (() => new Date());
  }

  async status(characterId: string, dungeonMapId: string): Promise<DungeonDailyStatus> {
    const rule = this.content.rules?.dungeon;
    if (rule === undefined) {
      return { dungeonMapId, dailyLimit: 0, used: 0, remaining: 0 };
    }
    const reset = this.content.rules?.dailyReset;
    if (reset === undefined) {
      throw new Error('dungeon limits require rules.dailyReset');
    }
    const periodKey = dailyPeriodKey(this.now(), reset);
    const [row] = await this.db
      .select({ used: characterDungeonEntries.used })
      .from(characterDungeonEntries)
      .where(
        and(
          eq(characterDungeonEntries.characterId, characterId),
          eq(characterDungeonEntries.dungeonMapId, dungeonMapId),
          eq(characterDungeonEntries.periodKey, periodKey),
        ),
      )
      .limit(1);
    const used = row?.used ?? 0;
    const limit = rule.dailyEntriesPerCharacter;
    return {
      dungeonMapId,
      dailyLimit: limit,
      used,
      remaining: Math.max(0, limit - used),
    };
  }

  /**
   * Charges one entry to every listed character. Returns the remaining count
   * per character. No limit configured means every character may enter and
   * nothing is written.
   */
  async consume(
    characterIds: readonly string[],
    dungeonMapId: string,
  ): Promise<Map<string, number>> {
    const remaining = new Map<string, number>();
    const rule = this.content.rules?.dungeon;
    if (rule === undefined || characterIds.length === 0) {
      return remaining;
    }
    const reset = this.content.rules?.dailyReset;
    if (reset === undefined) {
      throw new Error('dungeon limits require rules.dailyReset');
    }
    const now = this.now();
    const periodKey = dailyPeriodKey(now, reset);
    const limit = rule.dailyEntriesPerCharacter;
    // Sorted ids keep the row-lock order deterministic across overlapping
    // parties, the same discipline the asset commands use for characters.
    const ordered = [...new Set(characterIds)].sort();
    return this.db.transaction(async (tx) => {
      for (const characterId of ordered) {
        await tx
          .insert(characterDungeonEntries)
          .values({ characterId, dungeonMapId, periodKey, used: 0, updatedAt: now })
          .onConflictDoNothing();
        const [row] = await tx
          .update(characterDungeonEntries)
          .set({ used: sql`${characterDungeonEntries.used} + 1`, updatedAt: now })
          .where(
            and(
              eq(characterDungeonEntries.characterId, characterId),
              eq(characterDungeonEntries.dungeonMapId, dungeonMapId),
              eq(characterDungeonEntries.periodKey, periodKey),
              lt(characterDungeonEntries.used, limit),
            ),
          )
          .returning({ used: characterDungeonEntries.used });
        if (row === undefined) {
          throw new DungeonDailyLimitError(characterId);
        }
        remaining.set(characterId, limit - row.used);
      }
      return remaining;
    });
  }
}
