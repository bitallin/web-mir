import type { Client } from '@colyseus/core';
import type { StateView } from '@colyseus/schema';
import type {
  AssetCommandKind,
  AuctionBrowseFilter,
  CombatEvent,
  CommandAck,
  InventorySnapshot,
  TilePoint,
} from '@web-legend/contracts';
import type { QuestRecordState } from '@web-legend/game-domain';

import type { TokenBucket } from '../world/rateLimiter';

export type AutoAttackState = {
  targetId: string;
  phase: 'engaged' | 'approaching' | 'attacking';
  /** Combat-world time (ms) before which the next swing must not be attempted. */
  nextAttackAt: number;
  /** Combat-world time (ms) before which the approach must not be repathed. */
  nextRepathAt: number;
  /** Destination tile of the current approach path; a repath is only needed
   * when the target leaves it or the path runs out. */
  pathTargetTile: TilePoint | null;
};

/**
 * One-click quest guidance owned by the room (ADR-039). The browser submits
 * the intent; this state drives server-authoritative movement, target choice
 * and the arrival hand-off.
 */
export type QuestNavigationState = {
  questId: string;
  purpose: 'hunt' | 'return' | 'accept';
  status: 'moving' | 'waiting' | 'arrived';
  /** Combat-world time (ms) before which the next target search is skipped. */
  nextSearchAt: number;
  /** Next map hop when the destination lies beyond a portal. */
  nextMapId?: string | undefined;
  /** Last status/map sent, so the tick only emits transitions. */
  lastSentKey: string | null;
};

/**
 * Per-connection state owned by the room. Extracted from `WorldMapRoom` so the
 * session lifecycle (join, reconnect, moderation, leave) has one owner that can
 * be tested without a live Colyseus room (TD-SRV-01).
 */
export type SessionRecord = {
  client: Client;
  playerId: string;
  accountId: string;
  realmId: string;
  displayName: string;
  mutedUntil: number | null;
  lastSequence: number;
  recentAcks: Map<string, CommandAck>;
  rateBucket: TokenBucket;
  chatBucket: TokenBucket;
  /** Earliest server time this session may speak in the realm-wide channel. */
  worldChatReadyAt: number;
  recentChatIds: Set<string>;
  recentCombat: Map<string, CombatEvent[]>;
  recentAssets: Map<string, AssetCommandKind>;
  recentAutoCommands: Map<string, true>;
  /** Server-owned auto-attack loop; null when the player is not attacking. */
  autoAttack: AutoAttackState | null;
  /** Player preference for potion use while auto-attack is locked (ADR-056). */
  autoPotion: boolean;
  /** True while a potion transaction for this character is in flight. */
  autoPotionPending: boolean;
  /** Earliest server time the loop may start another potion transaction. */
  nextAutoPotionAt: number;
  /** Last "no potion left" warning per resource, so the HUD is not spammed. */
  autoPotionNoticeAt: { hp: number; mp: number };
  /** Server-owned one-click quest guidance; null when idle. */
  questNavigation: QuestNavigationState | null;
  /** Quest navigation command ids already applied by this session. */
  recentQuestCommands: Map<string, true>;
  /** Last committed private asset state, merged with live vitals on send. */
  assetSnapshot: InventorySnapshot;
  /** Committed quest rows, keyed by content quest id (ADR-034). */
  questRecords: Map<string, QuestRecordState>;
  /** Party command ids already applied by this session (ADR-035). */
  recentParty: Map<string, true>;
  /** Friend command ids already applied by this session (ADR-045). */
  recentFriends: Map<string, true>;
  /** Guild command ids already applied by this session (ADR-048). */
  recentGuild: Map<string, true>;
  /** Trade command ids already applied by this session (ADR-050). */
  recentTrade: Map<string, true>;
  /** Dungeon entry command ids already applied by this session (ADR-051). */
  recentDungeon: Map<string, true>;
  /** Ranking request ids already answered by this session (ADR-053). */
  recentRanking: Map<string, true>;
  /** Auction browse request ids already answered by this session (ADR-061). */
  recentAuction: Map<string, true>;
  /**
   * Last browse filter the player submitted (S14-A). Refreshes after a sale,
   * purchase or claim reuse it so the panel does not jump back to page one.
   */
  auctionQuery: AuctionBrowseFilter;
  /** Mailbox command ids already applied by this session (ADR-062). */
  recentMail: Map<string, true>;
  hp: number;
  mp: number;
  /** Set by a moderator disconnect; such a session never enters the grace window. */
  terminated: 'kicked' | 'banned' | null;
  transferring: boolean;
  transferTargetMapId: string | null;
  /** Dynamic room id for an instance transfer; null for ordinary map hops. */
  transferTargetRoomId: string | null;
  checkpointing: boolean;
  lastCheckpointAt: number;
  view: StateView;
  visible: Set<string>;
};

/**
 * Two indexes over the same session records: transport session id and
 * character id. Keeping them in one object prevents the maps from drifting
 * apart when a session is removed through the reconnect or transfer path.
 */
export class SessionRegistry {
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly sessionByPlayer = new Map<string, string>();

  get(sessionId: string): SessionRecord | undefined {
    return this.sessions.get(sessionId);
  }

  sessionIdForPlayer(playerId: string): string | undefined {
    return this.sessionByPlayer.get(playerId);
  }

  hasPlayer(playerId: string): boolean {
    return this.sessionByPlayer.has(playerId);
  }

  findByPlayerId(playerId: string): SessionRecord | undefined {
    const sessionId = this.sessionByPlayer.get(playerId);
    return sessionId === undefined ? undefined : this.sessions.get(sessionId);
  }

  add(session: SessionRecord): void {
    this.sessions.set(session.client.sessionId, session);
    this.sessionByPlayer.set(session.playerId, session.client.sessionId);
  }

  remove(sessionId: string): SessionRecord | undefined {
    const session = this.sessions.get(sessionId);
    if (session === undefined) {
      return undefined;
    }
    this.sessions.delete(sessionId);
    if (this.sessionByPlayer.get(session.playerId) === sessionId) {
      this.sessionByPlayer.delete(session.playerId);
    }
    return session;
  }

  all(): SessionRecord[] {
    return [...this.sessions.values()];
  }

  sessionIds(): string[] {
    return [...this.sessions.keys()];
  }

  get size(): number {
    return this.sessions.size;
  }
}
