import { z } from 'zod';

import { DUNGEON_ENTRY_RANGE_TILES } from './mapRuntime';

/**
 * Instanced dungeon wire contract (ADR-051). The entry rules themselves live on
 * the compiled dungeon map; the browser only names the NPC it clicked, and the
 * server decides whether the party may open an instance.
 */

export { DUNGEON_ENTRY_RANGE_TILES };

const dungeonCommandBase = {
  protocolVersion: z.number().int().positive(),
  commandId: z.uuid(),
  clientSequence: z.number().int().min(0).max(2_147_483_647),
};

export const dungeonEnterCommandSchema = z
  .object({
    ...dungeonCommandBase,
    npcId: z.string().min(1).max(32),
  })
  .strict();

export type DungeonEnterCommand = z.infer<typeof dungeonEnterCommandSchema>;

/** Only meaningful inside an instance; the server sends the party back out. */
export const dungeonLeaveCommandSchema = z.object(dungeonCommandBase).strict();

export type DungeonLeaveCommand = z.infer<typeof dungeonLeaveCommandSchema>;

/** The client asks only about the dungeon behind the gate it just clicked. */
export const dungeonStatusCommandSchema = z
  .object({
    ...dungeonCommandBase,
    npcId: z.string().min(1).max(32),
  })
  .strict();

export type DungeonStatusCommand = z.infer<typeof dungeonStatusCommandSchema>;

/**
 * Daily entry budget for one character (ADR-052). `dailyLimit: 0` means the
 * release does not configure a limit; the client then hides the counter.
 */
export const dungeonSnapshotSchema = z
  .object({
    dungeonMapId: z.string().min(3).max(48),
    dailyLimit: z.number().int().min(0).max(20),
    used: z.number().int().min(0).max(10_000),
    remaining: z.number().int().min(0).max(20),
    serverTime: z.number().nonnegative(),
  })
  .strict();

export type DungeonSnapshot = z.infer<typeof dungeonSnapshotSchema>;
