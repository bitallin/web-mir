import {
  AUCTION_DEFAULT_RANGE_TILES,
  DUNGEON_ENTRY_RANGE_TILES,
  MAIL_DEFAULT_RANGE_TILES,
  QUEST_NPC_RANGE_TILES,
  SHOP_RANGE_TILES,
  TILE_UNITS,
} from '@web-legend/contracts';
import { findDungeonByEntryNpc } from '@web-legend/contracts/maps';
import type {
  AuctionBrowseFilter,
  AuctionSnapshot,
  CharacterView,
  CharacterProgress,
  ChatChannel,
  ChatMessage,
  FriendPresence,
  FriendSnapshot,
  GuildApplicationView,
  GuildInviteView,
  GuildPresence,
  GuildSummaryView,
  GuildView,
  CombatEvent,
  CombatProfile,
  CombatTargetChanged,
  DungeonSnapshot,
  EquipmentSlot,
  InventorySnapshot,
  LevelUp,
  LootClaimed,
  MailSnapshot,
  PartyInviteView,
  PartyView,
  QuestNavigation,
  RankingBoard,
  RankingSnapshot,
  QuestNavigationPurpose,
  QuestNavigationReason,
  QuestView,
  SessionKicked,
  ShopCatalog,
  SystemNotice,
  TilePoint,
  TradeInviteView,
  TradeState,
} from '@web-legend/contracts';
import type Phaser from 'phaser';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import { createWorldGame } from '../game/createWorldGame';
import { mapBundleFor } from '../game/mapCatalog';
import { isSfxMuted, SfxPlayer } from '../game/sfx';
import { WorldBridge } from '../game/worldBridge';
import { loadFreshTransfers, loadRoomPreference } from '../lib/identity';
import { questObjectiveProgressLabel } from '../lib/questPanel';
import { reachMarkersFor } from '../lib/reachMarkers';
import { lootIsLocked, lootLockLabel, lootTile, withinPickupRange } from '../lib/lootInteraction';
import {
  WorldClient,
  type ConnectionStatus,
  type LootView,
  type MonsterView,
  type PlayerView,
  type WorldSnapshot,
} from '../net/worldClient';

export type SessionNotice = {
  id: string;
  kind: 'info' | 'warning' | 'error';
  message: string;
  at: number;
};

export type CombatLogEntry = {
  id: string;
  text: string;
  tone: 'self' | 'other' | 'system';
  at: number;
};

export type SystemMessageEntry = {
  id: string;
  kind: SystemNotice['kind'];
  message: string;
  at: number;
};

export type SessionState = {
  status: ConnectionStatus;
  detail: string;
  mapId: string;
  instanceId: string;
  players: PlayerView[];
  monsters: MonsterView[];
  loot: LootView[];
  selfId: string;
  latencyMs: number | null;
  commandCount: number;
  serverTick: number;
  roomId: string | null;
  roomPlayerCount: number;
  messages: ChatMessage[];
  systemMessages: SystemMessageEntry[];
  combatProfile: CombatProfile | null;
  combatLog: CombatLogEntry[];
  selectedTargetId: string | null;
  skillCooldowns: Record<string, number>;
  /** Remaining absorb points of the local player's shield, if any. */
  shield: { amount: number } | null;
  inventory: InventorySnapshot | null;
  shopCatalog: ShopCatalog | null;
  /** A nearby NPC click; GameScreen turns it into the merchant panel. */
  shopRequest: { npcId: string; seq: number } | null;
  /** Private auction house state for the local character (ADR-061). */
  auction: AuctionSnapshot | null;
  /** A nearby auctioneer click; GameScreen opens the auction panel. */
  auctionRequest: { npcId: string; seq: number } | null;
  /** Private mailbox state for the local character (ADR-062). */
  mail: MailSnapshot | null;
  /** A nearby mailbox click; GameScreen opens the mail panel. */
  mailRequest: { npcId: string; seq: number } | null;
  /** Quest state delivered by the server, already resolved for display. */
  quests: QuestView[];
  /** Server-owned one-click quest guidance, if any (ADR-039). */
  questNavigation: QuestNavigation | null;
  /** A nearby quest-giver click; GameScreen opens the quest panel. */
  questRequest: { npcId: string; seq: number } | null;
  /** A nearby dungeon-gate click; GameScreen opens the instance panel (ADR-051). */
  dungeonRequest: { npcId: string; seq: number } | null;
  /** The local character's daily entry budget for the clicked gate (ADR-052). */
  dungeonStatus: DungeonSnapshot | null;
  /** Server-owned party roster; null when the player is not in a party. */
  party: PartyView | null;
  /** An unanswered party invitation addressed to the local player. */
  partyInvite: PartyInviteView | null;
  /** Server-owned friend list with merged online presence (ADR-045). */
  friends: FriendSnapshot | null;
  /** Server-owned guild roster with merged online presence (ADR-048). */
  guild: GuildView | null;
  /** An unanswered guild invitation addressed to the local player. */
  guildInvite: GuildInviteView | null;
  /** Realm guild directory while the player has no guild (ADR-049). */
  guildDirectory: GuildSummaryView[] | null;
  /** Pending applications, populated only for the guild leader. */
  guildApplications: GuildApplicationView[];
  /** The player's current face-to-face trade, if any (ADR-050). */
  trade: TradeState | null;
  /** An unanswered trade invitation addressed to the local player. */
  tradeInvite: TradeInviteView | null;
  /** Last realm board delivered by the server (ADR-053). */
  ranking: RankingSnapshot | null;
  levelUpNotice: LevelUp | null;
  /** Transient toasts; each removes itself after a few seconds (TD-CLI-02). */
  notices: SessionNotice[];
  /** Server-owned auto-attack status for the locked target. */
  autoAttack: CombatTargetChanged | null;
  /** Player preference for automatic potion use while auto-attacking. */
  autoPotionEnabled: boolean;
  /** Last potion the server's auto loop drank, for the HUD flash. */
  lastPotion: { name: string; healedHp: number; healedMp: number; at: number } | null;
  /** Client clock deadline for the local player's automatic revival. */
  reviveAt: number | null;
  kicked: SessionKicked | null;
  sfxMuted: boolean;
  /** True for a short moment after the local player's loot enters the bag. */
  bagPulse: boolean;
};

export type WorldSessionOptions = {
  character: CharacterView;
  requestTicket: () => Promise<string>;
};

const MAX_CHAT_MESSAGES = 120;
const MAX_SYSTEM_MESSAGES = 60;
const MAX_COMBAT_LOG = 12;
/** Give up a far-loot approach after this long without reaching the drop. */
const LOOT_APPROACH_TIMEOUT_MS = 15_000;
const AUTO_POTION_PREF_KEY = 'web-legend.auto-potion';

/** Player preference only; the room still decides whether a potion is used. */
function readAutoPotionPreference(): boolean {
  try {
    return window.localStorage.getItem(AUTO_POTION_PREF_KEY) !== '0';
  } catch {
    return true;
  }
}

function storeAutoPotionPreference(enabled: boolean): void {
  try {
    window.localStorage.setItem(AUTO_POTION_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Storage is optional; the session keeps its in-memory setting.
  }
}

function questNavigationStopMessage(reason: QuestNavigationReason): string {
  switch (reason) {
    case 'player_dead':
      return '角色倒下，自动流程已停止';
    case 'no_route':
      return '找不到前往目标的路，自动流程已停止';
    case 'out_of_range':
      return '目标超出范围，自动流程已停止';
    case 'target_gone':
      return '目标已消失，自动流程已停止';
    case 'quest_changed':
      return '任务状态已变化，自动流程已停止';
    case 'manual':
      return '自动流程已停止';
  }
}

function initialState(character: CharacterView): SessionState {
  return {
    status: 'connecting',
    detail: '正在准备世界',
    mapId: character.mapId,
    instanceId: '1',
    players: [],
    monsters: [],
    loot: [],
    selfId: character.id,
    latencyMs: null,
    commandCount: 0,
    serverTick: 0,
    roomId: null,
    roomPlayerCount: 0,
    messages: [],
    systemMessages: [],
    combatProfile: null,
    combatLog: [],
    selectedTargetId: null,
    skillCooldowns: {},
    shield: null,
    inventory: null,
    shopCatalog: null,
    shopRequest: null,
    auction: null,
    auctionRequest: null,
    mail: null,
    mailRequest: null,
    quests: [],
    questNavigation: null,
    questRequest: null,
    dungeonRequest: null,
    dungeonStatus: null,
    party: null,
    partyInvite: null,
    friends: null,
    guild: null,
    guildInvite: null,
    guildDirectory: null,
    guildApplications: [],
    trade: null,
    tradeInvite: null,
    ranking: null,
    levelUpNotice: null,
    notices: [],
    autoAttack: null,
    autoPotionEnabled: readAutoPotionPreference(),
    lastPotion: null,
    reviveAt: null,
    kicked: null,
    sfxMuted: isSfxMuted(),
    bagPulse: false,
  };
}

function withProgress(
  snapshot: InventorySnapshot | null,
  progress: CharacterProgress,
): InventorySnapshot | null {
  if (snapshot === null) {
    return null;
  }
  return {
    ...snapshot,
    level: progress.level,
    exp: progress.exp,
    expToNextLevel: progress.expToNextLevel,
    gold: progress.gold,
    ...(progress.honor === undefined ? {} : { honor: progress.honor }),
    hp: progress.hp,
    maxHp: progress.maxHp,
    mp: progress.mp,
    maxMp: progress.maxMp,
    attack: progress.attack,
    defense: progress.defense,
  };
}

function lootLogEntry(claimed: LootClaimed, characterId: string): CombatLogEntry {
  return {
    id: `loot-${claimed.dropId}`,
    text: `${claimed.claimerName} 拾取了 ${claimed.name} ×${String(claimed.quantity)}`,
    tone: claimed.claimerId === characterId ? 'self' : 'other',
    at: Date.now(),
  };
}

function entityName(state: Pick<SessionState, 'players' | 'monsters'>, entityId: string): string {
  const player = state.players.find((candidate) => candidate.playerId === entityId);
  if (player !== undefined) {
    return player.displayName;
  }
  const monster = state.monsters.find((candidate) => candidate.monsterId === entityId);
  return monster?.displayName ?? '目标';
}

function combatLogFor(
  state: SessionState,
  event: CombatEvent,
  characterId: string,
): CombatLogEntry | null {
  const tone = (id: string): CombatLogEntry['tone'] => (id === characterId ? 'self' : 'other');
  const name = (id: string): string => entityName(state, id);
  const entry = (text: string, kind: CombatLogEntry['tone']): CombatLogEntry => ({
    id: event.eventId,
    text,
    tone: kind,
    at: Date.now(),
  });
  const skillLabel = (skillId: string | undefined): string =>
    skillId === undefined
      ? ''
      : (state.combatProfile?.skills.find((candidate) => candidate.id === skillId)?.name ?? '技能');
  const damageSuffix = (absorbed: number | undefined): string =>
    [
      event.kind === 'hit' && event.critical ? '（暴击）' : '',
      event.kind === 'hit' && event.periodic === true ? '（持续伤害）' : '',
      absorbed !== undefined && absorbed > 0 ? `（护盾吸收 ${String(absorbed)}）` : '',
    ].join('');

  switch (event.kind) {
    case 'hit': {
      const dealt = Math.max(0, event.damage - (event.absorbed ?? 0));
      const fullyAbsorbed = dealt === 0 && (event.absorbed ?? 0) > 0;
      if (event.sourceId === characterId) {
        if (fullyAbsorbed) {
          return entry(
            `你的攻击被 ${name(event.targetId)} 的护盾吸收 ${String(event.absorbed)} 点（完全抵挡）`,
            'self',
          );
        }
        const skill = skillLabel(event.skillId);
        return entry(
          `${skill.length > 0 ? `${skill}：` : ''}你对 ${name(event.targetId)} 造成 ${String(dealt)} 点伤害${damageSuffix(event.absorbed)}`,
          'self',
        );
      }
      if (event.targetId === characterId) {
        return fullyAbsorbed
          ? entry(
              `${name(event.sourceId)} 的攻击被你的护盾吸收 ${String(event.absorbed)} 点（完全抵挡）`,
              tone(event.sourceId),
            )
          : entry(
              `${name(event.sourceId)} 对你造成 ${String(dealt)} 点伤害${damageSuffix(event.absorbed)}`,
              tone(event.sourceId),
            );
      }
      return fullyAbsorbed
        ? entry(
            `${name(event.sourceId)} 的攻击被 ${name(event.targetId)} 的护盾吸收 ${String(event.absorbed)} 点（完全抵挡）`,
            'other',
          )
        : entry(
            `${name(event.sourceId)} 击中 ${name(event.targetId)}，${String(dealt)} 点伤害${damageSuffix(event.absorbed)}`,
            'other',
          );
    }
    case 'miss':
      if (event.sourceId === characterId) {
        const skill = skillLabel(event.skillId);
        return entry(
          `${skill.length > 0 ? skill : '你的攻击'}被 ${name(event.targetId)} 闪避`,
          'self',
        );
      }
      if (event.targetId === characterId) {
        return entry(`你闪避了 ${name(event.sourceId)} 的攻击`, tone(event.sourceId));
      }
      return null;
    case 'heal':
      if (event.targetId === characterId) {
        return entry(`你恢复了 ${String(event.amount)} 点生命`, 'self');
      }
      if (event.sourceId === characterId) {
        return entry(`你为 ${name(event.targetId)} 恢复了 ${String(event.amount)} 点生命`, 'self');
      }
      return null;
    case 'death':
      if (event.entityId === characterId) {
        return entry(
          `你倒下了，${String(Math.max(1, Math.ceil((event.reviveInMs ?? 3_000) / 1_000)))} 秒后在地图复活点复活`,
          'system',
        );
      }
      return entry(
        `${name(event.entityId)} 被击败`,
        event.killerId === characterId ? 'self' : 'other',
      );
    case 'shield':
      if (event.targetId === characterId) {
        return event.amount > 0
          ? entry(`你获得了 ${String(event.amount)} 点护盾`, 'self')
          : entry('护盾已消散', 'system');
      }
      if (event.sourceId === characterId) {
        return entry(`你为 ${name(event.targetId)} 施加了护盾`, 'self');
      }
      return null;
    case 'respawn':
      return event.entityId === characterId ? entry('你已在地图出生点复活', 'system') : null;
    case 'spawn':
      return entry(`${event.displayName} 重新出现`, 'other');
    case 'telegraph':
      if (event.targetId === characterId) {
        return entry(`${name(event.sourceId)} 蓄势扑击，快离开红圈！`, 'system');
      }
      return null;
    case 'enrage':
      return entry(`${name(event.entityId)} 进入狂暴状态！`, 'system');
    case 'attack':
      return null;
  }
}

function resolveGameServerUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const sameOrigin = `${protocol}://${window.location.host}/ws`;
  if (import.meta.env.DEV) {
    return sameOrigin;
  }
  const override = import.meta.env.VITE_GAME_SERVER_URL;
  return typeof override === 'string' && override.length > 0 ? override : sameOrigin;
}

