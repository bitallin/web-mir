import { sql } from 'drizzle-orm';
import { check, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { characters } from './characters';

/**
 * Daily dungeon entries per character (ADR-052). Counters are keyed by the
 * realm period key instead of being reset by a job, so a rolled-back reset can
 * never hand out extra runs. History rows are tiny and kept for audit.
 */
export const characterDungeonEntries = pgTable(
  'character_dungeon_entries',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    characterId: uuid('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    dungeonMapId: text('dungeon_map_id').notNull(),
    periodKey: text('period_key').notNull(),
    used: integer('used').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('character_dungeon_entries_unique').on(
      table.characterId,
      table.dungeonMapId,
      table.periodKey,
    ),
    check('character_dungeon_entries_used_non_negative', sql`${table.used} >= 0`),
  ],
);

export type CharacterDungeonEntry = typeof characterDungeonEntries.$inferSelect;
export type NewCharacterDungeonEntry = typeof characterDungeonEntries.$inferInsert;
