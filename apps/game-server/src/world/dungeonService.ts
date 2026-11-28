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
  private readonly now: () => number;

  constructor(
    private readonly createRoom: DungeonRoomFactory,
    options: { now?: () => number } = {},
  ) {
    this.now = options.now ?? (() => Date.now());
  }

  instanceForParty(partyId: string): DungeonInstance | undefined {
    return this.byParty.get(partyId);
  }

  instanceForRoom(roomId: string): DungeonInstance | undefined {
    return this.byRoom.get(roomId);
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
