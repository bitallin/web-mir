import { randomUUID } from 'node:crypto';

import type { MapRuntimeManifest, TilePoint } from '@web-legend/contracts';

/**
 * Process-wide registry of open dungeon instances (ADR-051). A party owns at
 * most one instance; the room for it is created on demand and never listed for
 * matchmaking. The registry keeps the browser's join target addressable until
 * the room disposes itself.
 */

/** Per-room configuration handed to a dynamically created dungeon room. */
export type DungeonInstanceConfig = {
  instanceId: string;
  partyId: string;
  mapId: string;
  entryMapId: string;
  /** Tile the party returns to when it leaves; next to the entry NPC. */
  exitTile: TilePoint;
  partyMax: number;
};

export type DungeonInstance = DungeonInstanceConfig & {
  roomId: string;
  createdAt: number;
};

/** How long a dropped member keeps their seat inside a running instance. */
export const DUNGEON_SEAT_TTL_MS = 120_000;

/**
 * A member who lost the socket entirely (past the Colyseus grace window) keeps
 * their party membership and a reserved seat in the instance for a short while.
 * The seat carries the last authoritative position and vitals so a fresh login
 * can be routed straight back instead of respawning at the entrance (ADR-057).
 */
export type DungeonSeat = {
  instanceId: string;
  roomId: string;
  partyId: string;
  mapId: string;
  characterId: string;
  displayName: string;
  tile: TilePoint;
  position: { x: number; y: number };
  facing: number;
  hp: number;
  mp: number;
  expiresAt: number;
};

export type DungeonRoomFactory = (
  instance: DungeonInstanceConfig,
  manifest: MapRuntimeManifest,
) => Promise<string>;

export class DungeonActiveError extends Error {
  constructor() {
    super('party already owns an open dungeon instance');
    this.name = 'DungeonActiveError';
  }
}

export type OpenDungeonRequest = {
  partyId: string;
  manifest: MapRuntimeManifest;
  exitTile: TilePoint;
};

export class DungeonService {
  private readonly byParty = new Map<string, DungeonInstance>();
  private readonly byRoom = new Map<string, DungeonInstance>();
  /** Parties whose room is being created; blocks a double click from two tabs. */
  private readonly opening = new Set<string>();
  /** characterId -> reserved seat inside a still-running instance. */
  private readonly seats = new Map<string, DungeonSeat>();
  private readonly now: () => number;
  private readonly seatTtlMs: number;

  constructor(
    private readonly createRoom: DungeonRoomFactory,
    options: { now?: () => number; seatTtlMs?: number } = {},
  ) {
    this.now = options.now ?? (() => Date.now());
    this.seatTtlMs = options.seatTtlMs ?? DUNGEON_SEAT_TTL_MS;
  }

  instanceForParty(partyId: string): DungeonInstance | undefined {
    return this.byParty.get(partyId);
  }

  instanceForRoom(roomId: string): DungeonInstance | undefined {
    return this.byRoom.get(roomId);
  }

  /**
   * Keeps a dropped member attached to the running instance. A newer seat for
   * the same character replaces the old one, so a half-open session cannot pin
   * a stale position.
   */
  reserveSeat(seat: Omit<DungeonSeat, 'expiresAt'>): DungeonSeat {
    const record: DungeonSeat = { ...seat, expiresAt: this.now() + this.seatTtlMs };
    this.seats.set(record.characterId, record);
    return record;
  }

  /**
   * Live seats only: an expired reservation never routes a rejoin. Expired
   * seats stay in the table until the instance sweeps them, so the room can
   * still drop the character from the party roster.
   */
  seatForCharacter(characterId: string): DungeonSeat | undefined {
    const seat = this.seats.get(characterId);
    if (seat === undefined || seat.expiresAt <= this.now()) {
      return undefined;
    }
    return seat;
  }

  seatForRoom(roomId: string, characterId: string): DungeonSeat | undefined {
    const seat = this.seatForCharacter(characterId);
    return seat !== undefined && seat.roomId === roomId ? seat : undefined;
  }

  seatsOf(roomId: string, options: { includeExpired?: boolean } = {}): DungeonSeat[] {
    const now = this.now();
    return [...this.seats.values()].filter(
      (seat) => seat.roomId === roomId && (options.includeExpired === true || seat.expiresAt > now),
    );
  }

  releaseSeat(characterId: string): DungeonSeat | undefined {
    const seat = this.seats.get(characterId);
    if (seat === undefined) {
      return undefined;
    }
    this.seats.delete(characterId);
    return seat;
  }

  async open(request: OpenDungeonRequest): Promise<DungeonInstance> {
    const rules = request.manifest.dungeon;
    if (rules === undefined) {
      throw new Error(`map "${request.manifest.mapId}" is not a dungeon`);
    }
    if (this.byParty.has(request.partyId) || this.opening.has(request.partyId)) {
      throw new DungeonActiveError();
    }
    this.opening.add(request.partyId);
    const config: DungeonInstanceConfig = {
      instanceId: `dungeon-${randomUUID().slice(0, 8)}`,
      partyId: request.partyId,
      mapId: request.manifest.mapId,
      entryMapId: rules.entryMapId,
      exitTile: request.exitTile,
      partyMax: rules.partyMax,
    };
    try {
      const roomId = await this.createRoom(config, request.manifest);
      const instance: DungeonInstance = {
        ...config,
        roomId,
        createdAt: this.now(),
      };
      this.byParty.set(instance.partyId, instance);
      this.byRoom.set(instance.roomId, instance);
      return instance;
    } finally {
      this.opening.delete(request.partyId);
    }
  }

  /** Called by the room as it disposes; later opens may reuse the party id. */
  release(roomId: string): void {
    for (const [characterId, seat] of this.seats) {
      if (seat.roomId === roomId) {
        this.seats.delete(characterId);
      }
    }
    const instance = this.byRoom.get(roomId);
    if (instance === undefined) {
      return;
    }
    this.byRoom.delete(roomId);
    if (this.byParty.get(instance.partyId)?.roomId === roomId) {
      this.byParty.delete(instance.partyId);
    }
  }
}