class WorldSession {
  private readonly bridge: WorldBridge;
  private readonly container: HTMLElement;
  private readonly options: WorldSessionOptions;
  private readonly updateState: (updater: (previous: SessionState) => SessionState) => void;
  private client: WorldClient | null = null;
  private game: Phaser.Game | null = null;
  private mapId: string;
  private autoPotionEnabled = readAutoPotionPreference();
  /** Whether the current room has already received this player's preference. */
  private autoPotionSynced = false;
  private commandCount = 0;
  private debugInstalled = false;
  private latestLoot: LootView[] = [];
  private latestSnapshot: WorldSnapshot | null = null;
  private inventory: InventorySnapshot | null = null;
  private shopCatalog: ShopCatalog | null = null;
  private shopRequestSequence = 0;
  private auctionRequestSequence = 0;
  private mailRequestSequence = 0;
  private questRequestSequence = 0;
  private dungeonRequestSequence = 0;
  /** Client-side intent re-issued after a map transfer or a reconnect. */
  private autoQuest: { questId: string; purpose: 'hunt' | 'return' | 'accept' } | null = null;
  private autoQuestSentMapId: string | null = null;
  private autoQuestPending: string | null = null;
  /** A drop the player clicked from out of range; walk there, then pick up. */
  private lootApproach: { dropId: string; expiresAt: number } | null = null;
  private bagPulseTimer: number | null = null;
  private autoClaimSent = false;
  private autoAcceptSent = false;
  private pendingNavCommandId: string | null = null;
  private quests: QuestView[] = [];
  private party: PartyView | null = null;
  private partyInvite: PartyInviteView | null = null;
  private friends: FriendSnapshot | null = null;
  private guild: GuildView | null = null;
  private guildInvite: GuildInviteView | null = null;
  private guildDirectory: GuildSummaryView[] | null = null;
  private lastGuildApplications: GuildApplicationView[] = [];
  private trade: TradeState | null = null;
  private tradeInvite: TradeInviteView | null = null;
  private partyInviteTimer: number | null = null;
  private guildInviteTimer: number | null = null;
  private tradeInviteTimer: number | null = null;
  private levelBannerTimer: number | null = null;
  private systemMessageSequence = 0;
  private noticeSequence = 0;
  private readonly noticeTimers = new Map<string, number>();
  private readonly recentNoticeAt = new Map<string, number>();
  private readonly sfx = new SfxPlayer();

  constructor(
    container: HTMLElement,
    bridge: WorldBridge,
    options: WorldSessionOptions,
    updateState: (updater: (previous: SessionState) => SessionState) => void,
  ) {
    this.container = container;
    this.bridge = bridge;
    this.options = options;
    this.mapId = options.character.mapId;
    this.updateState = updateState;
    this.bridge.onMoveRequest = (tile) => {
      this.moveTo(tile);
    };
    this.bridge.onStopRequest = () => {
      this.stopMovement();
    };
    this.bridge.onAttackRequest = (targetId) => {
      this.attack(targetId);
    };
    this.bridge.onSkillRequest = (skillId, targetId) => {
      this.castSkill(skillId, targetId);
    };
    this.bridge.onTargetChange = (targetId) => {
      this.updateState((previous) => ({ ...previous, selectedTargetId: targetId }));
    };
    this.bridge.onPickupRequest = (dropId) => {
      this.pickup(dropId);
    };
    this.bridge.onNpcInteract = (npcId) => {
      this.interactNpc(npcId);
    };
  }

