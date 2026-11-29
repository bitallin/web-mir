import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { characters } from './characters';

/**
 * One counted PvP kill (ADR-059). Kept beside the aggregate counters so the
 * honour vendor can apply diminishing returns per killer/victim pair and an
 * operator can audit how a score was earned. The death event id is unique, so
 * a replayed kill cannot be recorded twice even if the asset command is lost.
 */
export const pvpKillEvents = pgTable(
  'pvp_kill_events',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    killerId: uuid('killer_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    victimId: uuid('victim_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    deathId: uuid('death_id').notNull(),
    /** Honour actually paid for this kill after diminishing returns. */
    honorAwarded: integer('honor_awarded').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('pvp_kill_events_death_unique').on(table.deathId),
    index('pvp_kill_events_pair_idx').on(table.killerId, table.victimId, table.createdAt),
    check('pvp_kill_events_honor_nonnegative', sql`${table.honorAwarded} >= 0`),
  ],
);

export type PvpKillEvent = typeof pvpKillEvents.$inferSelect;
export type NewPvpKillEvent = typeof pvpKillEvents.$inferInsert;