  start(): void {
    this.game = createWorldGame(this.container, this.bridge, mapBundleFor(this.mapId));
    this.installDebugHooks();

    const characterId = this.options.character.id;
    this.client = new WorldClient({
      url: resolveGameServerUrl(),
      characterId,
      mapId: this.mapId,
      requestTicket: this.options.requestTicket,
      roomPreference: loadRoomPreference(),
      freshTransfers: loadFreshTransfers(),
      callbacks: {
        onSnapshot: (snapshot) => {
          this.bridge.pushSnapshot({ snapshot, selfId: characterId });
          if (import.meta.env.DEV) {
            const debug = window.__webLegendDebug;
            if (debug !== undefined) {
              debug.lastSnapshotAt = Date.now();
              // Record the first moving snapshot after the probe is reset, so
              // the E2E log shows the update that made the move visible.
              if (
                snapshot.players.some((player) => player.moving) &&
                (debug.lastMovingSnapshotAt === undefined || debug.lastMovingSnapshotAt === 0)
              ) {
                debug.lastMovingSnapshotAt = Date.now();
              }
            }
          }
          this.latestLoot = snapshot.loot;
          this.latestSnapshot = snapshot;
          this.advanceLootApproach();
          this.updateState((previous) => ({
            ...previous,
            mapId: snapshot.mapId,
            instanceId: snapshot.instanceId,
            players: snapshot.players,
            monsters: snapshot.monsters,
            loot: snapshot.loot,
            serverTick: snapshot.tick,
            roomPlayerCount: snapshot.playerCount,
            selfId: characterId,
          }));
        },
        onStatus: (status, detail) => {
          if (status === 'reconnecting') {
            // The room drops guidance on disconnect; re-issue it after join.
            this.autoQuestSentMapId = null;
          }
          this.updateState((previous) => ({
            ...previous,
            status,
            detail,
            // A successful (re)join clears a previous moderator disconnect.
            ...(status === 'connected' ? { kicked: null } : {}),
          }));
          if (status === 'connected') {
            this.sendAutoQuestIntent();
          }
        },
        onRoom: (roomId) => {
          this.updateState((previous) => ({ ...previous, roomId }));
        },
        onAck: (ack) => {
          this.bridge.pushAck(ack);
          if (import.meta.env.DEV) {
            const debug = window.__webLegendDebug;
            if (debug !== undefined) {
              debug.lastAckAt = Date.now();
            }
          }
        },
        onRejected: (rejected) => {
          if (
            this.lootApproach !== null &&
            (rejected.code === 'UNREACHABLE' ||
              rejected.code === 'INVALID_TARGET' ||
              rejected.code === 'PLAYER_DEAD' ||
              rejected.code === 'INVALID_SESSION')
          ) {
            this.lootApproach = null;
          }
          if (this.autoQuestPending !== null) {
            this.autoQuestPending = null;
          }
          if (
            this.pendingNavCommandId !== null &&
            rejected.commandId === this.pendingNavCommandId
          ) {
            this.pendingNavCommandId = null;
            this.cancelAutoQuestLocally();
          } else if (this.autoClaimSent) {
            // The arrival hand-off failed (bag full, moved away, ...); stop
            // automation and let the player claim from the panel.
            this.autoClaimSent = false;
            this.cancelAutoQuestLocally();
          } else if (this.autoAcceptSent) {
            // The giver rejected the arrival hand-off; stop guiding and let
            // the player retry from the quest panel.
            this.autoAcceptSent = false;
            this.stopQuestNavigation();
          }
          this.pushNotice('warning', rejected.message);
        },
        onChat: (message) => {
          this.updateState((previous) => ({
            ...previous,
            messages: [...previous.messages, message].slice(-MAX_CHAT_MESSAGES),
          }));
        },
        onCombatProfile: (profile) => {
          // A fresh room starts with potions enabled; restore a disabled
          // preference before the player can start a quest hunt on this map.
          if (!this.autoPotionSynced) {
            this.autoPotionSynced =
              this.autoPotionEnabled || this.client?.sendAutoPotion(false) === true;
          }
          this.updateState((previous) => ({
            ...previous,
            combatProfile: profile,
            shield:
              profile.shield !== undefined && profile.shield > 0
                ? { amount: profile.shield }
                : null,
          }));
        },
        onCombatEvent: (event) => {
          this.bridge.pushCombatEvent(event);
          this.playCombatSfx(event, characterId);
          if (import.meta.env.DEV) {
            const debug = window.__webLegendDebug;
            if (debug !== undefined) {
              debug.lastCombatEventAt = Date.now();
            }
          }
          this.updateState((previous) => {
            // Deduplicate first: the cooldown and shield bookkeeping below is
            // not idempotent if the same event ever arrives twice.
            if (previous.combatLog.some((entry) => entry.id === event.eventId)) {
              return previous;
            }
            let next = previous;
            if (
              event.kind === 'attack' &&
              event.sourceId === characterId &&
              event.skillId !== undefined
            ) {
              const skill = previous.combatProfile?.skills.find(
                (candidate) => candidate.id === event.skillId,
              );
              if (skill !== undefined) {
                next = {
                  ...next,
                  skillCooldowns: {
                    ...next.skillCooldowns,
                    [skill.id]: Date.now() + skill.cooldownMs,
                  },
                };
              }
            }
            if (event.kind === 'shield' && event.targetId === characterId) {
              next = {
                ...next,
                shield: event.amount > 0 ? { amount: event.amount } : null,
              };
            } else if (
              event.kind === 'hit' &&
              event.targetId === characterId &&
              event.absorbed !== undefined &&
              event.absorbed > 0 &&
              next.shield !== null
            ) {
              const remaining = Math.max(0, next.shield.amount - event.absorbed);
              next = { ...next, shield: remaining > 0 ? { amount: remaining } : null };
            }
            const logEntry = combatLogFor(next, event, characterId);
            if (logEntry !== null) {
              next = { ...next, combatLog: [...next.combatLog, logEntry].slice(-MAX_COMBAT_LOG) };
            }
            if (event.kind === 'death' && event.entityId === characterId) {
              next = {
                ...next,
                reviveAt: Date.now() + Math.max(0, event.reviveInMs ?? 3_000),
              };
            } else if (event.kind === 'respawn' && event.entityId === characterId) {
              next = { ...next, reviveAt: null };
            }
            return next;
          });
        },
        onTransfer: (mapId, roomId) => {
          this.handleTransfer(mapId, roomId);
        },
        onLatency: (latencyMs) => {
          this.updateState((previous) => ({ ...previous, latencyMs }));
        },
        onInventory: (snapshot) => {
          this.inventory = snapshot;
          this.updateState((previous) => ({ ...previous, inventory: snapshot }));
        },
        onShopCatalog: (catalog) => {
          this.shopCatalog = catalog;
          this.updateState((previous) => ({ ...previous, shopCatalog: catalog }));
        },
        onAuctionSnapshot: (auction) => {
          this.updateState((previous) => ({ ...previous, auction }));
        },
        onMailSnapshot: (mail) => {
          this.updateState((previous) => ({ ...previous, mail }));
        },
        onQuestSnapshot: (snapshot) => {
          // Collect progress arrives through snapshots (bag changes), not
          // quest updates; compare with the previous list so the player still
          // gets the same progress/completion feedback (ADR-040).
          const previous = new Map(this.quests.map((quest) => [quest.questId, quest]));
          this.quests = snapshot.quests;
          this.syncReachMarkers();
          this.updateState((state) => ({ ...state, quests: snapshot.quests }));
          for (const quest of snapshot.quests) {
            const before = previous.get(quest.questId);
            if (before === undefined) {
              continue;
            }
            if (before.status !== 'completed' && quest.status === 'completed') {
              this.pushNotice(
                'info',
                `任务完成：${quest.title}，点击「回去交付」自动返回${quest.giverNpcName}`,
              );
            } else if (
              before.status === 'active' &&
              quest.status === 'active' &&
              quest.progress > before.progress
            ) {
              this.pushNotice(
                'info',
                `任务进度：${quest.title} ${questObjectiveProgressLabel(
                  quest.objective,
                  quest.progress,
                )}`,
              );
            }
          }
          this.sendAutoQuestIntent();
        },
        onQuestUpdate: (update) => {
          const previous = this.quests.find((quest) => quest.questId === update.quest.questId);
          this.quests =
            previous === undefined
              ? [...this.quests, update.quest]
              : this.quests.map((quest) =>
                  quest.questId === update.quest.questId ? update.quest : quest,
                );
          this.syncReachMarkers();
          this.updateState((prev) => ({ ...prev, quests: this.quests }));

          if (
            update.quest.status === 'active' &&
            update.quest.progress > (previous?.progress ?? 0)
          ) {
            this.pushNotice(
              'info',
              `任务进度：${update.quest.title} ${questObjectiveProgressLabel(
                update.quest.objective,
                update.quest.progress,
              )}`,
            );
          }
          if (previous?.status !== 'completed' && update.quest.status === 'completed') {
            this.pushNotice(
              'info',
              `任务完成：${update.quest.title}，点击「回去交付」自动返回${update.quest.giverNpcName}`,
            );
          }
          if (previous?.status !== 'claimed' && update.quest.status === 'claimed') {
            const rewardParts = [
              update.quest.rewards.exp > 0 ? `经验 ${String(update.quest.rewards.exp)}` : '',
              update.quest.rewards.gold > 0 ? `金币 ${String(update.quest.rewards.gold)}` : '',
              ...update.quest.rewards.items.map((item) => `${item.name}×${String(item.quantity)}`),
            ].filter((part) => part.length > 0);
            this.pushNotice(
              'info',
              `任务已交付：${update.quest.title}${
                rewardParts.length === 0 ? '' : `（${rewardParts.join('，')}）`
              }`,
            );
          }
          if (this.autoQuestPending === update.quest.questId) {
            this.autoQuestPending = null;
            if (update.quest.status === 'active') {
              this.navigateQuest(update.quest.questId, 'hunt');
            }
          }
          if (this.autoQuest?.questId === update.quest.questId) {
            if (update.quest.status === 'completed' && this.autoQuest.purpose === 'hunt') {
              // The player decides when to return; the server stops the hunt.
              this.autoQuest = null;
              this.autoQuestSentMapId = null;
              this.pendingNavCommandId = null;
            } else if (update.quest.status === 'claimed') {
              this.cancelAutoQuestLocally();
            }
          }
        },
        onQuestNavigation: (navigation) => {
          if (navigation.status === 'arrived' && navigation.purpose === 'accept') {
            const quest = this.quests.find((entry) => entry.questId === navigation.questId);
            if (quest !== undefined && quest.status === 'available' && !this.autoAcceptSent) {
              this.autoAcceptSent = true;
              this.acceptQuest(navigation.questId, true);
              this.pushNotice('info', `已到达${quest.giverNpcName}，正在接取…`);
            }
            this.updateState((prev) => ({ ...prev, questNavigation: navigation }));
            return;
          }
          if (navigation.status === 'arrived' && navigation.purpose === 'return') {
            const quest = this.quests.find((entry) => entry.questId === navigation.questId);
            if (quest !== undefined && quest.status === 'completed' && !this.autoClaimSent) {
              this.autoClaimSent = true;
              this.claimQuest(navigation.questId);
              this.pushNotice('info', `已到达${quest.giverNpcName}，正在交付…`);
            }
            this.updateState((prev) => ({ ...prev, questNavigation: navigation }));
            return;
          }
          if (navigation.status === 'stopped') {
            const hadIntent = this.autoQuest !== null;
            this.autoQuest = null;
            this.autoQuestSentMapId = null;
            this.pendingNavCommandId = null;
            this.autoClaimSent = false;
            this.autoAcceptSent = false;
            this.updateState((prev) => ({ ...prev, questNavigation: null }));
            if (hadIntent && navigation.reason !== undefined && navigation.reason !== 'manual') {
              this.pushNotice('warning', questNavigationStopMessage(navigation.reason));
            }
            return;
          }
          if (navigation.status === 'completed') {
            this.autoQuest = null;
            this.autoQuestSentMapId = null;
            this.pendingNavCommandId = null;
            this.autoAcceptSent = false;
            this.updateState((prev) => ({ ...prev, questNavigation: null }));
            return;
          }
          this.updateState((prev) => ({ ...prev, questNavigation: navigation }));
        },
        onPartySnapshot: (snapshot) => {
          this.party = snapshot.party;
          // A roster update means the invite was accepted or withdrawn.
          if (snapshot.party !== null) {
            this.clearPartyInvite();
          }
          this.updateState((previous) => ({ ...previous, party: snapshot.party }));
          this.syncPartyMarkers();
        },
        onPartyInvite: (invite) => {
          this.partyInvite = invite;
          if (this.partyInviteTimer !== null) {
            window.clearTimeout(this.partyInviteTimer);
          }
          const remaining = Math.max(0, invite.expiresAt - Date.now());
          this.partyInviteTimer = window.setTimeout(() => {
            this.partyInviteTimer = null;
            this.clearPartyInvite();
          }, remaining);
          this.updateState((previous) => ({ ...previous, partyInvite: invite }));
        },
        onFriendSnapshot: (snapshot) => {
          this.friends = snapshot;
          this.updateState((previous) => ({ ...previous, friends: snapshot }));
        },
        onFriendPresence: (presence) => {
          this.applyFriendPresence(presence);
        },
        onFriendRefresh: () => {
          // The server can only tell us that something changed; the snapshot
          // carries the merged presence and request state.
          this.client?.sendFriendList();
        },
        onGuildSnapshot: (snapshot) => {
          this.guild = snapshot.guild;
          this.lastGuildApplications = snapshot.applications;
          if (snapshot.guild !== null) {
            this.clearGuildInvite();
            this.guildDirectory = null;
            this.updateState((previous) => ({
              ...previous,
              guild: snapshot.guild,
              guildDirectory: null,
              guildApplications: snapshot.applications,
            }));
            return;
          }
          this.updateState((previous) => ({
            ...previous,
            guild: null,
            guildApplications: [],
          }));
        },
        onGuildInvite: (invite) => {
          this.guildInvite = invite;
          if (this.guildInviteTimer !== null) {
            window.clearTimeout(this.guildInviteTimer);
          }
          const remaining = Math.max(0, invite.expiresAt - Date.now());
          this.guildInviteTimer = window.setTimeout(() => {
            this.guildInviteTimer = null;
            this.clearGuildInvite();
          }, remaining);
          this.updateState((previous) => ({ ...previous, guildInvite: invite }));
        },
        onGuildPresence: (presence) => {
          this.applyGuildPresence(presence);
        },
        onGuildRefresh: () => {
          this.client?.sendGuildList();
          if (this.guild === null) {
            this.client?.sendGuildDirectory();
          }
        },
        onGuildDirectory: (directory) => {
          this.guildDirectory = directory.guilds;
          this.updateState((previous) => ({
            ...previous,
            guildDirectory: directory.guilds,
          }));
        },
        onTradeInvite: (invite) => {
          this.tradeInvite = invite;
          if (this.tradeInviteTimer !== null) {
            window.clearTimeout(this.tradeInviteTimer);
          }
          const remaining = Math.max(0, invite.expiresAt - Date.now());
          this.tradeInviteTimer = window.setTimeout(() => {
            this.tradeInviteTimer = null;
            this.clearTradeInvite();
          }, remaining);
          this.updateState((previous) => ({ ...previous, tradeInvite: invite }));
        },
        onTradeState: (trade) => {
          this.trade = trade;
          this.clearTradeInvite();
          if (trade.status === 'completed') {
            this.pushNotice('info', '交易完成，物品和金币已到账');
          } else if (trade.status === 'cancelled') {
            const messages: Record<string, string> = {
              declined: '对方拒绝了交易邀请',
              player_left: '对方离开了地图，交易已取消',
              player_dead: '角色倒下，交易已取消',
              out_of_range: '双方距离太远，交易已取消',
              failed: '交易已取消',
            };
            const reason = trade.closeReason ?? 'cancelled';
            this.pushNotice('warning', messages[reason] ?? '交易已取消');
          }
          this.updateState((previous) => ({ ...previous, trade }));
        },
        onDungeonSnapshot: (snapshot) => {
          this.updateState((previous) => ({ ...previous, dungeonStatus: snapshot }));
        },
        onRankingSnapshot: (snapshot) => {
          this.updateState((previous) => ({ ...previous, ranking: snapshot }));
        },
        onAssetResult: (result) => {
          this.inventory = result.snapshot;
          if (import.meta.env.DEV) {
            const debug = window.__webLegendDebug;
            if (debug !== undefined) {
              debug.lastAssetResultAt = Date.now();
            }
          }
          this.updateState((previous) => ({ ...previous, inventory: result.snapshot }));
        },
        onEnhancementResult: (result) => {
          this.sfx.play('levelup');
          this.pulseBag();
          const cost = [`${String(result.goldSpent)} 金币`];
          if (result.materialSpent > 0) {
            cost.push(`${String(result.materialSpent)} 强化石`);
          }
          this.pushNotice(
            'info',
            `强化成功：${result.name} +${String(result.level)}（消耗 ${cost.join('、')}）`,
          );
          this.updateState((previous) => ({
            ...previous,
            combatLog: [
              ...previous.combatLog,
              {
                id: `enhance-${result.itemId}-${String(result.level)}-${String(result.serverTime)}`,
                text: `强化成功：${result.name} +${String(result.level)}`,
                tone: 'system' as const,
                at: Date.now(),
              },
            ].slice(-MAX_COMBAT_LOG),
          }));
        },
        onProgress: (progress) => {
          const next = withProgress(this.inventory, progress);
          this.inventory = next;
          this.updateState((previous) => ({
            ...previous,
            inventory: next ?? previous.inventory,
          }));
        },
        onLevelUp: (levelUp) => {
          this.sfx.play('levelup');
          if (this.levelBannerTimer !== null) {
            window.clearTimeout(this.levelBannerTimer);
          }
          this.updateState((previous) => ({
            ...previous,
            levelUpNotice: levelUp,
            combatLog: [
              ...previous.combatLog,
              {
                id: `level-${String(levelUp.level)}-${String(levelUp.serverTime)}`,
                text: `你升到了 Lv.${String(levelUp.level)}，生命与法力已恢复`,
                tone: 'system' as const,
                at: Date.now(),
              },
            ].slice(-MAX_COMBAT_LOG),
          }));
          this.levelBannerTimer = window.setTimeout(() => {
            this.levelBannerTimer = null;
            this.updateState((previous) => ({ ...previous, levelUpNotice: null }));
          }, 3_500);
        },
        onLootClaimed: (claimed) => {
          this.sfx.play('loot');
          this.bridge.playLootClaim(claimed);
          if (claimed.claimerId === characterId) {
            this.pulseBag();
          }
          this.updateState((previous) => ({
            ...previous,
            combatLog: [...previous.combatLog, lootLogEntry(claimed, characterId)].slice(
              -MAX_COMBAT_LOG,
            ),
          }));
        },
        onKicked: (notice) => {
          this.updateState((previous) => ({
            ...previous,
            status: 'disconnected',
            detail: notice.kind === 'banned' ? '账号已被封禁' : '已被管理员移出世界',
            kicked: notice,
          }));
        },
        onSystemNotice: (notice) => {
          this.systemMessageSequence += 1;
          const entry: SystemMessageEntry = {
            id: `system-${String(notice.serverTime)}-${String(this.systemMessageSequence)}`,
            kind: notice.kind,
            message: notice.message,
            at: Date.now(),
          };
          this.updateState((previous) => ({
            ...previous,
            systemMessages: [...previous.systemMessages, entry].slice(-MAX_SYSTEM_MESSAGES),
          }));
          if (notice.kind !== 'info' || notice.toast === true) {
            this.pushNotice(notice.kind, notice.message);
          }
        },
        onCombatTargetChanged: (state) => {
          this.bridge.applyCombatTargetChanged(state);
          this.updateState((previous) => ({
            ...previous,
            autoAttack: state,
            selectedTargetId: state.targetId ?? previous.selectedTargetId,
          }));
        },
        onPotionUsed: (potion) => {
          this.bridge.showPotionHeal(potion.healedHp, potion.healedMp);
          this.updateState((previous) => ({
            ...previous,
            lastPotion: {
              name: potion.name,
              healedHp: potion.healedHp,
              healedMp: potion.healedMp,
              at: Date.now(),
            },
          }));
        },
      },
    });

    void this.client.start();
  }

  moveTo(tile: TilePoint): void {
    // A manual move wins over a pending far-loot approach.
    this.lootApproach = null;
    if (import.meta.env.DEV) {
      const debug = window.__webLegendDebug;
      if (debug !== undefined) {
        debug.lastMoveIntentAt = Date.now();
      }
    }
    if (this.client?.sendMove(tile) === true) {
      this.commandCount += 1;
      this.cancelAutoQuestLocally();
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
  }

  /** Stops movement and auto-attack; the server keeps the current position. */
  stopMovement(): boolean {
    this.lootApproach = null;
    const sent = this.client?.sendMoveStop() ?? false;
    if (sent) {
      this.commandCount += 1;
      this.cancelAutoQuestLocally();
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  /** Locks the target; the server keeps swinging until told to stop. */
  attack(targetId: string): boolean {
    this.lootApproach = null;
    const sent = this.client?.sendEngage(targetId, this.autoPotionEnabled) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.cancelAutoQuestLocally();
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
      if (import.meta.env.DEV) {
        const debug = window.__webLegendDebug;
        if (debug !== undefined) {
          debug.lastAttackIntentAt = Date.now();
        }
      }
    }
    return sent;
  }

  /**
   * Test-only: one direct basic swing, bypassing the server-owned auto loop.
   * The animation E2E uses it so auto-cast skills cannot reclassify the clip.
   */
  basicAttack(targetId: string): boolean {
    return this.client?.sendBasicAttack(targetId) ?? false;
  }

  stopAutoAttack(): boolean {
    const sent = this.client?.sendAutoAttackStop() ?? false;
    if (sent) {
      this.commandCount += 1;
      this.cancelAutoQuestLocally();
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  resumeAutoAttack(): boolean {
    const sent = this.client?.sendAutoAttackStart(undefined, this.autoPotionEnabled) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  /**
   * Flips the auto-potion preference. The server keeps it per session; the
   * browser only mirrors the choice and remembers it between visits.
   */
  toggleAutoPotion(): boolean {
    const enabled = !this.autoPotionEnabled;
    this.autoPotionEnabled = enabled;
    storeAutoPotionPreference(enabled);
    this.updateState((previous) => ({ ...previous, autoPotionEnabled: enabled }));
    const sent = this.client?.sendAutoPotion(enabled) ?? false;
    if (sent) {
      this.autoPotionSynced = true;
    }
    return sent;
  }

  selectTarget(monsterId: string): void {
    this.bridge.selectTarget(monsterId);
  }

  castSkill(skillId: string, targetId: string): boolean {
    this.lootApproach = null;
    const sent = this.client?.sendSkill(skillId, targetId) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  /**
   * Picking a drop from out of range walks there first (ADR-041). The lock and
   * the final distance are still enforced by the server.
   */
  pickup(dropId: string): boolean {
    const drop = this.latestLoot.find((entry) => entry.dropId === dropId);
    if (drop === undefined) {
      return false;
    }
    const now = Date.now();
    if (lootIsLocked(drop, now)) {
      this.pushNotice('info', lootLockLabel(drop, now) ?? '物品仍在争夺保护中');
      return false;
    }
    const self = this.latestSnapshot?.players.find(
      (player) => player.playerId === this.options.character.id,
    );
    if (self !== undefined && !withinPickupRange(self, drop)) {
      this.moveTo(lootTile(drop));
      this.lootApproach = { dropId, expiresAt: now + LOOT_APPROACH_TIMEOUT_MS };
      this.pushNotice('info', `正在走向${drop.displayName}…`);
      return true;
    }
    return this.sendPickup(dropId);
  }

  private sendPickup(dropId: string): boolean {
    const sent = this.client?.sendPickup(dropId) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  /** Brief bag glow after the local player receives a drop (ADR-041). */
  private pulseBag(): void {
    if (this.bagPulseTimer !== null) {
      window.clearTimeout(this.bagPulseTimer);
    }
    this.updateState((previous) => ({ ...previous, bagPulse: true }));
    this.bagPulseTimer = window.setTimeout(() => {
      this.bagPulseTimer = null;
      this.updateState((previous) => ({ ...previous, bagPulse: false }));
    }, 650);
  }

  /** Completes a far-click pickup once the snapshot shows the player in range. */
  private advanceLootApproach(): void {
    const approach = this.lootApproach;
    if (approach === null) {
      return;
    }
    const now = Date.now();
    if (now > approach.expiresAt) {
      this.lootApproach = null;
      return;
    }
    const self = this.latestSnapshot?.players.find(
      (player) => player.playerId === this.options.character.id,
    );
    const drop = this.latestLoot.find((entry) => entry.dropId === approach.dropId);
    if (self === undefined || !self.alive || drop === undefined) {
      this.lootApproach = null;
      return;
    }
    if (lootIsLocked(drop, now)) {
      this.pushNotice('info', lootLockLabel(drop, now) ?? '物品仍在争夺保护中');
      this.lootApproach = null;
      return;
    }
    if (withinPickupRange(self, drop)) {
      this.lootApproach = null;
      this.sendPickup(drop.dropId);
    }
  }

  equip(itemId: string): boolean {
    const sent = this.client?.sendEquip(itemId) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  unequip(slot: EquipmentSlot): boolean {
    const sent = this.client?.sendUnequip(slot) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  enhance(itemId: string): boolean {
    const sent = this.client?.sendEnhance(itemId) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  consumeItem(itemId: string): boolean {
    const sent = this.client?.sendUse(itemId) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  interactNpc(npcId: string): void {
    const self = this.latestSnapshot?.players.find(
      (player) => player.playerId === this.options.character.id,
    );
    if (self === undefined) {
      return;
    }
    const merchant = this.shopCatalog?.merchants.find((entry) => entry.id === npcId);
    if (merchant !== undefined) {
      const distance = Math.hypot(
        self.x / TILE_UNITS - merchant.tile.x,
        self.y / TILE_UNITS - merchant.tile.y,
      );
      if (distance > SHOP_RANGE_TILES) {
        this.pushNotice('warning', `走近${merchant.name}后再交易`);
        return;
      }
      this.shopRequestSequence += 1;
      this.updateState((previous) => ({
        ...previous,
        shopRequest: { npcId, seq: this.shopRequestSequence },
      }));
      return;
    }

    const mailbox = mapBundleFor(this.mapId).manifest.npcPoints.find(
      (entry) => entry.id === npcId && entry.role === 'mailbox',
    );
    if (mailbox !== undefined) {
      const distance = Math.hypot(
        Math.floor(self.x / TILE_UNITS) - mailbox.tile.x,
        Math.floor(self.y / TILE_UNITS) - mailbox.tile.y,
      );
      if (distance > MAIL_DEFAULT_RANGE_TILES) {
        this.pushNotice('warning', `走近${mailbox.name}后再查看邮件`);
        return;
      }
      this.mailRequestSequence += 1;
      this.updateState((previous) => ({
        ...previous,
        mailRequest: { npcId, seq: this.mailRequestSequence },
      }));
      return;
    }

    const auctioneer = mapBundleFor(this.mapId).manifest.npcPoints.find(
      (entry) => entry.id === npcId && entry.role === 'auctioneer',
    );
    if (auctioneer !== undefined) {
      const distance = Math.hypot(
        Math.floor(self.x / TILE_UNITS) - auctioneer.tile.x,
        Math.floor(self.y / TILE_UNITS) - auctioneer.tile.y,
      );
      if (distance > AUCTION_DEFAULT_RANGE_TILES) {
        this.pushNotice('warning', `走近${auctioneer.name}后再使用拍卖行`);
        return;
      }
      this.auctionRequestSequence += 1;
      this.updateState((previous) => ({
        ...previous,
        auctionRequest: { npcId, seq: this.auctionRequestSequence },
      }));
      return;
    }

    const dungeon = findDungeonByEntryNpc(this.mapId, npcId);
    if (dungeon !== undefined) {
      const npc = mapBundleFor(this.mapId).manifest.npcPoints.find((entry) => entry.id === npcId);
      if (npc === undefined) {
        return;
      }
      const distance = Math.hypot(
        self.x / TILE_UNITS - npc.tile.x,
        self.y / TILE_UNITS - npc.tile.y,
      );
      if (distance > DUNGEON_ENTRY_RANGE_TILES) {
        this.pushNotice('warning', `走近${npc.name}后再开启副本`);
        return;
      }
      this.dungeonRequestSequence += 1;
      this.updateState((previous) => ({
        ...previous,
        dungeonRequest: { npcId, seq: this.dungeonRequestSequence },
      }));
      return;
    }

    const quest = this.quests.find((entry) => entry.giverNpcId === npcId);
    if (quest === undefined) {
      return;
    }
    const npc = mapBundleFor(this.mapId).manifest.npcPoints.find((entry) => entry.id === npcId);
    if (npc === undefined) {
      return;
    }
    const distance = Math.hypot(self.x / TILE_UNITS - npc.tile.x, self.y / TILE_UNITS - npc.tile.y);
    if (distance > QUEST_NPC_RANGE_TILES) {
      this.pushNotice('warning', `走近${npc.name}后再交谈`);
      return;
    }
    this.questRequestSequence += 1;
    this.updateState((previous) => ({
      ...previous,
      questRequest: { npcId, seq: this.questRequestSequence },
    }));
  }

  /** Opens an instance through the leader's party; the server owns the checks. */
  enterDungeon(npcId: string): boolean {
    const sent = this.client?.sendDungeonEnter(npcId) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  /** Returns from an instance to its entrance. */
  leaveDungeon(): boolean {
    const sent = this.client?.sendDungeonLeave() ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  /** Read-only: asks the server how many entries remain behind this gate. */
  requestDungeonStatus(npcId: string): boolean {
    return this.client?.sendDungeonStatus(npcId) ?? false;
  }

  /** Asks the server to accept a quest at its giver; the server re-checks range. */
  acceptQuest(questId: string, huntAfter = false): boolean {
    const sent = this.client?.sendQuestAccept(questId) ?? false;
    if (sent) {
      this.commandCount += 1;
      if (huntAfter) {
        this.autoQuestPending = questId;
      }
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  /** Turns in a completed quest; rewards commit server-side before the update. */
  claimQuest(questId: string): boolean {
    const sent = this.client?.sendQuestClaim(questId) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  /**
   * Starts server-authored quest guidance (ADR-039): the server walks the
   * character to the target or giver, and the browser only renders the state.
   */
  navigateQuest(questId: string, purpose: QuestNavigationPurpose): boolean {
    if (purpose === 'stop') {
      const sent = this.client?.sendQuestNavigate(questId, 'stop') ?? null;
      this.cancelAutoQuestLocally();
      return sent !== null;
    }
    const commandId = this.client?.sendQuestNavigate(questId, purpose) ?? null;
    if (commandId === null) {
      return false;
    }
    this.autoQuest = { questId, purpose };
    this.autoQuestSentMapId = this.mapId;
    this.autoClaimSent = false;
    this.autoAcceptSent = false;
    this.pendingNavCommandId = commandId;
    this.updateState((previous) => ({
      ...previous,
      questNavigation: { questId, purpose, status: 'moving', serverTime: Date.now() },
    }));
    return true;
  }

  stopQuestNavigation(): boolean {
    const intent = this.autoQuest;
    if (intent === null) {
      return false;
    }
    return this.navigateQuest(intent.questId, 'stop');
  }

  private cancelAutoQuestLocally(): void {
    const wasActive =
      this.autoQuest !== null ||
      this.autoQuestPending !== null ||
      this.autoQuestSentMapId !== null ||
      this.pendingNavCommandId !== null;
    this.autoQuest = null;
    this.autoQuestSentMapId = null;
    this.autoQuestPending = null;
    this.autoClaimSent = false;
    this.autoAcceptSent = false;
    this.pendingNavCommandId = null;
    if (wasActive) {
      this.updateState((previous) =>
        previous.questNavigation === null ? previous : { ...previous, questNavigation: null },
      );
    }
  }

  /** Re-issues the client's intent once the new room is joined. */
  private sendAutoQuestIntent(): void {
    const intent = this.autoQuest;
    if (intent === null || this.autoQuestSentMapId === this.mapId) {
      return;
    }
    const commandId = this.client?.sendQuestNavigate(intent.questId, intent.purpose) ?? null;
    if (commandId === null) {
      return;
    }
    this.autoQuestSentMapId = this.mapId;
    this.pendingNavCommandId = commandId;
  }

  /** Invites a visible player; the server re-checks distance, party size and state. */
  inviteToParty(targetPlayerId: string): boolean {
    const sent = this.client?.sendPartyInvite(targetPlayerId) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  acceptPartyInvite(): boolean {
    const invite = this.partyInvite;
    if (invite === null) {
      return false;
    }
    const sent = this.client?.sendPartyAccept(invite.inviteId) ?? false;
    if (sent) {
      this.clearPartyInvite();
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  declinePartyInvite(): boolean {
    const invite = this.partyInvite;
    if (invite === null) {
      return false;
    }
    const sent = this.client?.sendPartyDecline(invite.inviteId) ?? false;
    if (sent) {
      this.clearPartyInvite();
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  leaveParty(): boolean {
    if (this.party === null) {
      return false;
    }
    const sent = this.client?.sendPartyLeave() ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  /** Leader-only; the server re-checks leadership and membership. */
  transferPartyLeader(targetPlayerId: string): boolean {
    if (this.party === null) {
      return false;
    }
    const sent = this.client?.sendPartyTransferLeader(targetPlayerId) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  /** Leader-only; the server re-checks leadership and membership. */
  kickPartyMember(targetPlayerId: string): boolean {
    if (this.party === null) {
      return false;
    }
    const sent = this.client?.sendPartyKick(targetPlayerId) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  requestFriend(targetPlayerId: string): boolean {
    return this.sendFriendIntent(this.client?.sendFriendRequest(targetPlayerId) ?? false);
  }

  acceptFriendRequest(requestId: string): boolean {
    return this.sendFriendIntent(this.client?.sendFriendAccept(requestId) ?? false);
  }

  declineFriendRequest(requestId: string): boolean {
    return this.sendFriendIntent(this.client?.sendFriendDecline(requestId) ?? false);
  }

  removeFriend(friendPlayerId: string): boolean {
    return this.sendFriendIntent(this.client?.sendFriendRemove(friendPlayerId) ?? false);
  }

  /** Re-opens the panel with fresh online state; also used after a refresh. */
  refreshFriends(): boolean {
    return this.client?.sendFriendList() ?? false;
  }

  private sendFriendIntent(sent: boolean): boolean {
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  private applyFriendPresence(presence: FriendPresence): void {
    const current = this.friends;
    if (current === null) {
      return;
    }
    const friends = current.friends.map((friend) =>
      friend.playerId === presence.playerId
        ? {
            ...friend,
            online: presence.online,
            ...(presence.level === undefined ? {} : { level: presence.level }),
            ...(presence.classId === undefined ? {} : { classId: presence.classId }),
            ...(presence.alive === undefined ? {} : { alive: presence.alive }),
          }
        : friend,
    );
    const next = { ...current, friends };
    this.friends = next;
    this.updateState((previous) => ({ ...previous, friends: next }));
  }

  private clearPartyInvite(): void {
    if (this.partyInviteTimer !== null) {
      window.clearTimeout(this.partyInviteTimer);
      this.partyInviteTimer = null;
    }
    this.partyInvite = null;
    this.updateState((previous) => ({ ...previous, partyInvite: null }));
  }

  createGuild(name: string): boolean {
    return this.sendGuildIntent(this.client?.sendGuildCreate(name) ?? false);
  }

  /** Leader-only; the server re-checks leadership, realm, capacity and target. */
  inviteToGuild(targetPlayerId: string): boolean {
    return this.sendGuildIntent(this.client?.sendGuildInvite(targetPlayerId) ?? false);
  }

  acceptGuildInvite(): boolean {
    const invite = this.guildInvite;
    if (invite === null) {
      return false;
    }
    const sent = this.client?.sendGuildAccept(invite.inviteId) ?? false;
    if (sent) {
      this.clearGuildInvite();
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  declineGuildInvite(): boolean {
    const invite = this.guildInvite;
    if (invite === null) {
      return false;
    }
    const sent = this.client?.sendGuildDecline(invite.inviteId) ?? false;
    if (sent) {
      this.clearGuildInvite();
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  leaveGuild(): boolean {
    if (this.guild === null) {
      return false;
    }
    return this.sendGuildIntent(this.client?.sendGuildLeave() ?? false);
  }

  kickGuildMember(targetPlayerId: string): boolean {
    if (this.guild === null) {
      return false;
    }
    return this.sendGuildIntent(this.client?.sendGuildKick(targetPlayerId) ?? false);
  }

  disbandGuild(): boolean {
    if (this.guild === null) {
      return false;
    }
    return this.sendGuildIntent(this.client?.sendGuildDisband() ?? false);
  }

  refreshGuild(): boolean {
    return this.client?.sendGuildList() ?? false;
  }

  /** Directory is only meaningful while guildless, but harmless to refresh. */
  refreshGuildDirectory(): boolean {
    return this.client?.sendGuildDirectory() ?? false;
  }

  /** Read-only board refresh; the server names the realm from the character. */
  requestRanking(board: RankingBoard): boolean {
    return this.client?.sendRankingList(board) ?? false;
  }

  applyToGuild(guildId: string): boolean {
    if (this.guild !== null) {
      return false;
    }
    return this.sendGuildIntent(this.client?.sendGuildApply(guildId) ?? false);
  }

  acceptGuildApplication(applicationId: string): boolean {
    return this.sendGuildIntent(this.client?.sendGuildApplicationAccept(applicationId) ?? false);
  }

  declineGuildApplication(applicationId: string): boolean {
    return this.sendGuildIntent(this.client?.sendGuildApplicationDecline(applicationId) ?? false);
  }

  private sendGuildIntent(sent: boolean): boolean {
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  inviteToTrade(targetPlayerId: string): boolean {
    return this.sendTradeIntent(this.client?.sendTradeInvite(targetPlayerId) ?? false);
  }

  acceptTradeInvite(): boolean {
    const invite = this.tradeInvite;
    if (invite === null) {
      return false;
    }
    const sent = this.client?.sendTradeAccept(invite.inviteId) ?? false;
    if (sent) {
      this.clearTradeInvite();
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  declineTradeInvite(): boolean {
    const invite = this.tradeInvite;
    if (invite === null) {
      return false;
    }
    const sent = this.client?.sendTradeDecline(invite.inviteId) ?? false;
    if (sent) {
      this.clearTradeInvite();
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  /** Replaces the local item offer; omitted gold keeps the current amount. */
  setTradeOffer(itemIds: readonly string[], gold?: number): boolean {
    const trade = this.trade;
    if (trade === null || trade.status !== 'open') {
      return false;
    }
    return this.sendTradeIntent(
      this.client?.sendTradeOffer(trade.tradeId, itemIds, gold ?? trade.selfGold) ?? false,
    );
  }

  setTradeGold(gold: number): boolean {
    const trade = this.trade;
    if (trade === null || trade.status !== 'open') {
      return false;
    }
    return this.setTradeOffer(
      trade.selfItems.map((item) => item.itemId),
      gold,
    );
  }

  lockTrade(): boolean {
    const trade = this.trade;
    if (trade === null || trade.status !== 'open' || trade.selfLocked) {
      return false;
    }
    return this.sendTradeIntent(this.client?.sendTradeLock(trade.tradeId) ?? false);
  }

  cancelTrade(): boolean {
    const trade = this.trade;
    if (trade === null || trade.status !== 'open') {
      return false;
    }
    return this.sendTradeIntent(this.client?.sendTradeCancel(trade.tradeId) ?? false);
  }

  /** Dismisses a finished trade panel; the server already freed both players. */
  clearTrade(): void {
    if (this.trade === null) {
      return;
    }
    this.trade = null;
    this.updateState((previous) => ({ ...previous, trade: null }));
  }

  private sendTradeIntent(sent: boolean): boolean {
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  private clearTradeInvite(): void {
    if (this.tradeInviteTimer !== null) {
      window.clearTimeout(this.tradeInviteTimer);
      this.tradeInviteTimer = null;
    }
    if (this.tradeInvite === null) {
      return;
    }
    this.tradeInvite = null;
    this.updateState((previous) => ({ ...previous, tradeInvite: null }));
  }

  private applyGuildPresence(presence: GuildPresence): void {
    const current = this.guild;
    if (current === null) {
      return;
    }
    const members = current.members.map((member) =>
      member.playerId === presence.playerId
        ? {
            ...member,
            online: presence.online,
            ...(presence.level === undefined ? {} : { level: presence.level }),
            ...(presence.classId === undefined ? {} : { classId: presence.classId }),
            ...(presence.alive === undefined ? {} : { alive: presence.alive }),
          }
        : member,
    );
    const next = { ...current, members };
    this.guild = next;
    this.updateState((previous) => ({ ...previous, guild: next }));
  }

  /** Debug/E2E view; the visible list lives in SessionState. */
  private stateApplications(): GuildApplicationView[] {
    return this.lastGuildApplications;
  }

  private clearGuildInvite(): void {
    if (this.guildInviteTimer !== null) {
      window.clearTimeout(this.guildInviteTimer);
      this.guildInviteTimer = null;
    }
    this.guildInvite = null;
    this.updateState((previous) => ({ ...previous, guildInvite: null }));
  }

  shopBuy(merchantId: string, templateId: string, quantity: number): boolean {
    const sent = this.client?.sendShopBuy(merchantId, templateId, quantity) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  shopSell(merchantId: string, itemId: string, quantity: number): boolean {
    const sent = this.client?.sendShopSell(merchantId, itemId, quantity) ?? false;
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
    return sent;
  }

  browseAuction(npcId: string, filter: AuctionBrowseFilter = {}): boolean {
    const sent = this.client?.sendAuctionBrowse(npcId, filter) ?? false;
    this.trackAuctionCommand(sent);
    return sent;
  }

  sellAuctionItem(npcId: string, itemId: string, price: number): boolean {
    const sent = this.client?.sendAuctionSell(npcId, itemId, price) ?? false;
    this.trackAuctionCommand(sent);
    return sent;
  }

  buyAuctionListing(npcId: string, listingId: string): boolean {
    const sent = this.client?.sendAuctionBuy(npcId, listingId) ?? false;
    this.trackAuctionCommand(sent);
    return sent;
  }

  bidAuctionListing(npcId: string, listingId: string, amount: number): boolean {
    const sent = this.client?.sendAuctionBid(npcId, listingId, amount) ?? false;
    this.trackAuctionCommand(sent);
    return sent;
  }

  cancelAuctionListing(npcId: string, listingId: string): boolean {
    const sent = this.client?.sendAuctionCancel(npcId, listingId) ?? false;
    this.trackAuctionCommand(sent);
    return sent;
  }

  claimAuctionListing(npcId: string, listingId: string): boolean {
    const sent = this.client?.sendAuctionClaim(npcId, listingId) ?? false;
    this.trackAuctionCommand(sent);
    return sent;
  }

  private trackAuctionCommand(sent: boolean): void {
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
  }

  listMail(npcId: string): boolean {
    const sent = this.client?.sendMailList(npcId) ?? false;
    this.trackMailCommand(sent);
    return sent;
  }

  readMail(npcId: string, mailId: string): boolean {
    const sent = this.client?.sendMailRead(npcId, mailId) ?? false;
    this.trackMailCommand(sent);
    return sent;
  }

  claimMail(npcId: string, mailId: string): boolean {
    const sent = this.client?.sendMailClaim(npcId, mailId) ?? false;
    this.trackMailCommand(sent);
    return sent;
  }

  deleteMail(npcId: string, mailId: string): boolean {
    const sent = this.client?.sendMailDelete(npcId, mailId) ?? false;
    this.trackMailCommand(sent);
    return sent;
  }

  sendPlayerMail(
    npcId: string,
    fields: {
      recipientName: string;
      subject?: string;
      body?: string;
      gold: number;
      itemIds: string[];
    },
  ): boolean {
    const sent = this.client?.sendMailSend(npcId, fields) ?? false;
    this.trackMailCommand(sent);
    return sent;
  }

  private trackMailCommand(sent: boolean): void {
    if (sent) {
      this.commandCount += 1;
      this.updateState((previous) => ({ ...previous, commandCount: this.commandCount }));
    }
  }

  sendChat(text: string, channel: ChatChannel = 'map', targetPlayerId?: string): boolean {
    return this.client?.sendChat(text, channel, targetPlayerId) ?? false;
  }

  rejoin(): void {
    if (this.client === null) {
      this.start();
      return;
    }
    this.clearNotices();
    this.autoPotionSynced = false;
    this.updateState((previous) => ({
      ...previous,
      status: 'connecting',
      detail: '正在重新加入世界',
      kicked: null,
      autoAttack: null,
    }));
    void this.client.restart();
  }

  async leave(): Promise<void> {
    this.cancelAutoQuestLocally();
    const client = this.client;
    this.client = null;
    if (client !== null) {
      await client.stop();
    }
    this.updateState((previous) => ({
      ...previous,
      status: 'disconnected',
      detail: '已离开世界',
      players: [],
      kicked: null,
    }));
  }

  toggleSfx(): boolean {
    const muted = !this.sfx.isMuted;
    this.sfx.setMuted(muted);
    this.updateState((previous) => ({ ...previous, sfxMuted: muted }));
    return muted;
  }

  async dispose(): Promise<void> {
    this.removeDebugHooks();
    this.sfx.dispose();
    for (const timer of this.noticeTimers.values()) {
      window.clearTimeout(timer);
    }
    this.noticeTimers.clear();
    if (this.levelBannerTimer !== null) {
      window.clearTimeout(this.levelBannerTimer);
      this.levelBannerTimer = null;
    }
    if (this.bagPulseTimer !== null) {
      window.clearTimeout(this.bagPulseTimer);
      this.bagPulseTimer = null;
    }
    if (this.partyInviteTimer !== null) {
      window.clearTimeout(this.partyInviteTimer);
      this.partyInviteTimer = null;
    }
    if (this.guildInviteTimer !== null) {
      window.clearTimeout(this.guildInviteTimer);
      this.guildInviteTimer = null;
    }
    if (this.tradeInviteTimer !== null) {
      window.clearTimeout(this.tradeInviteTimer);
      this.tradeInviteTimer = null;
    }
    const client = this.client;
    this.client = null;
    if (client !== null) {
      await client.stop();
    }

    const game = this.game;
    this.game = null;
    game?.destroy(true);
  }

  /**
   * Rejection and warning toasts. The old single banner never cleared, so one
   * stray click covered the skill bar for the rest of the session (TD-CLI-02).
   */
  private pushNotice(kind: SessionNotice['kind'], message: string): void {
    const now = Date.now();
    // Deduplicate synchronously: React may defer the state updater, and the
    // dismissal timer must be scheduled in this call, not inside it.
    const previousAt = this.recentNoticeAt.get(message);
    if (previousAt !== undefined && now - previousAt < 1_500) {
      return;
    }
    for (const [key, at] of this.recentNoticeAt) {
      if (now - at >= 1_500) {
        this.recentNoticeAt.delete(key);
      }
    }
    this.recentNoticeAt.set(message, now);

    const id = `notice-${String(now)}-${String((this.noticeSequence += 1))}`;
    this.updateState((previous) => ({
      ...previous,
      notices: [...previous.notices, { id, kind, message, at: now }].slice(-3),
    }));
    const timer = window.setTimeout(() => {
      this.noticeTimers.delete(id);
      this.updateState((previous) => ({
        ...previous,
        notices: previous.notices.filter((notice) => notice.id !== id),
      }));
    }, 4_000);
    this.noticeTimers.set(id, timer);
  }

  private clearNotices(): void {
    for (const timer of this.noticeTimers.values()) {
      window.clearTimeout(timer);
    }
    this.noticeTimers.clear();
    this.updateState((previous) => ({ ...previous, notices: [] }));
  }

  private playCombatSfx(event: CombatEvent, characterId: string): void {
    switch (event.kind) {
      case 'attack':
        if (event.sourceId === characterId) {
          this.sfx.play('attack');
        }
        break;
      case 'hit':
        if (event.targetId === characterId) {
          this.sfx.play('hurt');
        } else if (event.sourceId === characterId) {
          this.sfx.play('hit');
        }
        break;
      case 'heal':
        if (event.targetId === characterId) {
          this.sfx.play('heal');
        }
        break;
      case 'shield':
        if (event.targetId === characterId && event.amount > 0) {
          this.sfx.play('heal');
        }
        break;
      case 'death':
        if (event.entityId === characterId) {
          this.sfx.play('death');
        } else if (event.killerId === characterId) {
          this.sfx.play('kill');
        }
        break;
      case 'respawn':
        if (event.entityId === characterId) {
          this.sfx.play('heal');
        }
        break;
      case 'telegraph':
        if (event.targetId === characterId) {
          this.sfx.play('warn');
        }
        break;
      default:
        break;
    }
  }

  private handleTransfer(mapId: string, roomId?: string): void {
    this.shopCatalog = null;
    this.quests = [];
    this.autoPotionSynced = false;
    this.party = null;
    this.partyInvite = null;
    // The server ends a face-to-face trade when either side changes map.
    this.trade = null;
    this.tradeInvite = null;
    if (this.tradeInviteTimer !== null) {
      window.clearTimeout(this.tradeInviteTimer);
      this.tradeInviteTimer = null;
    }
    // The guidance intent survives the transfer; the new room gets it again.
    this.autoQuestSentMapId = null;
    this.autoClaimSent = false;
    this.autoAcceptSent = false;
    this.pendingNavCommandId = null;
    if (this.partyInviteTimer !== null) {
      window.clearTimeout(this.partyInviteTimer);
      this.partyInviteTimer = null;
    }
    this.latestSnapshot = null;
    for (const timer of this.noticeTimers.values()) {
      window.clearTimeout(timer);
    }
    this.noticeTimers.clear();
    // Chat history, the friend snapshot and the party roster are conversation
    // state, not map state: a map transfer must keep them so scrollback and an
    // open whisper survive (TD-CLI-04). Map entities, combat and quests reset.
    this.updateState((previous) => ({
      ...previous,
      status: 'connecting',
      detail: '正在前往新的地图',
      mapId,
      players: [],
      monsters: [],
      loot: [],
      roomPlayerCount: 0,
      combatProfile: null,
      combatLog: [],
      selectedTargetId: null,
      skillCooldowns: {},
      shield: null,
      shopCatalog: null,
      shopRequest: null,
      auction: null,
      auctionRequest: null,
      mail: null,
      mailRequest: null,
      quests: [],
      questNavigation:
        this.autoQuest === null
          ? null
          : {
              questId: this.autoQuest.questId,
              purpose: this.autoQuest.purpose,
              status: 'moving',
              serverTime: Date.now(),
            },
      questRequest: null,
      dungeonRequest: null,
      dungeonStatus: null,
      partyInvite: null,
      trade: null,
      tradeInvite: null,
      levelUpNotice: null,
      notices: [],
      autoAttack: null,
      reviveAt: null,
    }));
    this.switchMap(mapId);
    if (this.client !== null) {
      void this.client.transferTo(mapId, roomId);
    }
  }

  private switchMap(mapId: string): void {
    this.mapId = mapId;
    const game = this.game;
    this.game = null;
    game?.destroy(true);
    this.bridge.reset();
    this.game = createWorldGame(this.container, this.bridge, mapBundleFor(mapId));
    this.syncReachMarkers();
    // The party survives a transfer, so the new scene gets the roster again.
    this.syncPartyMarkers();
  }

  /** Mirrors the active arrival objectives into the scene and minimap. */
  private syncReachMarkers(): void {
    this.bridge.setQuestMarkers(reachMarkersFor(this.quests, this.mapId));
  }

  /** Members are matched to scene visuals by id; other maps have no visual. */
  private syncPartyMarkers(): void {
    this.bridge.setPartyMembers(this.party?.members.map((member) => member.playerId) ?? []);
  }

  private installDebugHooks(): void {
    if (!import.meta.env.DEV) {
      return;
    }
    window.__webLegendDebug = {
      screenPointForTile: (tileX, tileY) => this.bridge.screenPointForTile({ x: tileX, y: tileY }),
      restartScene: () => this.bridge.restartScene(),
      sceneGeneration: () => this.bridge.sceneGeneration(),
      dropConnection: () => this.client?.dropConnection() ?? false,
      leaveWorld: () => this.leave(),
      currentMapId: () => this.client?.currentMapId ?? this.mapId,
      moveToTile: (tileX, tileY) => {
        this.moveTo({ x: tileX, y: tileY });
        return true;
      },
      attackMonster: (monsterId) => this.attack(monsterId),
      basicAttack: (monsterId) => this.basicAttack(monsterId),
      attackPlayer: (playerId) => {
        this.selectTarget(playerId);
        return this.attack(playerId);
      },
      stopAutoAttack: () => this.stopAutoAttack(),
      startAutoAttack: () => this.resumeAutoAttack(),
      toggleAutoPotion: () => this.toggleAutoPotion(),
      autoPotionEnabled: () => this.autoPotionEnabled,
      castSkill: (skillId, targetId) => this.castSkill(skillId, targetId),
      monsterScreenPoint: (monsterId) => this.bridge.monsterScreenPoint(monsterId),
      monsterWorldPoint: (monsterId) => this.bridge.monsterWorldPoint(monsterId),
      playerScreenPoint: (playerId) => this.bridge.playerScreenPoint(playerId),
      selfAppearance: () =>
        this.bridge.playerAppearance(this.options.character.id) ?? {
          textureKey: 'unknown',
          clip: 'idle',
          frame: '',
          facing: 2,
          row: 2,
          history: [],
        },
      selfId: () => this.options.character.id,
      selfUnitPosition: () => this.bridge.selfUnitPosition(),
      selfServerPosition: () => this.bridge.selfServerPosition(),
      playerAppearance: (playerId) => this.bridge.playerAppearance(playerId),
      monsterAppearance: (monsterId) => this.bridge.monsterAppearance(monsterId),
      activeTelegraphs: () => this.bridge.activeTelegraphs(),
      activeImpacts: () => this.bridge.activeImpacts(),
      npcScreenPoint: (npcId) => this.bridge.npcScreenPoint(npcId),
      questMarkers: () => this.bridge.questMarkers(),
      questMarkerScreenPoint: (questId) => this.bridge.questMarkerScreenPoint(questId),
      partyMarkerIds: () => this.bridge.partyMarkerIds(),
      interactNpc: (npcId) => this.interactNpc(npcId),
      enterDungeon: (npcId) => this.enterDungeon(npcId),
      leaveDungeon: () => this.leaveDungeon(),
      sendChat: (text, channel, targetPlayerId) => this.sendChat(text, channel, targetPlayerId),
      pickupDrop: (dropId) => this.pickup(dropId),
      equipItem: (itemId) => this.equip(itemId),
      unequipSlot: (slot) => this.unequip(slot),
      enhanceItem: (itemId) => this.enhance(itemId),
      useItem: (itemId) => this.consumeItem(itemId),
      buyFromShop: (merchantId, templateId, quantity) =>
        this.shopBuy(merchantId, templateId, quantity),
      sellToShop: (merchantId, itemId, quantity) => this.shopSell(merchantId, itemId, quantity),
      acceptQuest: (questId) => this.acceptQuest(questId),
      acceptQuestAndHunt: (questId) => this.acceptQuest(questId, true),
      claimQuest: (questId) => this.claimQuest(questId),
      navigateQuest: (questId, purpose) => this.navigateQuest(questId, purpose),
      questState: () => this.quests,
      questNavigationState: () => this.autoQuest,
      inviteToParty: (playerId) => this.inviteToParty(playerId),
      acceptPartyInvite: () => this.acceptPartyInvite(),
      declinePartyInvite: () => this.declinePartyInvite(),
      leaveParty: () => this.leaveParty(),
      transferPartyLeader: (playerId) => this.transferPartyLeader(playerId),
      kickPartyMember: (playerId) => this.kickPartyMember(playerId),
      requestFriend: (playerId) => this.requestFriend(playerId),
      acceptFriendRequest: (requestId) => this.acceptFriendRequest(requestId),
      declineFriendRequest: (requestId) => this.declineFriendRequest(requestId),
      removeFriend: (playerId) => this.removeFriend(playerId),
      refreshFriends: () => this.refreshFriends(),
      friendState: () => this.friends,
      guildState: () => this.guild,
      guildInviteState: () => this.guildInvite,
      guildDirectoryState: () => this.guildDirectory,
      guildApplicationsState: () => this.stateApplications(),
      applyToGuild: (guildId) => this.applyToGuild(guildId),
      acceptGuildApplication: (applicationId) => this.acceptGuildApplication(applicationId),
      declineGuildApplication: (applicationId) => this.declineGuildApplication(applicationId),
      createGuild: (name) => this.createGuild(name),
      inviteToGuild: (playerId) => this.inviteToGuild(playerId),
      acceptGuildInvite: () => this.acceptGuildInvite(),
      declineGuildInvite: () => this.declineGuildInvite(),
      leaveGuild: () => this.leaveGuild(),
      kickGuildMember: (playerId) => this.kickGuildMember(playerId),
      disbandGuild: () => this.disbandGuild(),
      partyState: () => this.party,
      partyInviteState: () => this.partyInvite,
      tradeState: () => this.trade,
      tradeInviteState: () => this.tradeInvite,
      lootDrops: () => this.latestLoot,
      lootScreenPoint: (dropId) => this.bridge.lootScreenPoint(dropId),
      lootIconFrame: (dropId) => this.bridge.lootIconFrame(dropId),
      labels: () => this.bridge.labels(),
      inventoryState: () => this.inventory,
    };
    this.debugInstalled = true;
  }

  private removeDebugHooks(): void {
    if (this.debugInstalled) {
      delete window.__webLegendDebug;
      this.debugInstalled = false;
    }
  }
}

export type WorldSessionControls = {
  state: SessionState;
  rejoin: () => void;
  sendChat: (text: string, channel?: ChatChannel, targetPlayerId?: string) => boolean;
  castSkill: (skillId: string, targetId: string) => boolean;
  selectTarget: (monsterId: string) => void;
  attack: (targetId: string) => boolean;
  stopAutoAttack: () => boolean;
  resumeAutoAttack: () => boolean;
  toggleAutoPotion: () => boolean;
  pickup: (dropId: string) => boolean;
  equip: (itemId: string) => boolean;
  unequip: (slot: EquipmentSlot) => boolean;
  enhance: (itemId: string) => boolean;
  consumeItem: (itemId: string) => boolean;
  shopBuy: (merchantId: string, templateId: string, quantity: number) => boolean;
  shopSell: (merchantId: string, itemId: string, quantity: number) => boolean;
  browseAuction: (npcId: string, filter?: AuctionBrowseFilter) => boolean;
  sellAuctionItem: (npcId: string, itemId: string, price: number) => boolean;
  buyAuctionListing: (npcId: string, listingId: string) => boolean;
  bidAuctionListing: (npcId: string, listingId: string, amount: number) => boolean;
  cancelAuctionListing: (npcId: string, listingId: string) => boolean;
  claimAuctionListing: (npcId: string, listingId: string) => boolean;
  listMail: (npcId: string) => boolean;
  readMail: (npcId: string, mailId: string) => boolean;
  claimMail: (npcId: string, mailId: string) => boolean;
  deleteMail: (npcId: string, mailId: string) => boolean;
  sendPlayerMail: (
    npcId: string,
    fields: {
      recipientName: string;
      subject?: string;
      body?: string;
      gold: number;
      itemIds: string[];
    },
  ) => boolean;
  acceptQuest: (questId: string) => boolean;
  acceptQuestAndHunt: (questId: string) => boolean;
  claimQuest: (questId: string) => boolean;
  navigateQuest: (questId: string, purpose: QuestNavigationPurpose) => boolean;
  stopQuestNavigation: () => boolean;
  enterDungeon: (npcId: string) => boolean;
  leaveDungeon: () => boolean;
  requestDungeonStatus: (npcId: string) => boolean;
  inviteToParty: (targetPlayerId: string) => boolean;
  acceptPartyInvite: () => boolean;
  declinePartyInvite: () => boolean;
  leaveParty: () => boolean;
  transferPartyLeader: (targetPlayerId: string) => boolean;
  kickPartyMember: (targetPlayerId: string) => boolean;
  requestFriend: (targetPlayerId: string) => boolean;
  acceptFriendRequest: (requestId: string) => boolean;
  declineFriendRequest: (requestId: string) => boolean;
  removeFriend: (friendPlayerId: string) => boolean;
  refreshFriends: () => boolean;
  createGuild: (name: string) => boolean;
  inviteToGuild: (targetPlayerId: string) => boolean;
  acceptGuildInvite: () => boolean;
  declineGuildInvite: () => boolean;
  leaveGuild: () => boolean;
  kickGuildMember: (targetPlayerId: string) => boolean;
  disbandGuild: () => boolean;
  refreshGuild: () => boolean;
  refreshGuildDirectory: () => boolean;
  requestRanking: (board: RankingBoard) => boolean;
  applyToGuild: (guildId: string) => boolean;
  acceptGuildApplication: (applicationId: string) => boolean;
  declineGuildApplication: (applicationId: string) => boolean;
  inviteToTrade: (targetPlayerId: string) => boolean;
  acceptTradeInvite: () => boolean;
  declineTradeInvite: () => boolean;
  setTradeOffer: (itemIds: readonly string[], gold?: number) => boolean;
  setTradeGold: (gold: number) => boolean;
  lockTrade: () => boolean;
  cancelTrade: () => boolean;
  clearTrade: () => void;
  toggleSfx: () => void;
};

/**
 * Owns one Phaser game and one world connection for the selected character.
 * The ticket callback is kept in a ref so a re-render never restarts the world.
 */
export function useWorldSession(
  containerRef: RefObject<HTMLDivElement | null>,
  options: WorldSessionOptions,
): WorldSessionControls {
  const characterId = options.character.id;
  const [state, setState] = useState<SessionState>(() => initialState(options.character));
  const sessionRef = useRef<WorldSession | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) {
      return;
    }

    const bridge = new WorldBridge();
    const session = new WorldSession(container, bridge, optionsRef.current, (updater) => {
      setState(updater);
    });
    sessionRef.current = session;

    // Defer the start so React StrictMode's mount/unmount probe does not open
    // two connections or create two Phaser games.
    const timer = window.setTimeout(() => {
      session.start();
    }, 0);

    return () => {
      window.clearTimeout(timer);
      sessionRef.current = null;
      void session.dispose();
    };
  }, [containerRef, characterId]);

  const rejoin = useCallback(() => {
    sessionRef.current?.rejoin();
  }, []);

  const sendChat = useCallback(
    (text: string, channel: ChatChannel = 'map', targetPlayerId?: string) =>
      sessionRef.current?.sendChat(text, channel, targetPlayerId) ?? false,
    [],
  );
  const castSkill = useCallback(
    (skillId: string, targetId: string) =>
      sessionRef.current?.castSkill(skillId, targetId) ?? false,
    [],
  );
  const selectTarget = useCallback((monsterId: string) => {
    sessionRef.current?.selectTarget(monsterId);
  }, []);
  const attack = useCallback(
    (targetId: string) => sessionRef.current?.attack(targetId) ?? false,
    [],
  );
  const stopAutoAttack = useCallback(() => sessionRef.current?.stopAutoAttack() ?? false, []);
  const resumeAutoAttack = useCallback(() => sessionRef.current?.resumeAutoAttack() ?? false, []);
  const toggleAutoPotion = useCallback(() => sessionRef.current?.toggleAutoPotion() ?? false, []);
  const pickup = useCallback((dropId: string) => sessionRef.current?.pickup(dropId) ?? false, []);
  const equip = useCallback((itemId: string) => sessionRef.current?.equip(itemId) ?? false, []);
  const unequip = useCallback(
    (slot: EquipmentSlot) => sessionRef.current?.unequip(slot) ?? false,
    [],
  );
  const enhance = useCallback((itemId: string) => sessionRef.current?.enhance(itemId) ?? false, []);
  const consumeItem = useCallback(
    (itemId: string) => sessionRef.current?.consumeItem(itemId) ?? false,
    [],
  );
  const shopBuy = useCallback(
    (merchantId: string, templateId: string, quantity: number) =>
      sessionRef.current?.shopBuy(merchantId, templateId, quantity) ?? false,
    [],
  );
  const shopSell = useCallback(
    (merchantId: string, itemId: string, quantity: number) =>
      sessionRef.current?.shopSell(merchantId, itemId, quantity) ?? false,
    [],
  );
  const browseAuction = useCallback(
    (npcId: string, filter: AuctionBrowseFilter = {}) =>
      sessionRef.current?.browseAuction(npcId, filter) ?? false,
    [],
  );
  const sellAuctionItem = useCallback(
    (npcId: string, itemId: string, price: number) =>
      sessionRef.current?.sellAuctionItem(npcId, itemId, price) ?? false,
    [],
  );
  const buyAuctionListing = useCallback(
    (npcId: string, listingId: string) =>
      sessionRef.current?.buyAuctionListing(npcId, listingId) ?? false,
    [],
  );
  const bidAuctionListing = useCallback(
    (npcId: string, listingId: string, amount: number) =>
      sessionRef.current?.bidAuctionListing(npcId, listingId, amount) ?? false,
    [],
  );
  const cancelAuctionListing = useCallback(
    (npcId: string, listingId: string) =>
      sessionRef.current?.cancelAuctionListing(npcId, listingId) ?? false,
    [],
  );
  const claimAuctionListing = useCallback(
    (npcId: string, listingId: string) =>
      sessionRef.current?.claimAuctionListing(npcId, listingId) ?? false,
    [],
  );
  const listMail = useCallback((npcId: string) => sessionRef.current?.listMail(npcId) ?? false, []);
  const readMail = useCallback(
    (npcId: string, mailId: string) => sessionRef.current?.readMail(npcId, mailId) ?? false,
    [],
  );
  const claimMail = useCallback(
    (npcId: string, mailId: string) => sessionRef.current?.claimMail(npcId, mailId) ?? false,
    [],
  );
  const deleteMail = useCallback(
    (npcId: string, mailId: string) => sessionRef.current?.deleteMail(npcId, mailId) ?? false,
    [],
  );
  const sendPlayerMail = useCallback(
    (
      npcId: string,
      fields: {
        recipientName: string;
        subject?: string;
        body?: string;
        gold: number;
        itemIds: string[];
      },
    ) => sessionRef.current?.sendPlayerMail(npcId, fields) ?? false,
    [],
  );
  const acceptQuest = useCallback(
    (questId: string) => sessionRef.current?.acceptQuest(questId) ?? false,
    [],
  );
  const acceptQuestAndHunt = useCallback(
    (questId: string) => sessionRef.current?.acceptQuest(questId, true) ?? false,
    [],
  );
  const claimQuest = useCallback(
    (questId: string) => sessionRef.current?.claimQuest(questId) ?? false,
    [],
  );
  const navigateQuest = useCallback(
    (questId: string, purpose: QuestNavigationPurpose) =>
      sessionRef.current?.navigateQuest(questId, purpose) ?? false,
    [],
  );
  const stopQuestNavigation = useCallback(
    () => sessionRef.current?.stopQuestNavigation() ?? false,
    [],
  );
  const inviteToParty = useCallback(
    (targetPlayerId: string) => sessionRef.current?.inviteToParty(targetPlayerId) ?? false,
    [],
  );
  const acceptPartyInvite = useCallback(() => sessionRef.current?.acceptPartyInvite() ?? false, []);
  const declinePartyInvite = useCallback(
    () => sessionRef.current?.declinePartyInvite() ?? false,
    [],
  );
  const leaveParty = useCallback(() => sessionRef.current?.leaveParty() ?? false, []);
  const transferPartyLeader = useCallback(
    (targetPlayerId: string) => sessionRef.current?.transferPartyLeader(targetPlayerId) ?? false,
    [],
  );
  const kickPartyMember = useCallback(
    (targetPlayerId: string) => sessionRef.current?.kickPartyMember(targetPlayerId) ?? false,
    [],
  );
  const requestFriend = useCallback(
    (targetPlayerId: string) => sessionRef.current?.requestFriend(targetPlayerId) ?? false,
    [],
  );
  const acceptFriendRequest = useCallback(
    (requestId: string) => sessionRef.current?.acceptFriendRequest(requestId) ?? false,
    [],
  );
  const declineFriendRequest = useCallback(
    (requestId: string) => sessionRef.current?.declineFriendRequest(requestId) ?? false,
    [],
  );
  const removeFriend = useCallback(
    (friendPlayerId: string) => sessionRef.current?.removeFriend(friendPlayerId) ?? false,
    [],
  );
  const refreshFriends = useCallback(() => sessionRef.current?.refreshFriends() ?? false, []);
  const createGuild = useCallback(
    (name: string) => sessionRef.current?.createGuild(name) ?? false,
    [],
  );
  const inviteToGuild = useCallback(
    (targetPlayerId: string) => sessionRef.current?.inviteToGuild(targetPlayerId) ?? false,
    [],
  );
  const acceptGuildInvite = useCallback(() => sessionRef.current?.acceptGuildInvite() ?? false, []);
  const declineGuildInvite = useCallback(
    () => sessionRef.current?.declineGuildInvite() ?? false,
    [],
  );
  const leaveGuild = useCallback(() => sessionRef.current?.leaveGuild() ?? false, []);
  const kickGuildMember = useCallback(
    (targetPlayerId: string) => sessionRef.current?.kickGuildMember(targetPlayerId) ?? false,
    [],
  );
  const disbandGuild = useCallback(() => sessionRef.current?.disbandGuild() ?? false, []);
  const refreshGuild = useCallback(() => sessionRef.current?.refreshGuild() ?? false, []);
  const refreshGuildDirectory = useCallback(
    () => sessionRef.current?.refreshGuildDirectory() ?? false,
    [],
  );
  const requestRanking = useCallback(
    (board: RankingBoard) => sessionRef.current?.requestRanking(board) ?? false,
    [],
  );
  const applyToGuild = useCallback(
    (guildId: string) => sessionRef.current?.applyToGuild(guildId) ?? false,
    [],
  );
  const acceptGuildApplication = useCallback(
    (applicationId: string) => sessionRef.current?.acceptGuildApplication(applicationId) ?? false,
    [],
  );
  const declineGuildApplication = useCallback(
    (applicationId: string) => sessionRef.current?.declineGuildApplication(applicationId) ?? false,
    [],
  );
  const inviteToTrade = useCallback(
    (targetPlayerId: string) => sessionRef.current?.inviteToTrade(targetPlayerId) ?? false,
    [],
  );
  const acceptTradeInvite = useCallback(() => sessionRef.current?.acceptTradeInvite() ?? false, []);
  const declineTradeInvite = useCallback(
    () => sessionRef.current?.declineTradeInvite() ?? false,
    [],
  );
  const setTradeOffer = useCallback(
    (itemIds: readonly string[], gold?: number) =>
      sessionRef.current?.setTradeOffer(itemIds, gold) ?? false,
    [],
  );
  const setTradeGold = useCallback(
    (gold: number) => sessionRef.current?.setTradeGold(gold) ?? false,
    [],
  );
  const lockTrade = useCallback(() => sessionRef.current?.lockTrade() ?? false, []);
  const cancelTrade = useCallback(() => sessionRef.current?.cancelTrade() ?? false, []);
  const clearTrade = useCallback(() => {
    sessionRef.current?.clearTrade();
  }, []);
  const toggleSfx = useCallback(() => {
    sessionRef.current?.toggleSfx();
  }, []);
  const enterDungeon = useCallback(
    (npcId: string) => sessionRef.current?.enterDungeon(npcId) ?? false,
    [],
  );
  const leaveDungeon = useCallback(() => sessionRef.current?.leaveDungeon() ?? false, []);
  const requestDungeonStatus = useCallback(
    (npcId: string) => sessionRef.current?.requestDungeonStatus(npcId) ?? false,
    [],
  );

  return {
    state,
    rejoin,
    sendChat,
    castSkill,
    selectTarget,
    attack,
    stopAutoAttack,
    resumeAutoAttack,
    toggleAutoPotion,
    pickup,
    equip,
    unequip,
    enhance,
    consumeItem,
    shopBuy,
    shopSell,
    browseAuction,
    sellAuctionItem,
    buyAuctionListing,
    bidAuctionListing,
    cancelAuctionListing,
    claimAuctionListing,
    listMail,
    readMail,
    claimMail,
    deleteMail,
    sendPlayerMail,
    acceptQuest,
    acceptQuestAndHunt,
    claimQuest,
    navigateQuest,
    stopQuestNavigation,
    enterDungeon,
    leaveDungeon,
    requestDungeonStatus,
    inviteToParty,
    acceptPartyInvite,
    declinePartyInvite,
    leaveParty,
    transferPartyLeader,
    kickPartyMember,
    requestFriend,
    acceptFriendRequest,
    declineFriendRequest,
    removeFriend,
    refreshFriends,
    createGuild,
    inviteToGuild,
    acceptGuildInvite,
    declineGuildInvite,
    leaveGuild,
    kickGuildMember,
    disbandGuild,
    refreshGuild,
    refreshGuildDirectory,
    requestRanking,
    applyToGuild,
    acceptGuildApplication,
    declineGuildApplication,
    inviteToTrade,
    acceptTradeInvite,
    declineTradeInvite,
    setTradeOffer,
    setTradeGold,
    lockTrade,
    cancelTrade,
    clearTrade,
    toggleSfx,
  };
}
