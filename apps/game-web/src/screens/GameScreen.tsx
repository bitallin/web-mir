import {
  AUCTION_DEFAULT_RANGE_TILES,
  CHAT_MESSAGE_MAX_LENGTH,
  CHARACTER_CLASS_CATALOG,
  MONSTER_STATE_LABELS,
  DUNGEON_ENTRY_RANGE_TILES,
  MAIL_DEFAULT_RANGE_TILES,
  QUEST_NPC_RANGE_TILES,
  SHOP_MAX_QUANTITY,
  SHOP_RANGE_TILES,
  TILE_UNITS,
  TRADE_MAX_ITEM_STACKS,
  TRADE_RANGE_TILES,
  WORLD_CHAT_COOLDOWN_MS,
  type CharacterView,
  type CombatTargetChanged,
  type ItemView,
  type QuestView,
  type RankingBoard,
  type ShopOffer,
  type SkillView,
} from '@web-legend/contracts';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { findDungeonByEntryNpc } from '@web-legend/contracts/maps';

import { issueGameTicket } from '../api/client';
import { locateNpc, mapBundleFor, mapNameFor } from '../game/mapCatalog';
import {
  bagMaterialCount,
  describeDelta,
  equipmentDelta,
  itemStatLine,
  planEnhancement,
  qualityOf,
  sortBagItems,
  QUALITY_LABELS,
} from '../lib/inventoryView';
import {
  groupQuestsByStatus,
  nextAvailableQuest,
  questObjectiveLabel,
  questObjectiveProgressLabel,
} from '../lib/questPanel';
import { reachMarkersFor } from '../lib/reachMarkers';
import type { ConnectionStatus } from '../net/worldClient';
import { useWorldSession } from '../session/useWorldSession';
import { AuctionPanel } from './AuctionPanel';
import { ItemIcon } from './ItemIcon';
import { MailPanel } from './MailPanel';
import { Minimap } from './Minimap';

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  connecting: '连接中',
  connected: '已连接',
  reconnecting: '重连中',
  disconnected: '已断开',
  failed: '连接失败',
};

const COLOR_HEX = ['#9fc4e0', '#e0b087', '#a8d6a1', '#cf9fe0', '#e0d18f', '#8fd0d0'];

function tileOf(player: { x: number; y: number }): { x: number; y: number } {
  return {
    x: Math.floor(player.x / TILE_UNITS),
    y: Math.floor(player.y / TILE_UNITS),
  };
}

function hpPercent(hp: number, maxHp: number): number {
  if (maxHp <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)));
}

function expPercent(exp: number, expToNextLevel: number): number {
  if (expToNextLevel <= 0) {
    return 100;
  }
  return Math.max(0, Math.min(100, Math.round((exp / expToNextLevel) * 100)));
}

function describeDeathPenalty(
  rule: { xpLossPermille: number; protectBelowLevel: number } | null,
): string {
  if (rule === null || rule.xpLossPermille === 0) {
    return '无';
  }
  const percent = rule.xpLossPermille / 10;
  const label = Number.isInteger(percent) ? String(percent) : percent.toFixed(1);
  return `-${label}% 经验 · ${String(rule.protectBelowLevel)} 级前保护`;
}

function describeShopOffer(offer: ShopOffer): string {
  return itemStatLine(offer);
}

function AutoAttackBar({
  autoAttack,
  progress,
}: {
  autoAttack: CombatTargetChanged;
  progress: number;
}): JSX.Element {
  const approaching = autoAttack.reason === 'approaching';
  return (
    <div
      className="auto-attack-bar"
      data-testid="auto-attack-bar"
      data-reason={autoAttack.reason}
      role="progressbar"
      aria-label="自动攻击进度"
      aria-valuenow={approaching ? undefined : progress}
    >
      <span className="auto-attack-fill" style={{ width: `${String(progress)}%` }} />
      <span className="auto-attack-label">
        {approaching ? '正在接近目标…' : '自动攻击中 · Esc 停止'}
      </span>
    </div>
  );
}

export type GameScreenProps = {
  character: CharacterView;
  onExit: () => void;
};

/** Realm reset instant, shown in the player's own clock. */
function dailyResetLabel(quest: QuestView): string | null {
  if (quest.repeat !== 'daily') {
    return null;
  }
  if (quest.nextResetAt === undefined) {
    return '每日重置';
  }
  const time = new Date(quest.nextResetAt).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `每日 ${time} 重置`;
}

export function GameScreen({ character, onExit }: GameScreenProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const chatLogRef = useRef<HTMLUListElement>(null);
  /** Follow new lines unless the player scrolled up to read history. */
  const chatPinnedRef = useRef(true);
  const chatHistoryRef = useRef<string[]>([]);
  const chatHistoryIndexRef = useRef(-1);
  const [chatDraft, setChatDraft] = useState('');
  const [chatFilter, setChatFilter] = useState<
    'all' | 'map' | 'world' | 'party' | 'guild' | 'whisper'
  >('all');
  const [chatSendChannel, setChatSendChannel] = useState<
    'map' | 'world' | 'party' | 'guild' | 'whisper'
  >('map');
  const [worldChatReadyAt, setWorldChatReadyAt] = useState(0);
  const [whisperTarget, setWhisperTarget] = useState<{
    playerId: string;
    displayName: string;
  } | null>(null);
  const [whisperUnread, setWhisperUnread] = useState(false);
  const seenWhisperIdRef = useRef<string | null>(null);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [guildOpen, setGuildOpen] = useState(false);
  const [rankingOpen, setRankingOpen] = useState(false);
  const [rankingBoard, setRankingBoard] = useState<RankingBoard>('level');
  const [guildDraft, setGuildDraft] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [bagOpen, setBagOpen] = useState(false);
  const [bagSorted, setBagSorted] = useState(false);
  const [characterOpen, setCharacterOpen] = useState(false);
  const [combatInfoOpen, setCombatInfoOpen] = useState(true);
  const [chatOpen, setChatOpen] = useState(true);
  const [shopOpen, setShopOpen] = useState(false);
  const [shopTab, setShopTab] = useState<'buy' | 'sell'>('buy');
  const [auctionOpen, setAuctionOpen] = useState(false);
  const [mailOpen, setMailOpen] = useState(false);
  const [questOpen, setQuestOpen] = useState(false);
  const [questNpcId, setQuestNpcId] = useState<string | null>(null);
  const [dungeonOpen, setDungeonOpen] = useState(false);
  const [dungeonNpcId, setDungeonNpcId] = useState<string | null>(null);
  const [tradeGoldDraft, setTradeGoldDraft] = useState('0');
  const requestTicket = useCallback(async () => {
    const response = await issueGameTicket(character.id);
    return response.ticket;
  }, [character.id]);
  const {
    state,
    rejoin,
    sendChat,
    castSkill,
    selectTarget,
    attack,
    stopAutoAttack,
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
  } = useWorldSession(containerRef, {
    character,
    requestTicket,
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 200);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (state.trade === null) {
      return;
    }
    setShopOpen(false);
    setBagOpen(false);
    setQuestOpen(false);
    setFriendsOpen(false);
    setGuildOpen(false);
    setCharacterOpen(false);
  }, [state.trade]);

  useEffect(() => {
    if (state.trade !== null) {
      setTradeGoldDraft(String(state.trade.selfGold));
    }
  }, [state.trade]);

  const classDefinition = CHARACTER_CLASS_CATALOG[character.classId];
  const partyLeaderId = state.party?.leaderId ?? null;
  const isGuildLeader = state.guild !== null && state.guild.leaderId === state.selfId;
  const self = state.players.find((player) => player.playerId === state.selfId);
  const selfName = self?.displayName;
  const mapName = mapNameFor(state.mapId);
  const targetMonster =
    state.selectedTargetId === null
      ? undefined
      : state.monsters.find((monster) => monster.monsterId === state.selectedTargetId);
  const targetPlayer =
    state.selectedTargetId === null
      ? undefined
      : state.players.find((player) => player.playerId === state.selectedTargetId);
  const bossMonster =
    state.monsters.find(
      (monster) => monster.boss && monster.monsterId === state.selectedTargetId,
    ) ??
    state.monsters.find((monster) => monster.boss && monster.state !== 'dead') ??
    null;
  const profileSkills = state.combatProfile?.skills;
  const skills = useMemo(() => profileSkills ?? [], [profileSkills]);
  const autoPotionRule = state.combatProfile?.autoPotion ?? null;
  const lastPotion = state.lastPotion;
  const isDead = self?.alive === false;
  const inventory = state.inventory;
  const equipment = inventory?.equipment;
  const items = inventory?.items ?? [];
  const level = inventory?.level ?? state.combatProfile?.level ?? character.level;
  const exp = inventory?.exp ?? character.exp;
  const expToNextLevel = inventory?.expToNextLevel ?? 0;
  const gold = inventory?.gold ?? 0;
  const honor = inventory?.honor ?? 0;
  const displayedItems = bagSorted ? sortBagItems(items) : items;
  const trade = state.trade;
  const tradeIsOpen = trade !== null && trade.status === 'open';
  const tradeOfferedIds = new Set(trade?.selfItems.map((item) => item.itemId) ?? []);
  const tradeableItems = items.filter((item) => item.tradeable !== false);
  const tradeStatusLabel =
    trade === null
      ? ''
      : trade.status === 'settling'
        ? '结算中'
        : trade.status === 'completed'
          ? '已完成'
          : trade.status === 'cancelled'
            ? '已取消'
            : trade.selfLocked
              ? '等待对方锁定'
              : trade.otherLocked
                ? '对方已锁定'
                : '准备中';

  const equippedFor = (item: ItemView): ItemView | null => {
    if (item.equipSlot === 'weapon') {
      return equipment?.weapon ?? null;
    }
    if (item.equipSlot === 'armor') {
      return equipment?.armor ?? null;
    }
    return null;
  };

  const comparisonFor = (item: ItemView): string => {
    if (item.equipSlot === undefined) {
      return '';
    }
    const equipped = equippedFor(item);
    if (equipped?.itemId === item.itemId) {
      return '';
    }
    const delta = describeDelta(equipmentDelta(equipped, item));
    if (equipped === null) {
      return delta === '' ? '' : `装备后 ${delta}`;
    }
    return delta === '' ? '较当前 属性相同' : `较当前 ${delta}`;
  };

  const enhancement = inventory?.enhancement;
  const enhancementStones =
    enhancement === undefined ? 0 : bagMaterialCount(items, enhancement.materialTemplateId);
  const enhancementFor = (item: ItemView) =>
    planEnhancement(item, enhancement, gold, enhancementStones);
  const mapBundle = useMemo(() => mapBundleFor(state.mapId), [state.mapId]);
  const pvpEnabled = state.combatProfile?.pvpEnabled ?? mapBundle.manifest.pvpMode === 'open';
  const inDungeon = mapBundle.manifest.kind === 'dungeon';
  const dungeonGate = useMemo(
    () =>
      dungeonNpcId === null ? null : (findDungeonByEntryNpc(state.mapId, dungeonNpcId) ?? null),
    [dungeonNpcId, state.mapId],
  );
  const dungeonNpc =
    dungeonNpcId === null
      ? null
      : (mapBundle.manifest.npcPoints.find((npc) => npc.id === dungeonNpcId) ?? null);
  const dungeonRules = dungeonGate?.dungeon ?? null;
  const dungeonDaily =
    dungeonGate !== null &&
    state.dungeonStatus !== null &&
    state.dungeonStatus.dungeonMapId === dungeonGate.mapId &&
    state.dungeonStatus.dailyLimit > 0
      ? state.dungeonStatus
      : null;
  const dungeonOutOfRuns = dungeonDaily !== null && dungeonDaily.remaining <= 0;
  const dungeonEntry = useMemo(() => {
    if (dungeonRules === null || dungeonNpc === null) {
      return null;
    }
    const party = state.party;
    const members = party?.members ?? [];
    const rows = members.map((member) => {
      const world = state.players.find((player) => player.playerId === member.playerId);
      const tile = world === undefined ? null : tileOf(world);
      const distance =
        tile === null
          ? Number.POSITIVE_INFINITY
          : Math.hypot(tile.x - dungeonNpc.tile.x, tile.y - dungeonNpc.tile.y);
      const reasons: string[] = [];
      if (!member.connected) {
        reasons.push('离线');
      }
      if (!member.alive) {
        reasons.push('已倒下');
      }
      if (member.level < dungeonRules.minLevel) {
        reasons.push(`需 ${String(dungeonRules.minLevel)} 级`);
      }
      if (distance > DUNGEON_ENTRY_RANGE_TILES) {
        reasons.push('不在大门附近');
      }
      return { member, ready: reasons.length === 0, reasons };
    });
    const sizeOk =
      members.length >= dungeonRules.partyMin && members.length <= dungeonRules.partyMax;
    const isLeader = party !== null && party.leaderId === state.selfId;
    return {
      rows,
      sizeOk,
      isLeader,
      hasParty: party !== null,
      canEnter: isLeader && sizeOk && rows.every((row) => row.ready),
    };
  }, [dungeonNpc, dungeonRules, state.party, state.players, state.selfId]);
  const shopCatalog = state.shopCatalog;
  const nearbyMerchant = useMemo(() => {
    if (shopCatalog === null || self === undefined) {
      return null;
    }
    const px = self.x / TILE_UNITS;
    const py = self.y / TILE_UNITS;
    return (
      shopCatalog.merchants.find(
        (merchant) => Math.hypot(px - merchant.tile.x, py - merchant.tile.y) <= SHOP_RANGE_TILES,
      ) ?? null
    );
  }, [shopCatalog, self]);
  const sellPriceByTemplate = useMemo(
    () =>
      new Map((shopCatalog?.sellPrices ?? []).map((entry) => [entry.templateId, entry.sellPrice])),
    [shopCatalog],
  );
  const merchantCurrency = nearbyMerchant?.currency ?? 'gold';
  const merchantOffers = useMemo(
    () =>
      (shopCatalog?.offers ?? []).filter(
        (offer) => (offer.honorPrice !== undefined) === (merchantCurrency === 'honor'),
      ),
    [shopCatalog, merchantCurrency],
  );

  const quests = state.quests;
  const mapNpcs = mapBundle.manifest.npcPoints;
  const nearbyAuctioneer = useMemo(() => {
    if (self === undefined) {
      return null;
    }
    // Match the server's tileOfUnits: a character at a tile centre is still
    // on that tile, so a 3-tile NPC is reachable from the tile 3 away.
    const px = Math.floor(self.x / TILE_UNITS);
    const py = Math.floor(self.y / TILE_UNITS);
    return (
      mapNpcs.find(
        (npc) =>
          npc.role === 'auctioneer' &&
          Math.hypot(px - npc.tile.x, py - npc.tile.y) <= AUCTION_DEFAULT_RANGE_TILES,
      ) ?? null
    );
  }, [mapNpcs, self]);
  const nearbyMailbox = useMemo(() => {
    if (self === undefined) {
      return null;
    }
    const px = Math.floor(self.x / TILE_UNITS);
    const py = Math.floor(self.y / TILE_UNITS);
    return (
      mapNpcs.find(
        (npc) =>
          npc.role === 'mailbox' &&
          Math.hypot(px - npc.tile.x, py - npc.tile.y) <= MAIL_DEFAULT_RANGE_TILES,
      ) ?? null
    );
  }, [mapNpcs, self]);
  // The server sends every quest; the default panel is therefore global and
  // shows each quest's status and giver location on any map.
  const panelQuests = useMemo(
    () =>
      questNpcId === null ? quests : quests.filter((quest) => quest.giverNpcId === questNpcId),
    [quests, questNpcId],
  );
  const trackedQuests = useMemo(
    () =>
      quests
        .filter((quest) => quest.status === 'active' || quest.status === 'completed')
        .slice(0, 3),
    [quests],
  );
  const questSections = useMemo(() => groupQuestsByStatus(panelQuests), [panelQuests]);
  const availableQuest = useMemo(() => nextAvailableQuest(quests), [quests]);
  const questMarkers = useMemo(() => reachMarkersFor(quests, state.mapId), [quests, state.mapId]);
  const partyPlayerIds = useMemo(
    () => state.party?.members.map((member) => member.playerId) ?? [],
    [state.party],
  );
  const availableLocation = availableQuest === null ? null : locateNpc(availableQuest.giverNpcId);
  const questNavigation = state.questNavigation;
  const navigationQuest =
    questNavigation === null
      ? undefined
      : quests.find((quest) => quest.questId === questNavigation.questId);
  const navigationMap =
    questNavigation?.mapId === undefined ? null : mapNameFor(questNavigation.mapId);
  const questNavLabel = ((): string | null => {
    if (questNavigation === null) {
      return null;
    }
    const title = navigationQuest?.title ?? '任务';
    const giver = navigationQuest?.giverNpcName ?? '任务发布者';
    const via = navigationMap === null ? '' : `（经由${navigationMap}）`;
    if (questNavigation.purpose === 'hunt') {
      if (questNavigation.status === 'waiting') {
        return `等待目标刷新：${title}`;
      }
      return `自动${navigationQuest?.objective.kind === 'reach' ? '探索' : '前往'}：${title}${via}`;
    }
    if (questNavigation.purpose === 'accept') {
      return questNavigation.status === 'arrived'
        ? `已到达${giver}，正在接取…`
        : `自动前往接取：${title}${via}`;
    }
    return questNavigation.status === 'arrived'
      ? `已到达${giver}，正在交付…`
      : `自动返回：${giver}${via}`;
  })();
  const questNpcName = (npcId: string): string =>
    mapNpcs.find((npc) => npc.id === npcId)?.name ?? '任务发布者';
  const canUseQuestGiver = (quest: QuestView): boolean => {
    if (self === undefined) {
      return false;
    }
    const npc = mapNpcs.find((entry) => entry.id === quest.giverNpcId);
    if (npc === undefined) {
      return false;
    }
    const distance = Math.hypot(self.x / TILE_UNITS - npc.tile.x, self.y / TILE_UNITS - npc.tile.y);
    return distance <= QUEST_NPC_RANGE_TILES;
  };
  const openQuestPanel = (npcId: string | null): void => {
    setQuestNpcId(npcId);
    setQuestOpen(true);
    setShopOpen(false);
    setBagOpen(false);
    setFriendsOpen(false);
    setGuildOpen(false);
    setDungeonOpen(false);
    setRankingOpen(false);
  };
  const reviveSeconds =
    state.reviveAt === null ? null : Math.max(0, Math.ceil((state.reviveAt - now) / 1_000));
  const deathPenaltyLabel = describeDeathPenalty(state.combatProfile?.deathPenalty ?? null);
  const autoAttack = state.autoAttack?.autoAttack === true ? state.autoAttack : null;
  const autoTargetId = autoAttack?.targetId ?? null;
  const autoRemainingMs = autoAttack === null ? 0 : Math.max(0, autoAttack.nextAttackAt - now);
  const autoProgress =
    autoAttack === null || autoAttack.reason === 'approaching'
      ? 100
      : Math.max(
          0,
          Math.min(
            100,
            Math.round(
              ((autoAttack.attackIntervalMs - autoRemainingMs) / autoAttack.attackIntervalMs) * 100,
            ),
          ),
        );
  const attackingTargetIsShown = (targetId: string | undefined): boolean =>
    targetId !== undefined && autoTargetId === targetId;

  const triggerSkill = useCallback(
    (skill: SkillView) => {
      const targetId = skill.target === 'self' ? state.selfId : state.selectedTargetId;
      if (targetId === null) {
        return;
      }
      castSkill(skill.id, targetId);
    },
    [castSkill, state.selectedTargetId, state.selfId],
  );

  const toggleTradeItem = (itemId: string): void => {
    if (trade === null || !tradeIsOpen || trade.selfLocked) {
      return;
    }
    const current = trade.selfItems.map((item) => item.itemId);
    const next = current.includes(itemId)
      ? current.filter((id) => id !== itemId)
      : [...current, itemId];
    setTradeOffer(next);
  };

  const submitTradeGold = (): void => {
    if (trade === null || !tradeIsOpen || trade.selfLocked) {
      setTradeGoldDraft(String(trade?.selfGold ?? 0));
      return;
    }
    const value = Number.parseInt(tradeGoldDraft, 10);
    if (!Number.isFinite(value) || value < 0) {
      setTradeGoldDraft(String(trade.selfGold));
      return;
    }
    const clamped = Math.min(value, gold);
    setTradeGoldDraft(String(clamped));
    setTradeGold(clamped);
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      const targetElement = event.target;
      if (
        targetElement instanceof HTMLInputElement ||
        targetElement instanceof HTMLTextAreaElement ||
        targetElement instanceof HTMLButtonElement
      ) {
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        stopAutoAttack();
        return;
      }
      if (event.key.toLowerCase() === 'b') {
        event.preventDefault();
        setBagOpen((open) => !open);
        return;
      }
      if (event.key.toLowerCase() === 'c') {
        event.preventDefault();
        setCharacterOpen((open) => !open);
        return;
      }
      if (event.key.toLowerCase() === 'j') {
        event.preventDefault();
        setQuestNpcId(null);
        setQuestOpen((open) => !open);
        setShopOpen(false);
        setBagOpen(false);
        return;
      }
      const skill = skills.find((candidate) => candidate.hotkey === event.key);
      if (skill === undefined) {
        return;
      }
      event.preventDefault();
      triggerSkill(skill);
    };
    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('keydown', handler);
    };
  }, [skills, triggerSkill, stopAutoAttack]);

  const attackEntity = useCallback(
    (entityId: string) => {
      selectTarget(entityId);
      attack(entityId);
    },
    [attack, selectTarget],
  );

  const submitChat = useCallback(() => {
    const draft = chatDraft.trim();
    if (draft.length === 0) {
      return;
    }
    if (chatSendChannel === 'whisper' && whisperTarget === null) {
      return;
    }
    if (chatSendChannel === 'world' && Date.now() < worldChatReadyAt) {
      return;
    }
    if (!sendChat(draft, chatSendChannel, whisperTarget?.playerId)) {
      return;
    }
    // Keep a shell-like history for ArrowUp/ArrowDown; consecutive repeats
    // collapse so recalling recent lines stays useful.
    const history = chatHistoryRef.current;
    if (history[history.length - 1] !== draft) {
      history.push(draft);
      if (history.length > 20) {
        history.shift();
      }
    }
    chatHistoryIndexRef.current = -1;
    setChatDraft('');
  }, [chatDraft, chatSendChannel, whisperTarget, sendChat, worldChatReadyAt]);

  const startWhisperTo = useCallback((playerId: string, displayName: string) => {
    setWhisperTarget({ playerId, displayName });
    setChatSendChannel('whisper');
    setChatFilter('whisper');
    setChatOpen(true);
    window.requestAnimationFrame(() => {
      chatInputRef.current?.focus();
    });
  }, []);

  const endWhisper = useCallback(() => {
    setWhisperTarget(null);
    setChatSendChannel((channel) => (channel === 'whisper' ? 'map' : channel));
    setChatFilter((filter) => (filter === 'whisper' ? 'all' : filter));
  }, []);

  // Leaving or losing the party must not leave the view or composer on a dead
  // channel; the log itself defaults to showing every channel.
  useEffect(() => {
    if (state.party === null && chatFilter === 'party') {
      setChatFilter('all');
    }
    if (state.party === null && chatSendChannel === 'party') {
      setChatSendChannel('map');
    }
    if (state.guild === null && chatFilter === 'guild') {
      setChatFilter('all');
    }
    if (state.guild === null && chatSendChannel === 'guild') {
      setChatSendChannel('map');
    }
  }, [state.party, state.guild, chatFilter, chatSendChannel]);

  // A whisper target can go offline or be removed while the panel is open;
  // the composer must not keep pointing at a player who cannot receive.
  useEffect(() => {
    if (whisperTarget === null) {
      return;
    }
    const friend = state.friends?.friends.find(
      (candidate) => candidate.playerId === whisperTarget.playerId,
    );
    if (friend === undefined || !friend.online) {
      setWhisperTarget(null);
      if (chatSendChannel === 'whisper') {
        setChatSendChannel('map');
      }
      if (chatFilter === 'whisper') {
        setChatFilter('all');
      }
    }
  }, [state.friends, whisperTarget, chatSendChannel, chatFilter]);

  // The server pushes snapshots on join and on changes; opening the panel also
  // asks for one so online state is current after a while in the background.
  useEffect(() => {
    if (friendsOpen) {
      refreshFriends();
    }
  }, [friendsOpen, refreshFriends]);

  useEffect(() => {
    if (guildOpen) {
      refreshGuild();
      if (state.guild === null) {
        refreshGuildDirectory();
      }
    }
  }, [guildOpen, state.guild, refreshGuild, refreshGuildDirectory]);

  // Boards are realm-wide and read-only; each tab asks once when shown.
  useEffect(() => {
    if (rankingOpen) {
      requestRanking(rankingBoard);
    }
  }, [rankingOpen, rankingBoard, requestRanking]);

  const rankingSnapshot = state.ranking?.board === rankingBoard ? state.ranking : null;
  let rankingSelfLabel = '正在读取排行榜…';
  if (rankingSnapshot !== null) {
    if (rankingSnapshot.board === 'guild') {
      rankingSelfLabel =
        rankingSnapshot.self === null
          ? '尚未加入行会，无法参与行会榜'
          : `我的行会「${rankingSnapshot.self.guildName}」第 ${rankingSnapshot.self.rank} 名 · 总等级 ${rankingSnapshot.self.totalLevel}`;
    } else if (rankingSnapshot.self === null) {
      if (rankingBoard === 'wealth') {
        rankingSelfLabel = '还没有金币，暂未上榜';
      } else if (rankingBoard === 'pvp') {
        rankingSelfLabel = '还没有击杀记录，击败其他玩家后上榜';
      } else if (rankingBoard === 'boss') {
        rankingSelfLabel = '还没有首领击杀记录';
      } else {
        rankingSelfLabel = '暂未上榜';
      }
    } else if (rankingBoard === 'level') {
      rankingSelfLabel = `我的排名：第 ${rankingSnapshot.self.rank} 名 · ${rankingSnapshot.self.value} 经验`;
    } else if (rankingBoard === 'wealth') {
      rankingSelfLabel = `我的财富：第 ${rankingSnapshot.self.rank} 名 · ${rankingSnapshot.self.value} 金`;
    } else if (rankingBoard === 'pvp') {
      rankingSelfLabel = `我的战绩：第 ${rankingSnapshot.self.rank} 名 · ${rankingSnapshot.self.value} 击杀 · ${rankingSnapshot.self.deaths ?? 0} 阵亡 · ${rankingSnapshot.self.honor ?? 0} 荣誉`;
    } else {
      rankingSelfLabel = `我的排名：第 ${rankingSnapshot.self.rank} 名 · ${rankingSnapshot.self.value} 次首领击杀`;
    }
  }

  const friendIds = useMemo(
    () => new Set(state.friends?.friends.map((friend) => friend.playerId) ?? []),
    [state.friends],
  );
  const guildMemberIds = useMemo(
    () => new Set(state.guild?.members.map((member) => member.playerId) ?? []),
    [state.guild],
  );
  const onlineFriendIds = useMemo(
    () =>
      new Set(
        state.friends?.friends.filter((friend) => friend.online).map((friend) => friend.playerId) ??
          [],
      ),
    [state.friends],
  );
  const onlineFriendCount = state.friends?.friends.filter((friend) => friend.online).length ?? 0;
  const friendTotal = state.friends?.friends.length ?? 0;
  // The log shows every channel by default; the header tabs only narrow what
  // is visible, while the composer owns the send channel.
  const visibleMessages = useMemo(
    () =>
      chatFilter === 'all'
        ? state.messages
        : state.messages.filter((message) => message.channel === chatFilter),
    [chatFilter, state.messages],
  );

  // Follow the newest line unless the player scrolled up to read history.
  useEffect(() => {
    if (!chatOpen) {
      return;
    }
    const log = chatLogRef.current;
    if (log !== null && chatPinnedRef.current) {
      log.scrollTop = log.scrollHeight;
    }
  }, [visibleMessages, chatOpen]);

  // A whisper hidden by the current tab (or a collapsed panel) must still be
  // discoverable; the tab gets a dot until it is actually visible.
  const lastMessage = state.messages[state.messages.length - 1];
  // The server echo of our own world line starts the local countdown; a
  // filtered or rejected message therefore never locks the composer.
  useEffect(() => {
    if (
      lastMessage === undefined ||
      lastMessage.channel !== 'world' ||
      lastMessage.playerId !== state.selfId
    ) {
      return;
    }
    setWorldChatReadyAt(Date.now() + WORLD_CHAT_COOLDOWN_MS);
  }, [lastMessage, state.selfId]);
  const worldChatRemaining = Math.max(0, worldChatReadyAt - now);

  useEffect(() => {
    if (lastMessage === undefined) {
      return;
    }
    if (lastMessage.channel !== 'whisper' || lastMessage.playerId === state.selfId) {
      return;
    }
    if (seenWhisperIdRef.current === lastMessage.messageId) {
      return;
    }
    seenWhisperIdRef.current = lastMessage.messageId;
    if (!chatOpen || (chatFilter !== 'all' && chatFilter !== 'whisper')) {
      setWhisperUnread(true);
    }
  }, [lastMessage, chatOpen, chatFilter, state.selfId]);

  useEffect(() => {
    if (chatOpen && (chatFilter === 'all' || chatFilter === 'whisper')) {
      setWhisperUnread(false);
    }
  }, [chatOpen, chatFilter, state.messages]);

  useEffect(() => {
    if (nearbyMerchant === null) {
      setShopOpen(false);
    }
  }, [nearbyMerchant]);

  const openAuction = useCallback(
    (npcId: string) => {
      setBagOpen(false);
      setShopOpen(false);
      setQuestOpen(false);
      setFriendsOpen(false);
      setGuildOpen(false);
      setRankingOpen(false);
      setDungeonOpen(false);
      setMailOpen(false);
      setAuctionOpen(true);
      browseAuction(npcId);
    },
    [browseAuction],
  );

  const handledAuctionRequest = useRef(0);
  useEffect(() => {
    const request = state.auctionRequest;
    if (request === null || nearbyAuctioneer === null || request.npcId !== nearbyAuctioneer.id) {
      return;
    }
    if (handledAuctionRequest.current === request.seq) {
      return;
    }
    handledAuctionRequest.current = request.seq;
    openAuction(request.npcId);
  }, [state.auctionRequest, nearbyAuctioneer, openAuction]);

  useEffect(() => {
    if (nearbyAuctioneer === null) {
      setAuctionOpen(false);
    }
  }, [nearbyAuctioneer]);

  const openMail = useCallback(
    (npcId: string) => {
      setBagOpen(false);
      setShopOpen(false);
      setQuestOpen(false);
      setFriendsOpen(false);
      setGuildOpen(false);
      setRankingOpen(false);
      setDungeonOpen(false);
      setAuctionOpen(false);
      setMailOpen(true);
      listMail(npcId);
    },
    [listMail],
  );

  const handledMailRequest = useRef(0);
  useEffect(() => {
    const request = state.mailRequest;
    if (request === null || nearbyMailbox === null || request.npcId !== nearbyMailbox.id) {
      return;
    }
    if (handledMailRequest.current === request.seq) {
      return;
    }
    handledMailRequest.current = request.seq;
    openMail(request.npcId);
  }, [state.mailRequest, nearbyMailbox, openMail]);

  useEffect(() => {
    if (nearbyMailbox === null) {
      setMailOpen(false);
    }
  }, [nearbyMailbox]);

  // Every other right-dock panel replaces the auction house instead of stacking.
  useEffect(() => {
    if (
      bagOpen ||
      shopOpen ||
      questOpen ||
      friendsOpen ||
      guildOpen ||
      rankingOpen ||
      dungeonOpen ||
      mailOpen
    ) {
      setAuctionOpen(false);
    }
  }, [bagOpen, shopOpen, questOpen, friendsOpen, guildOpen, rankingOpen, dungeonOpen, mailOpen]);

  // Right-dock panels replace each other; a new one closes the mailbox too.
  useEffect(() => {
    if (
      bagOpen ||
      shopOpen ||
      questOpen ||
      friendsOpen ||
      guildOpen ||
      rankingOpen ||
      dungeonOpen ||
      auctionOpen
    ) {
      setMailOpen(false);
    }
  }, [bagOpen, shopOpen, questOpen, friendsOpen, guildOpen, rankingOpen, dungeonOpen, auctionOpen]);

  // An honour vendor does not buy items; never leave a stale sell tab open.
  useEffect(() => {
    if (merchantCurrency === 'honor') {
      setShopTab('buy');
    }
  }, [merchantCurrency]);

  useEffect(() => {
    const request = state.shopRequest;
    if (request === null || nearbyMerchant === null || nearbyMerchant.id !== request.npcId) {
      return;
    }
    setShopTab('buy');
    setShopOpen(true);
    setQuestOpen(false);
    setRankingOpen(false);
  }, [state.shopRequest, nearbyMerchant]);

  useEffect(() => {
    const request = state.questRequest;
    if (request === null) {
      return;
    }
    setQuestNpcId(request.npcId);
    setQuestOpen(true);
    setShopOpen(false);
    setBagOpen(false);
    setRankingOpen(false);
  }, [state.questRequest]);

  useEffect(() => {
    const request = state.dungeonRequest;
    if (request === null) {
      return;
    }
    setDungeonNpcId(request.npcId);
    setDungeonOpen(true);
    setShopOpen(false);
    setQuestOpen(false);
    setBagOpen(false);
    setFriendsOpen(false);
    setGuildOpen(false);
    setRankingOpen(false);
    requestDungeonStatus(request.npcId);
  }, [state.dungeonRequest, requestDungeonStatus]);

  // The dock follows the map's own quest givers; a stale panel from the
  // previous map must not cover the destination's combat view.
  useEffect(() => {
    setQuestOpen(false);
    setQuestNpcId(null);
    setDungeonOpen(false);
    setDungeonNpcId(null);
    setAuctionOpen(false);
  }, [state.mapId]);

  const buyOffer = useCallback(
    (offer: ShopOffer, quantity: number) => {
      if (nearbyMerchant !== null) {
        shopBuy(nearbyMerchant.id, offer.templateId, quantity);
      }
    },
    [nearbyMerchant, shopBuy],
  );

  return (
    <div className="shell">
      <div className="canvas-layer" ref={containerRef} aria-hidden="true" />

      <header className="hud hud-top">
        <div className="hud-left">
          <section className="player-card" data-testid="player-card" aria-label="角色状态">
            <div className="player-card-title">
              <span className="player-card-name">{character.name}</span>
              <span className="player-card-class">
                {classDefinition.name} Lv.{level}
              </span>
              <span
                className="pvp-badge"
                data-testid="pvp-mode"
                data-pvp={pvpEnabled ? 'open' : 'safe'}
                data-map-id={state.mapId}
              >
                {pvpEnabled ? '野外 · 可自由 PK' : '主城安全区 · 禁止 PK'}
              </span>
            </div>
            <p className="vitals" data-testid="vitals">
              <span className="vital-hp">
                HP {self?.hp ?? character.hp}/{self?.maxHp ?? character.maxHp}
              </span>
              <span className="vital-mp">
                法力 {self?.mp ?? character.mp}/{self?.maxMp ?? character.maxMp}
              </span>
              {state.shield !== null ? (
                <span className="shield-chip" data-testid="self-shield">
                  护盾 {state.shield.amount}
                </span>
              ) : null}
            </p>
            <div
              className="exp-row"
              data-testid="exp-bar"
              data-exp={exp}
              data-exp-next={expToNextLevel}
            >
              <div className="exp-track" aria-hidden="true">
                <span style={{ width: `${String(expPercent(exp, expToNextLevel))}%` }} />
              </div>
              <span className="exp-label">
                经验 {exp}/{expToNextLevel}
              </span>
              <span className="gold-label" data-testid="gold">
                金币 {gold}
              </span>
            </div>
            <div className="player-actions">
              <button
                type="button"
                className={`bag-toggle${state.bagPulse ? ' bag-pulse' : ''}`}
                data-testid="inventory-toggle"
                aria-expanded={bagOpen}
                onClick={() => {
                  const next = !bagOpen;
                  setBagOpen(next);
                  if (next) {
                    // Panels share the right dock with the merchant and quests,
                    // so opening the bag replaces them instead of stacking.
                    setShopOpen(false);
                    setQuestOpen(false);
                    setFriendsOpen(false);
                    setGuildOpen(false);
                    setDungeonOpen(false);
                    setRankingOpen(false);
                  }
                }}
              >
                背包 B
              </button>
              <button
                type="button"
                className="bag-toggle"
                data-testid="character-toggle"
                aria-expanded={characterOpen}
                onClick={() => {
                  setCharacterOpen((open) => !open);
                }}
              >
                角色 C
              </button>
              {inDungeon ? (
                <button
                  type="button"
                  className="bag-toggle dungeon-leave"
                  data-testid="dungeon-leave"
                  onClick={() => {
                    leaveDungeon();
                  }}
                >
                  离开副本
                </button>
              ) : null}
              <button
                type="button"
                className="bag-toggle"
                data-testid="quest-toggle"
                aria-expanded={questOpen}
                onClick={() => {
                  if (questOpen) {
                    setQuestOpen(false);
                  } else {
                    openQuestPanel(null);
                  }
                }}
              >
                任务 J
              </button>
              <button
                type="button"
                className="bag-toggle"
                data-testid="friend-toggle"
                aria-expanded={friendsOpen}
                onClick={() => {
                  const next = !friendsOpen;
                  setFriendsOpen(next);
                  if (next) {
                    setShopOpen(false);
                    setQuestOpen(false);
                    setBagOpen(false);
                    setGuildOpen(false);
                    setRankingOpen(false);
                  }
                }}
              >
                好友
                {state.friends !== null && state.friends.incoming.length > 0 ? (
                  <em className="friend-badge" data-testid="friend-badge">
                    {state.friends.incoming.length}
                  </em>
                ) : null}
              </button>
              <button
                type="button"
                className="bag-toggle"
                data-testid="guild-toggle"
                aria-expanded={guildOpen}
                onClick={() => {
                  const next = !guildOpen;
                  setGuildOpen(next);
                  if (next) {
                    setShopOpen(false);
                    setQuestOpen(false);
                    setBagOpen(false);
                    setFriendsOpen(false);
                    setRankingOpen(false);
                  }
                }}
              >
                行会
                {state.guildInvite !== null ? (
                  <em className="friend-badge" data-testid="guild-badge">
                    邀
                  </em>
                ) : null}
              </button>
              <button
                type="button"
                className="bag-toggle"
                data-testid="ranking-toggle"
                aria-expanded={rankingOpen}
                onClick={() => {
                  const next = !rankingOpen;
                  setRankingOpen(next);
                  if (next) {
                    setShopOpen(false);
                    setQuestOpen(false);
                    setBagOpen(false);
                    setFriendsOpen(false);
                    setGuildOpen(false);
                  }
                }}
              >
                排行
              </button>
              {nearbyMerchant !== null ? (
                <button
                  type="button"
                  className="bag-toggle shop-toggle"
                  data-testid="shop-toggle"
                  aria-expanded={shopOpen}
                  onClick={() => {
                    const next = !shopOpen;
                    setShopTab('buy');
                    setShopOpen(next);
                    if (next) {
                      setBagOpen(false);
                      setQuestOpen(false);
                      setFriendsOpen(false);
                      setGuildOpen(false);
                      setRankingOpen(false);
                    }
                  }}
                >
                  {nearbyMerchant.name}
                </button>
              ) : null}
              {nearbyAuctioneer !== null ? (
                <button
                  type="button"
                  className="bag-toggle auction-toggle"
                  data-testid="auction-toggle"
                  aria-expanded={auctionOpen}
                  onClick={() => {
                    if (auctionOpen) {
                      setAuctionOpen(false);
                    } else {
                      openAuction(nearbyAuctioneer.id);
                    }
                  }}
                >
                  {nearbyAuctioneer.name}
                </button>
              ) : null}
              {nearbyMailbox !== null ? (
                <button
                  type="button"
                  className="bag-toggle mail-toggle"
                  data-testid="mail-toggle"
                  aria-expanded={mailOpen}
                  data-unread={state.mail !== null && state.mail.unreadCount > 0 ? 'true' : 'false'}
                  onClick={() => {
                    if (mailOpen) {
                      setMailOpen(false);
                    } else {
                      openMail(nearbyMailbox.id);
                    }
                  }}
                >
                  {nearbyMailbox.name}
                  {state.mail !== null && state.mail.unreadCount > 0
                    ? ` ${String(state.mail.unreadCount)}`
                    : ''}
                </button>
              ) : null}
              <button
                type="button"
                className="bag-toggle"
                data-testid="sfx-toggle"
                data-muted={state.sfxMuted ? 'true' : 'false'}
                aria-pressed={!state.sfxMuted}
                onClick={toggleSfx}
              >
                音效 {state.sfxMuted ? '关' : '开'}
              </button>
              <button
                type="button"
                className="bag-toggle"
                data-testid="exit-world"
                onClick={onExit}
              >
                返回角色
              </button>
            </div>
            {trackedQuests.length > 0 ? (
              <div className="quest-tracker" data-testid="quest-tracker">
                <div className="quest-tracker-heading">
                  <span>任务追踪</span>
                  <button
                    type="button"
                    className="quest-tracker-open"
                    data-testid="quest-tracker-open"
                    onClick={() => {
                      openQuestPanel(null);
                    }}
                  >
                    全部
                  </button>
                </div>
                <ul>
                  {trackedQuests.map((quest) => {
                    const giverMap = locateNpc(quest.giverNpcId)?.mapName;
                    return (
                      <li
                        key={quest.questId}
                        data-testid="quest-tracker-row"
                        data-quest-id={quest.questId}
                        data-status={quest.status}
                        data-progress={quest.progress}
                        data-repeat={quest.repeat ?? 'once'}
                      >
                        <span className="quest-tracker-title">
                          {quest.repeat === 'daily' ? (
                            <span className="quest-repeat-tag">日常</span>
                          ) : null}
                          {quest.title}
                        </span>
                        <span className="quest-tracker-meta">
                          {quest.status === 'completed'
                            ? `可交付 · ${giverMap === undefined ? '' : `${giverMap}·`}${quest.giverNpcName}`
                            : `${questObjectiveLabel(quest.objective)} ${questObjectiveProgressLabel(quest.objective, quest.progress)}`}
                        </span>
                        {questNavigation?.questId === quest.questId ? (
                          <button
                            type="button"
                            className="quest-tracker-action"
                            data-testid="quest-tracker-nav-stop"
                            onClick={() => {
                              stopQuestNavigation();
                            }}
                          >
                            停止
                          </button>
                        ) : quest.status === 'completed' ? (
                          <button
                            type="button"
                            className="quest-tracker-action"
                            data-testid="quest-tracker-return"
                            data-quest-id={quest.questId}
                            onClick={() => {
                              navigateQuest(quest.questId, 'return');
                            }}
                          >
                            去交付
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="quest-tracker-action"
                            data-testid="quest-tracker-hunt"
                            data-quest-id={quest.questId}
                            onClick={() => {
                              navigateQuest(quest.questId, 'hunt');
                            }}
                          >
                            前往
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : availableQuest !== null ? (
              <p className="quest-hint" data-testid="quest-hint">
                可接任务：{availableQuest.title}（
                {availableLocation === null
                  ? availableQuest.giverNpcName
                  : `${availableLocation.mapName}·${availableLocation.npcName}`}
                ）· 打开任务面板可一键前往接取
              </p>
            ) : null}
            {questNavigation !== null && questNavLabel !== null ? (
              <div
                className="quest-nav-banner"
                data-testid="quest-nav-banner"
                data-status={questNavigation.status}
                data-purpose={questNavigation.purpose}
                data-quest-id={questNavigation.questId}
                aria-live="polite"
              >
                <span>{questNavLabel}</span>
                <button
                  type="button"
                  data-testid="quest-nav-stop"
                  onClick={() => {
                    stopQuestNavigation();
                  }}
                >
                  停止
                </button>
              </div>
            ) : null}
          </section>

          {state.partyInvite !== null ? (
            <section className="party-invite" data-testid="party-invite" aria-live="polite">
              <p>
                <strong>{state.partyInvite.fromDisplayName}</strong> 邀请你组队
              </p>
              <div className="party-invite-actions">
                <button
                  type="button"
                  className="party-accept"
                  data-testid="party-invite-accept"
                  onClick={() => {
                    acceptPartyInvite();
                  }}
                >
                  接受
                </button>
                <button
                  type="button"
                  className="party-decline"
                  data-testid="party-invite-decline"
                  onClick={() => {
                    declinePartyInvite();
                  }}
                >
                  拒绝
                </button>
              </div>
            </section>
          ) : null}

          {state.guildInvite !== null ? (
            <section
              className="party-invite guild-invite"
              data-testid="guild-invite"
              aria-live="polite"
            >
              <p>
                <strong>{state.guildInvite.fromDisplayName}</strong> 邀请你加入行会「
                {state.guildInvite.guildName}」
              </p>
              <div className="party-invite-actions">
                <button
                  type="button"
                  className="party-accept"
                  data-testid="guild-invite-accept"
                  onClick={() => {
                    acceptGuildInvite();
                  }}
                >
                  接受
                </button>
                <button
                  type="button"
                  className="party-decline"
                  data-testid="guild-invite-decline"
                  onClick={() => {
                    declineGuildInvite();
                  }}
                >
                  拒绝
                </button>
              </div>
            </section>
          ) : null}

          {state.tradeInvite !== null ? (
            <section
              className="party-invite trade-invite"
              data-testid="trade-invite"
              aria-live="polite"
            >
              <p>
                <strong>{state.tradeInvite.fromDisplayName}</strong> 请求与你面对面交易
              </p>
              <div className="party-invite-actions">
                <button
                  type="button"
                  className="party-accept"
                  data-testid="trade-invite-accept"
                  onClick={() => {
                    acceptTradeInvite();
                  }}
                >
                  接受
                </button>
                <button
                  type="button"
                  className="party-decline"
                  data-testid="trade-invite-decline"
                  onClick={() => {
                    declineTradeInvite();
                  }}
                >
                  拒绝
                </button>
              </div>
            </section>
          ) : null}

          {state.party !== null ? (
            <section className="party-panel" data-testid="party-panel" aria-label="队伍">
              <div className="panel-heading">
                <h2>队伍</h2>
                <span data-testid="party-size">
                  {state.party.members.length}/{state.party.maxMembers}
                </span>
                <button
                  type="button"
                  className="party-leave"
                  data-testid="party-leave"
                  onClick={() => {
                    leaveParty();
                  }}
                >
                  离队
                </button>
              </div>
              <ul data-testid="party-members">
                {state.party.members.map((member) => (
                  <li
                    key={member.playerId}
                    data-testid="party-member"
                    data-player-id={member.playerId}
                    data-name={member.displayName}
                    data-leader={member.leader ? 'true' : 'false'}
                    data-alive={member.alive ? 'true' : 'false'}
                    data-connected={member.connected ? 'true' : 'false'}
                  >
                    <span className="party-member-name">
                      {member.displayName}
                      {member.leader ? <em>队长</em> : null}
                      {member.playerId === state.selfId ? <em>你</em> : null}
                    </span>
                    <span className="party-member-meta">
                      Lv.{member.level} · {member.hp}/{member.maxHp}
                    </span>
                    <span className={`party-member-state ${member.alive ? '' : 'offline'}`}>
                      {!member.connected ? '断线' : member.alive ? '在线' : '倒下'}
                    </span>
                    {partyLeaderId === state.selfId && member.playerId !== state.selfId ? (
                      <span className="party-member-actions">
                        <button
                          type="button"
                          data-testid="party-transfer"
                          title={`把队长交给 ${member.displayName}`}
                          onClick={() => {
                            transferPartyLeader(member.playerId);
                          }}
                        >
                          移交
                        </button>
                        <button
                          type="button"
                          className="party-kick"
                          data-testid="party-kick"
                          title={`把 ${member.displayName} 移出队伍`}
                          onClick={() => {
                            kickPartyMember(member.playerId);
                          }}
                        >
                          踢出
                        </button>
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <section className={`connection connection-${state.status}`} aria-live="polite">
          <div className="connection-heading">
            <span className="connection-label">世界连接</span>
            <span
              className="connection-value"
              data-testid="connection-status"
              data-status={state.status}
            >
              {STATUS_LABEL[state.status]}
            </span>
          </div>
          {state.status === 'connected' ? null : (
            <p className="connection-detail">
              {state.detail}
              {selfName !== undefined ? ` · ${selfName}` : ''}
            </p>
          )}
          <div className="connection-meta">
            <span data-testid="latency">{state.latencyMs ?? '—'} ms</span>
            <span data-testid="room-id">{state.roomId ?? '—'}</span>
            <span data-testid="map-name" data-map-id={state.mapId}>
              {mapName}
            </span>
            {inDungeon ? (
              <span className="dungeon-badge" data-testid="dungeon-badge">
                副本
              </span>
            ) : null}
            {(state.status === 'failed' || state.status === 'disconnected') && (
              <button type="button" className="rejoin" onClick={rejoin}>
                重新加入
              </button>
            )}
          </div>
        </section>
      </header>

      {bossMonster !== null ? (
        <section
          className={`hud hud-boss boss-bar${bossMonster.enraged ? ' enraged' : ''}`}
          aria-label="世界首领"
          data-testid="boss-bar"
          data-monster-id={bossMonster.monsterId}
          data-enraged={bossMonster.enraged ? 'true' : 'false'}
          data-hp={bossMonster.hp}
          data-max-hp={bossMonster.maxHp}
        >
          <div className="boss-bar-heading">
            <span className="boss-bar-tag">世界首领</span>
            <strong data-testid="boss-bar-name">{bossMonster.displayName}</strong>
            <span className="boss-bar-level">Lv.{bossMonster.level}</span>
            {bossMonster.enraged ? (
              <em className="boss-bar-enraged" data-testid="boss-bar-enraged">
                狂暴
              </em>
            ) : null}
            <span className="boss-bar-hp" data-testid="boss-bar-hp">
              {bossMonster.hp}/{bossMonster.maxHp}
            </span>
          </div>
          <div
            className="boss-bar-track"
            role="progressbar"
            aria-label="首领生命"
            aria-valuemin={0}
            aria-valuemax={bossMonster.maxHp}
            aria-valuenow={bossMonster.hp}
          >
            <span
              className="boss-bar-fill"
              style={{ width: `${String(hpPercent(bossMonster.hp, bossMonster.maxHp))}%` }}
            />
          </div>
        </section>
      ) : null}

      <div className="hud hud-right">
        <aside className="players-panel" aria-label="在线玩家">
          <Minimap
            mapId={state.mapId}
            selfId={state.selfId}
            players={state.players}
            monsters={state.monsters}
            loot={state.loot}
            questMarkers={questMarkers}
            partyPlayerIds={partyPlayerIds}
          />
          <div className="panel-heading">
            <h2>附近玩家</h2>
            <span>
              <span data-testid="player-count">{state.players.length}</span>
              {state.roomPlayerCount > state.players.length
                ? ` / ${String(state.roomPlayerCount)}`
                : ''}
            </span>
          </div>
          <ul>
            {state.players.map((player) => {
              const tile = tileOf(player);
              const isSelf = player.playerId === state.selfId;
              return (
                <li
                  key={player.playerId}
                  data-testid="player-row"
                  data-player-id={player.playerId}
                  data-name={player.displayName}
                  data-self={isSelf ? 'true' : 'false'}
                  data-tile-x={tile.x}
                  data-tile-y={tile.y}
                  data-connected={player.connected ? 'true' : 'false'}
                  data-moving={player.moving ? 'true' : 'false'}
                  data-alive={player.alive ? 'true' : 'false'}
                  data-hp={player.hp}
                  data-max-hp={player.maxHp}
                >
                  <span
                    className="swatch"
                    style={{
                      background: COLOR_HEX[player.colorIndex % COLOR_HEX.length] ?? COLOR_HEX[0],
                    }}
                  />
                  <span className="player-name">
                    {player.displayName}
                    {isSelf ? <em>你</em> : null}
                  </span>
                  <span className="player-coords">
                    {player.hp}/{player.maxHp}
                  </span>
                  <span className={`player-state ${player.alive ? '' : 'offline'}`}>
                    {!player.alive ? '倒下' : player.connected ? '在线' : '断线'}
                  </span>
                  {!isSelf ? (
                    <span className="player-row-actions">
                      {player.alive ? (
                        <button
                          type="button"
                          className="player-attack"
                          data-testid="player-attack"
                          data-player-id={player.playerId}
                          onClick={() => {
                            attackEntity(player.playerId);
                          }}
                        >
                          攻击
                        </button>
                      ) : null}
                      {player.connected &&
                      state.party?.members.some((member) => member.playerId === player.playerId) !==
                        true ? (
                        <button
                          type="button"
                          className="player-invite"
                          data-testid="player-invite"
                          data-player-id={player.playerId}
                          disabled={
                            state.party !== null &&
                            state.party.members.length >= state.party.maxMembers
                          }
                          onClick={() => {
                            inviteToParty(player.playerId);
                          }}
                        >
                          邀请
                        </button>
                      ) : null}
                      {player.connected && !friendIds.has(player.playerId) ? (
                        state.friends?.outgoing.some(
                          (request) => request.playerId === player.playerId,
                        ) === true ? (
                          <button type="button" className="player-friend" disabled>
                            已申请
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="player-friend"
                            data-testid="player-add-friend"
                            data-player-id={player.playerId}
                            onClick={() => {
                              requestFriend(player.playerId);
                            }}
                          >
                            加好友
                          </button>
                        )
                      ) : null}
                      {player.connected && isGuildLeader && !guildMemberIds.has(player.playerId) ? (
                        <button
                          type="button"
                          className="player-guild"
                          data-testid="player-guild-invite"
                          data-player-id={player.playerId}
                          onClick={() => {
                            inviteToGuild(player.playerId);
                          }}
                        >
                          邀请入会
                        </button>
                      ) : null}
                      {player.connected &&
                      player.alive &&
                      self !== undefined &&
                      Math.hypot(
                        self.x / TILE_UNITS - player.x / TILE_UNITS,
                        self.y / TILE_UNITS - player.y / TILE_UNITS,
                      ) <= TRADE_RANGE_TILES ? (
                        <button
                          type="button"
                          className="player-trade"
                          data-testid="player-trade"
                          data-player-id={player.playerId}
                          onClick={() => {
                            inviteToTrade(player.playerId);
                          }}
                        >
                          交易
                        </button>
                      ) : null}
                    </span>
                  ) : null}
                </li>
              );
            })}
            {state.players.length === 0 ? <li className="empty">附近没有其他玩家</li> : null}
          </ul>
        </aside>

        <aside
          className={`combat-panel${combatInfoOpen ? '' : ' collapsed'}`}
          aria-label="战斗"
          data-testid="combat-info"
        >
          <div className="panel-heading combat-panel-heading">
            <h2>战斗信息</h2>
            <button
              type="button"
              className="combat-info-toggle"
              data-testid="combat-info-toggle"
              aria-expanded={combatInfoOpen}
              onClick={() => {
                setCombatInfoOpen((open) => !open);
              }}
            >
              {combatInfoOpen ? '收起' : '展开'}
            </button>
          </div>
          <section className="target-panel" data-testid="target-panel">
            <div className="panel-heading">
              <h2>当前目标</h2>
              <span data-testid="monster-count">附近怪物 {state.monsters.length}</span>
            </div>
            {targetMonster === undefined && targetPlayer === undefined ? (
              <p className="target-empty">点击附近的怪物或其他玩家发起攻击</p>
            ) : targetMonster !== undefined ? (
              <>
                <div className="target-heading">
                  <strong data-testid="target-name">{targetMonster.displayName}</strong>
                  <span>Lv.{targetMonster.level}</span>
                  <span
                    data-testid="target-kind"
                    data-kind="monster"
                    data-boss={targetMonster.boss ? 'true' : 'false'}
                  >
                    {targetMonster.boss ? '首领' : '怪物'}
                  </span>
                  <span
                    data-testid="target-state"
                    data-enraged={targetMonster.enraged ? 'true' : 'false'}
                  >
                    {targetMonster.enraged
                      ? '狂暴'
                      : (MONSTER_STATE_LABELS[targetMonster.state] ?? '')}
                  </span>
                </div>
                <div className="hp-track">
                  <span
                    className="hp-fill"
                    style={{
                      width: `${String(hpPercent(targetMonster.hp, targetMonster.maxHp))}%`,
                    }}
                  />
                </div>
                <div className="target-footer">
                  <p className="target-hp" data-testid="target-hp">
                    {targetMonster.hp}/{targetMonster.maxHp}
                  </p>
                  {attackingTargetIsShown(targetMonster.monsterId) ? (
                    <button
                      type="button"
                      className="target-attack stopping"
                      data-testid="target-stop"
                      onClick={() => {
                        stopAutoAttack();
                      }}
                    >
                      停止攻击
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="target-attack"
                      data-testid="target-attack"
                      onClick={() => {
                        attackEntity(targetMonster.monsterId);
                      }}
                    >
                      攻击
                    </button>
                  )}
                </div>
                {attackingTargetIsShown(targetMonster.monsterId) && autoAttack !== null ? (
                  <AutoAttackBar autoAttack={autoAttack} progress={autoProgress} />
                ) : null}
              </>
            ) : targetPlayer !== undefined ? (
              <>
                <div className="target-heading">
                  <strong data-testid="target-name">{targetPlayer.displayName}</strong>
                  <span>Lv.{targetPlayer.level}</span>
                  <span data-testid="target-kind" data-kind="player">
                    玩家
                  </span>
                  <span data-testid="target-state">
                    {!targetPlayer.alive ? '倒下' : targetPlayer.connected ? '在线' : '断线'}
                  </span>
                </div>
                <div className="hp-track">
                  <span
                    className="hp-fill"
                    style={{ width: `${String(hpPercent(targetPlayer.hp, targetPlayer.maxHp))}%` }}
                  />
                </div>
                <div className="target-footer">
                  <p className="target-hp" data-testid="target-hp">
                    {targetPlayer.hp}/{targetPlayer.maxHp}
                  </p>
                  {attackingTargetIsShown(targetPlayer.playerId) ? (
                    <button
                      type="button"
                      className="target-attack stopping"
                      data-testid="target-stop"
                      onClick={() => {
                        stopAutoAttack();
                      }}
                    >
                      停止攻击
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="target-attack"
                      data-testid="target-attack"
                      disabled={!pvpEnabled || !targetPlayer.alive}
                      title={pvpEnabled ? '攻击玩家' : '安全区内禁止攻击玩家'}
                      onClick={() => {
                        attackEntity(targetPlayer.playerId);
                      }}
                    >
                      {pvpEnabled ? '攻击玩家' : '安全区'}
                    </button>
                  )}
                </div>
                {attackingTargetIsShown(targetPlayer.playerId) && autoAttack !== null ? (
                  <AutoAttackBar autoAttack={autoAttack} progress={autoProgress} />
                ) : null}
              </>
            ) : null}
          </section>

          <section className="monster-list-panel" aria-label="附近怪物">
            <ul data-testid="monster-list">
              {state.monsters.map((monster) => (
                <li key={monster.monsterId}>
                  <button
                    type="button"
                    className={`monster-row${monster.monsterId === state.selectedTargetId ? ' selected' : ''}${monster.boss ? ' boss' : ''}${monster.enraged ? ' enraged' : ''}`}
                    data-testid="monster-row"
                    data-monster-id={monster.monsterId}
                    data-hp={monster.hp}
                    data-max-hp={monster.maxHp}
                    data-state={monster.state}
                    data-boss={monster.boss ? 'true' : 'false'}
                    data-enraged={monster.enraged ? 'true' : 'false'}
                    onClick={() => {
                      selectTarget(monster.monsterId);
                      attack(monster.monsterId);
                    }}
                  >
                    <span>
                      {monster.boss ? <em className="boss-tag">首领</em> : null}
                      {monster.displayName}
                    </span>
                    <span>
                      {monster.hp}/{monster.maxHp}
                    </span>
                    <span>{MONSTER_STATE_LABELS[monster.state] ?? monster.state}</span>
                  </button>
                </li>
              ))}
              {state.monsters.length === 0 ? <li className="empty">附近没有怪物</li> : null}
            </ul>
          </section>

          <section className="loot-panel" aria-label="地面掉落">
            <div className="panel-heading">
              <h2>附近掉落</h2>
              <span data-testid="loot-count">{state.loot.length}</span>
            </div>
            <ul data-testid="loot-list">
              {state.loot.map((drop) => {
                const lockRemaining = drop.pickupLockedUntil - Date.now();
                const locked = lockRemaining > 0;
                return (
                  <li key={drop.dropId}>
                    <button
                      type="button"
                      className={`loot-row${locked ? ' locked' : ''}`}
                      data-testid="loot-row"
                      data-drop-id={drop.dropId}
                      data-template-id={drop.templateId}
                      data-owner-id={drop.ownerId}
                      data-pickup-locked={locked ? 'true' : 'false'}
                      disabled={locked}
                      onClick={() => {
                        pickup(drop.dropId);
                      }}
                    >
                      <ItemIcon templateId={drop.templateId} />
                      <span>{drop.displayName}</span>
                      <span className="loot-qty">×{drop.quantity}</span>
                      <span className={locked ? 'loot-lock' : 'loot-action'}>
                        {locked ? `争夺 ${String(Math.ceil(lockRemaining / 1_000))}s` : '拾取'}
                      </span>
                    </button>
                  </li>
                );
              })}
              {state.loot.length === 0 ? <li className="empty">击败怪物后会掉落物品</li> : null}
            </ul>
          </section>

          <section className="combat-log-panel" aria-label="战斗日志">
            <div className="panel-heading">
              <h2>战斗记录</h2>
            </div>
            <ul data-testid="combat-log">
              {state.combatLog.length === 0 ? <li className="empty">尚未发生战斗</li> : null}
              {state.combatLog.map((entry) => (
                <li key={entry.id} data-testid="combat-log-entry" data-tone={entry.tone}>
                  {entry.text}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      <aside className="hud skill-dock" aria-label="技能">
        <section className="skill-bar">
          <div className="panel-heading">
            <h2>技能</h2>
            <span className="skill-hint">
              {state.combatProfile?.autoCombat === true ? (
                <em
                  className="auto-combat-badge"
                  data-testid="auto-combat-badge"
                  title="锁定目标后，服务端会按冷却自动释放技能"
                >
                  自动施法
                </em>
              ) : null}
              {autoPotionRule !== null ? (
                <button
                  type="button"
                  className={`auto-potion-toggle${state.autoPotionEnabled ? ' active' : ''}`}
                  data-testid="auto-potion-toggle"
                  data-enabled={state.autoPotionEnabled ? 'true' : 'false'}
                  title={`自动战斗时，生命低于 ${String(
                    Math.round(autoPotionRule.hpBelowPermille / 10),
                  )}% 或法力低于 ${String(
                    Math.round(autoPotionRule.mpBelowPermille / 10),
                  )}% 自动使用背包里的药水`}
                  onClick={() => {
                    toggleAutoPotion();
                  }}
                >
                  自动喝药
                </button>
              ) : null}
              {lastPotion !== null && now - lastPotion.at < 3_000 ? (
                <em className="auto-potion-flash" data-testid="auto-potion-flash">
                  {lastPotion.name}
                  {lastPotion.healedHp > 0 ? ` +${String(lastPotion.healedHp)}` : ''}
                  {lastPotion.healedMp > 0 ? ` +${String(lastPotion.healedMp)} 法力` : ''}
                </em>
              ) : null}
              点击怪物攻击 · 快捷键
            </span>
          </div>
          <div className="skill-list">
            {skills.map((skill, index) => {
              const remaining = Math.max(0, (state.skillCooldowns[skill.id] ?? 0) - now);
              const needsTarget = skill.target === 'enemy' && state.selectedTargetId === null;
              const noMana = (self?.mp ?? 0) < skill.mpCost;
              const disabled = remaining > 0 || needsTarget || noMana || isDead;
              return (
                <button
                  key={skill.id}
                  type="button"
                  className={`skill-button${remaining > 0 ? ' cooling' : ''}`}
                  data-testid={`skill-${String(index + 1)}`}
                  data-skill-id={skill.id}
                  data-cooldown-ms={Math.ceil(remaining)}
                  disabled={disabled}
                  title={skill.description}
                  onClick={() => {
                    triggerSkill(skill);
                  }}
                >
                  <span className="skill-key">{skill.hotkey}</span>
                  <span className="skill-name">{skill.name}</span>
                  <span className="skill-cost">{skill.mpCost} MP</span>
                  {remaining > 0 ? (
                    <span className="skill-cooldown">{Math.ceil(remaining / 1_000)}s</span>
                  ) : null}
                </button>
              );
            })}
            {skills.length === 0 ? <p className="target-empty">正在同步技能…</p> : null}
          </div>
        </section>
      </aside>

      <aside
        className={`hud chat-panel${chatOpen ? '' : ' collapsed'}`}
        aria-label="聊天"
        data-testid="chat-panel"
      >
        <div className="panel-heading">
          <div className="chat-channel-tabs" role="tablist" aria-label="筛选聊天频道">
            {(
              [
                ['all', '全部'],
                ['map', '附近'],
                ['world', '世界'],
                ['party', '队伍'],
                ['guild', '行会'],
                ['whisper', '私聊'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={chatFilter === key}
                className={chatFilter === key ? 'active' : ''}
                data-testid={`chat-filter-${key}`}
                disabled={
                  (key === 'party' && state.party === null) ||
                  (key === 'guild' && state.guild === null)
                }
                title={
                  key === 'party' && state.party === null
                    ? '加入队伍后可查看队伍消息'
                    : key === 'guild' && state.guild === null
                      ? '加入行会后可查看行会消息'
                      : undefined
                }
                onClick={() => {
                  chatPinnedRef.current = true;
                  setChatFilter(key);
                }}
              >
                {label}
                {key === 'whisper' && whisperUnread ? (
                  <span
                    className="chat-unread"
                    data-testid="chat-unread-whisper"
                    aria-label="有新的私聊"
                  />
                ) : null}
              </button>
            ))}
          </div>
          <span>
            {chatFilter === 'world'
              ? '世界'
              : chatFilter === 'party'
                ? `${state.party?.members.length ?? 0} 人`
                : chatFilter === 'guild'
                  ? (state.guild?.name ?? '未加入行会')
                  : chatFilter === 'whisper'
                    ? (whisperTarget?.displayName ?? '未选择对象')
                    : mapName}
          </span>
          <button
            type="button"
            className="chat-toggle"
            data-testid="chat-toggle"
            aria-expanded={chatOpen}
            onClick={() => {
              setChatOpen((open) => !open);
            }}
          >
            {chatOpen ? '收起' : '展开'}
          </button>
        </div>
        {state.systemMessages.length > 0 ? (
          <ul className="system-log" data-testid="system-log">
            {state.systemMessages.slice(-8).map((entry) => (
              <li key={entry.id} data-testid="system-message" data-kind={entry.kind}>
                <span className="system-tag">系统</span>
                <span>{entry.message}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <ul
          data-testid="chat-log"
          ref={chatLogRef}
          onScroll={(event) => {
            const log = event.currentTarget;
            chatPinnedRef.current = log.scrollHeight - log.scrollTop - log.clientHeight < 24;
          }}
        >
          {visibleMessages.length === 0 ? (
            <li className="empty">
              {chatFilter === 'world'
                ? '世界频道对当前区服的所有在线玩家可见'
                : chatFilter === 'party'
                  ? '队伍消息只有队伍成员能看到'
                  : chatFilter === 'guild'
                    ? '行会消息只有行会成员能看到'
                    : chatFilter === 'map'
                      ? '同地图的玩家都能看到这里的消息'
                      : chatFilter === 'whisper'
                        ? whisperTarget === null
                          ? '在好友列表点击「私聊」开始对话'
                          : `正在与 ${whisperTarget.displayName} 私聊，只有你们两人能看到`
                        : '附近、世界、队伍、行会与私聊消息会一起显示在这里'}
            </li>
          ) : null}
          {visibleMessages.map((message) => (
            <li
              key={message.messageId}
              data-testid="chat-message"
              data-player-id={message.playerId}
              data-channel={message.channel}
            >
              {message.channel === 'world' ? (
                <span className="chat-channel-tag world">世界</span>
              ) : null}
              {message.channel === 'party' ? <span className="chat-channel-tag">队伍</span> : null}
              {message.channel === 'guild' ? (
                <span className="chat-channel-tag guild">行会</span>
              ) : null}
              {message.channel === 'whisper' ? (
                <span className="chat-channel-tag whisper">
                  {message.playerId === state.selfId
                    ? `→ ${message.targetDisplayName ?? '好友'}`
                    : '私聊'}
                </span>
              ) : null}
              {message.playerId !== state.selfId && onlineFriendIds.has(message.playerId) ? (
                <button
                  type="button"
                  className="chat-author chat-author-action"
                  data-testid="chat-author-whisper"
                  data-player-id={message.playerId}
                  title={`点击私聊 ${message.displayName}`}
                  onClick={() => {
                    startWhisperTo(message.playerId, message.displayName);
                  }}
                >
                  {message.displayName}
                </button>
              ) : (
                <span className="chat-author">{message.displayName}</span>
              )}
              <span className="chat-text">{message.message}</span>
            </li>
          ))}
        </ul>
        <form
          className="chat-form"
          onSubmit={(event) => {
            event.preventDefault();
            submitChat();
          }}
        >
          <select
            className="chat-send-channel"
            data-testid="chat-send-channel"
            aria-label="发言频道"
            value={chatSendChannel}
            onChange={(event) => {
              const next = event.currentTarget.value;
              if (next === 'world') {
                setChatSendChannel('world');
              } else if (next === 'party') {
                setChatSendChannel('party');
              } else if (next === 'guild') {
                setChatSendChannel('guild');
              } else if (next === 'whisper' && whisperTarget !== null) {
                setChatSendChannel('whisper');
              } else {
                setChatSendChannel('map');
              }
            }}
          >
            <option value="map">附近</option>
            <option value="world">世界</option>
            <option value="party" disabled={state.party === null}>
              队伍
            </option>
            <option value="guild" disabled={state.guild === null}>
              行会
            </option>
            <option value="whisper" disabled={whisperTarget === null}>
              {whisperTarget === null ? '私聊（未选择）' : `私聊·${whisperTarget.displayName}`}
            </option>
          </select>
          {whisperTarget !== null ? (
            <button
              type="button"
              className="chat-whisper-close"
              data-testid="chat-whisper-close"
              title="结束私聊"
              onClick={endWhisper}
            >
              ×
            </button>
          ) : null}
          <input
            type="text"
            ref={chatInputRef}
            data-testid="chat-input"
            placeholder={
              chatSendChannel === 'world'
                ? '发送到世界频道（每人每 10 秒一次）…'
                : chatSendChannel === 'party'
                  ? '发送到队伍…'
                  : chatSendChannel === 'guild'
                    ? '发送到行会…'
                    : chatSendChannel === 'whisper'
                      ? `发送给 ${whisperTarget?.displayName ?? '好友'}…`
                      : '说点什么…'
            }
            maxLength={CHAT_MESSAGE_MAX_LENGTH}
            value={chatDraft}
            onChange={(event) => {
              setChatDraft(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowUp') {
                const history = chatHistoryRef.current;
                if (history.length === 0) {
                  return;
                }
                event.preventDefault();
                chatHistoryIndexRef.current =
                  chatHistoryIndexRef.current < 0
                    ? history.length - 1
                    : Math.max(0, chatHistoryIndexRef.current - 1);
                setChatDraft(history[chatHistoryIndexRef.current] ?? '');
              } else if (event.key === 'ArrowDown') {
                if (chatHistoryIndexRef.current < 0) {
                  return;
                }
                event.preventDefault();
                const next = chatHistoryIndexRef.current + 1;
                if (next >= chatHistoryRef.current.length) {
                  chatHistoryIndexRef.current = -1;
                  setChatDraft('');
                } else {
                  chatHistoryIndexRef.current = next;
                  setChatDraft(chatHistoryRef.current[next] ?? '');
                }
              }
            }}
          />
          <button
            type="submit"
            data-testid="chat-send"
            disabled={chatSendChannel === 'world' && worldChatRemaining > 0}
          >
            {chatSendChannel === 'world' && worldChatRemaining > 0
              ? `世界 ${String(
                  Math.min(WORLD_CHAT_COOLDOWN_MS / 1_000, Math.ceil(worldChatRemaining / 1_000)),
                )}s`
              : '发送'}
          </button>
        </form>
      </aside>

      {auctionOpen && nearbyAuctioneer !== null ? (
        <AuctionPanel
          npcName={nearbyAuctioneer.name}
          snapshot={state.auction}
          selfId={state.selfId}
          gold={gold}
          items={items}
          onClose={() => {
            setAuctionOpen(false);
          }}
          onBrowse={(filter) => {
            browseAuction(nearbyAuctioneer.id, filter);
          }}
          onSell={(itemId, price) => {
            sellAuctionItem(nearbyAuctioneer.id, itemId, price);
          }}
          onBuy={(listingId) => {
            buyAuctionListing(nearbyAuctioneer.id, listingId);
          }}
          onBid={(listingId, amount) => {
            bidAuctionListing(nearbyAuctioneer.id, listingId, amount);
          }}
          onCancel={(listingId) => {
            cancelAuctionListing(nearbyAuctioneer.id, listingId);
          }}
          onClaim={(listingId) => {
            claimAuctionListing(nearbyAuctioneer.id, listingId);
          }}
        />
      ) : null}

      {mailOpen && nearbyMailbox !== null ? (
        <MailPanel
          npcName={nearbyMailbox.name}
          snapshot={state.mail}
          gold={gold}
          items={items}
          onClose={() => {
            setMailOpen(false);
          }}
          onRead={(mailId) => {
            readMail(nearbyMailbox.id, mailId);
          }}
          onClaim={(mailId) => {
            claimMail(nearbyMailbox.id, mailId);
          }}
          onDelete={(mailId) => {
            deleteMail(nearbyMailbox.id, mailId);
          }}
          onSend={(fields) => sendPlayerMail(nearbyMailbox.id, fields)}
        />
      ) : null}

      {shopOpen && nearbyMerchant !== null && shopCatalog !== null ? (
        <aside className="hud shop-panel" data-testid="shop-panel" aria-label="商店">
          <div className="panel-heading">
            <h2>{nearbyMerchant.name}</h2>
            {merchantCurrency === 'honor' ? (
              <span data-testid="shop-honor">荣誉 {honor}</span>
            ) : (
              <span data-testid="shop-gold">金币 {gold}</span>
            )}
            <button
              type="button"
              className="panel-close"
              onClick={() => {
                setShopOpen(false);
              }}
            >
              关闭
            </button>
          </div>

          <div className="shop-tabs">
            <button
              type="button"
              data-testid="shop-tab-buy"
              aria-pressed={shopTab === 'buy'}
              onClick={() => {
                setShopTab('buy');
              }}
            >
              购买
            </button>
            {merchantCurrency === 'honor' ? null : (
              <button
                type="button"
                data-testid="shop-tab-sell"
                aria-pressed={shopTab === 'sell'}
                onClick={() => {
                  setShopTab('sell');
                }}
              >
                出售
              </button>
            )}
          </div>

          {shopTab === 'buy' ? (
            <ul className="shop-list" data-testid="shop-offers">
              {merchantOffers.map((offer) => {
                // Never offer a quantity the content or protocol will reject.
                const bulkQuantity = Math.min(5, offer.maxStack, SHOP_MAX_QUANTITY);
                const unitPrice = offer.honorPrice ?? offer.buyPrice;
                const currencyLabel = offer.honorPrice === undefined ? '金币' : '荣誉';
                const affordable = offer.honorPrice === undefined ? gold : honor;
                const levelLocked =
                  offer.honorPrice !== undefined && level < offer.levelRequirement;
                return (
                  <li
                    key={offer.templateId}
                    className="shop-offer"
                    data-testid="shop-offer"
                    data-template-id={offer.templateId}
                    data-price={offer.buyPrice}
                    data-honor-price={offer.honorPrice ?? 0}
                    data-quality={qualityOf(offer)}
                  >
                    <div className="shop-offer-main">
                      <ItemIcon
                        templateId={offer.templateId}
                        kind={offer.kind}
                        quality={qualityOf(offer)}
                      />
                      <div className="shop-offer-copy">
                        <strong>
                          {offer.name}
                          {qualityOf(offer) === 'rare' ? (
                            <em className="item-quality-tag">{QUALITY_LABELS.rare}</em>
                          ) : null}
                        </strong>
                        <span className="shop-offer-meta">{describeShopOffer(offer)}</span>
                        <span className="shop-offer-level">
                          Lv.{offer.levelRequirement}
                          {offer.levelRequirement > level ? ' · 等级不足' : ''}
                        </span>
                      </div>
                    </div>
                    <span className="shop-price">
                      {unitPrice} {currencyLabel}
                    </span>
                    <button
                      type="button"
                      data-testid="shop-buy"
                      disabled={levelLocked || affordable < unitPrice}
                      onClick={() => {
                        buyOffer(offer, 1);
                      }}
                    >
                      买 1
                    </button>
                    {offer.stackable && bulkQuantity > 1 ? (
                      <button
                        type="button"
                        data-testid="shop-buy-five"
                        disabled={affordable < unitPrice * bulkQuantity}
                        onClick={() => {
                          buyOffer(offer, bulkQuantity);
                        }}
                      >
                        {`买 ${String(bulkQuantity)}`}
                      </button>
                    ) : null}
                  </li>
                );
              })}
              {merchantOffers.length === 0 ? (
                <li className="empty">商人暂时没有可出售的商品</li>
              ) : null}
            </ul>
          ) : (
            <ul className="shop-list" data-testid="shop-sell-items">
              {items
                .filter((item) => sellPriceByTemplate.has(item.templateId))
                .map((item) => {
                  const unitPrice = sellPriceByTemplate.get(item.templateId) ?? 0;
                  const bulkQuantity = Math.min(item.quantity, SHOP_MAX_QUANTITY);
                  return (
                    <li
                      key={item.itemId}
                      className="shop-offer"
                      data-testid="shop-sell-item"
                      data-item-id={item.itemId}
                      data-price={unitPrice}
                      data-quality={qualityOf(item)}
                    >
                      <div className="shop-offer-main">
                        <ItemIcon
                          templateId={item.templateId}
                          kind={item.kind}
                          quality={qualityOf(item)}
                        />
                        <div className="shop-offer-copy">
                          <strong>
                            {item.name}
                            {qualityOf(item) === 'rare' ? (
                              <em className="item-quality-tag">{QUALITY_LABELS.rare}</em>
                            ) : null}
                          </strong>
                          <span className="shop-offer-meta">持有 {item.quantity}</span>
                        </div>
                      </div>
                      <span className="shop-price">{unitPrice} 金币/个</span>
                      <button
                        type="button"
                        data-testid="shop-sell"
                        onClick={() => {
                          shopSell(nearbyMerchant.id, item.itemId, 1);
                        }}
                      >
                        卖 1
                      </button>
                      {item.quantity > 1 ? (
                        <button
                          type="button"
                          data-testid="shop-sell-all"
                          onClick={() => {
                            shopSell(nearbyMerchant.id, item.itemId, bulkQuantity);
                          }}
                        >
                          {bulkQuantity === item.quantity ? '全部' : `卖 ${String(bulkQuantity)}`}
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              {items.every((item) => !sellPriceByTemplate.has(item.templateId)) ? (
                <li className="empty">背包里没有商人愿意收购的物品</li>
              ) : null}
            </ul>
          )}
          <p className="shop-hint">
            {merchantCurrency === 'honor'
              ? '交易由服务器结算：荣誉与背包同时更新，刷新或重登不会丢失。'
              : '交易由服务器结算：金币与背包同时更新，刷新或重登不会丢失。'}
          </p>
        </aside>
      ) : null}

      {dungeonOpen && dungeonGate !== null && dungeonRules !== null ? (
        <aside className="hud dungeon-panel" data-testid="dungeon-panel" aria-label="副本">
          <div className="panel-heading">
            <h2>{dungeonGate.name}</h2>
            <button
              type="button"
              className="panel-close"
              data-testid="dungeon-close"
              onClick={() => {
                setDungeonOpen(false);
              }}
            >
              关闭
            </button>
          </div>
          <p className="dungeon-requirements" data-testid="dungeon-requirements">
            等级 ≥ {dungeonRules.minLevel} · 队伍 {dungeonRules.partyMin}–{dungeonRules.partyMax} 人
            · 所有队员须站在试炼使者附近
          </p>
          {dungeonDaily !== null ? (
            <p
              className="dungeon-daily"
              data-testid="dungeon-daily"
              data-remaining={dungeonDaily.remaining}
              data-limit={dungeonDaily.dailyLimit}
            >
              今日剩余 {dungeonDaily.remaining} 次 · 每天 {dungeonDaily.dailyLimit} 次
            </p>
          ) : null}
          {dungeonEntry === null || !dungeonEntry.hasParty ? (
            <p className="dungeon-hint" data-testid="dungeon-no-party">
              需要先组队，并由队长开启副本。
            </p>
          ) : (
            <>
              <ul className="dungeon-members" data-testid="dungeon-members">
                {dungeonEntry.rows.map((row) => (
                  <li
                    key={row.member.playerId}
                    className="dungeon-member"
                    data-testid="dungeon-member"
                    data-name={row.member.displayName}
                    data-ready={row.ready}
                  >
                    <span className="dungeon-member-name">
                      {row.member.displayName}
                      {row.member.leader ? ' · 队长' : ''}
                    </span>
                    <span className="dungeon-member-level">Lv.{row.member.level}</span>
                    <span className="dungeon-member-state">
                      {row.ready ? '就位' : row.reasons.join('、')}
                    </span>
                  </li>
                ))}
              </ul>
              <p
                className="dungeon-party-size"
                data-testid="dungeon-party-size"
                data-ok={dungeonEntry.sizeOk}
              >
                队伍 {dungeonEntry.rows.length}/{dungeonRules.partyMax} 人
              </p>
              <button
                type="button"
                className="dungeon-enter"
                data-testid="dungeon-enter"
                disabled={!dungeonEntry.canEnter || dungeonOutOfRuns || dungeonNpcId === null}
                onClick={() => {
                  if (dungeonNpcId !== null) {
                    enterDungeon(dungeonNpcId);
                  }
                }}
              >
                进入副本
              </button>
              {!dungeonEntry.isLeader ? (
                <p className="dungeon-hint" data-testid="dungeon-not-leader">
                  只有队长可以开启副本。
                </p>
              ) : null}
              {dungeonOutOfRuns ? (
                <p className="dungeon-hint" data-testid="dungeon-daily-limit">
                  今日副本次数已用完，明天再来吧。
                </p>
              ) : null}
              {dungeonEntry.isLeader && !dungeonEntry.canEnter ? (
                <p className="dungeon-hint" data-testid="dungeon-not-ready">
                  所有队员必须在线、存活、达到等级并站在大门附近。
                </p>
              ) : null}
            </>
          )}
        </aside>
      ) : null}

      {questOpen ? (
        <aside className="hud quest-panel" data-testid="quest-panel" aria-label="任务">
          <div className="panel-heading">
            <h2>{questNpcId === null ? '任务 · 全部地图' : questNpcName(questNpcId)}</h2>
            <button
              type="button"
              className="panel-close"
              data-testid="quest-close"
              onClick={() => {
                setQuestOpen(false);
              }}
            >
              关闭
            </button>
          </div>
          <ul className="quest-list" data-testid="quest-list">
            {questSections.map((section) => (
              <Fragment key={section.key}>
                <li
                  className="quest-section-heading"
                  data-testid="quest-section"
                  data-section={section.key}
                >
                  <span data-testid="quest-section-title">{section.title}</span>
                  <span className="quest-section-count" data-testid="quest-section-count">
                    {section.quests.length}
                  </span>
                </li>
                {section.quests.map((quest) => {
                  const nearby = canUseQuestGiver(quest);
                  const canAccept = quest.status === 'available';
                  const canClaim = quest.status === 'completed' && nearby;
                  const navActive = questNavigation?.questId === quest.questId;
                  const canHunt = quest.status === 'active';
                  const canReturn = quest.status === 'completed' && !nearby;
                  const location = locateNpc(quest.giverNpcId);
                  return (
                    <li
                      key={quest.questId}
                      className={`quest-row quest-${quest.status}`}
                      data-testid="quest-row"
                      data-quest-id={quest.questId}
                      data-status={quest.status}
                      data-progress={quest.progress}
                      data-near={nearby ? 'true' : 'false'}
                      data-repeat={quest.repeat ?? 'once'}
                    >
                      <div className="quest-row-heading">
                        <strong>
                          {quest.repeat === 'daily' ? (
                            <span className="quest-repeat-tag" data-testid="quest-repeat">
                              日常
                            </span>
                          ) : null}
                          {quest.title}
                        </strong>
                        <span>Lv.{quest.levelRequirement}</span>
                      </div>
                      <p className="quest-description">{quest.description}</p>
                      <p
                        className="quest-location"
                        data-testid="quest-location"
                        data-giver-map={location?.mapId ?? ''}
                      >
                        {location === null
                          ? quest.giverNpcName
                          : `${location.mapName} · ${location.npcName}`}
                      </p>
                      <p className="quest-objective" data-testid="quest-objective">
                        {`${questObjectiveLabel(quest.objective)} ${questObjectiveProgressLabel(
                          quest.objective,
                          quest.progress,
                        )}`}
                      </p>
                      {dailyResetLabel(quest) === null ? null : (
                        <p className="quest-repeat-note" data-testid="quest-reset">
                          {dailyResetLabel(quest)}
                        </p>
                      )}
                      <p className="quest-rewards">
                        经验 {quest.rewards.exp} · 金币 {quest.rewards.gold}
                        {quest.rewards.items.map((item) => (
                          <span key={item.templateId}>
                            {' '}
                            · {item.name}×{item.quantity}
                          </span>
                        ))}
                      </p>
                      {quest.status === 'locked' ? (
                        <p className="quest-locked" data-testid="quest-locked">
                          需求等级 {quest.levelRequirement}
                          {quest.prerequisiteTitle === undefined
                            ? ''
                            : `，并完成「${quest.prerequisiteTitle}」`}
                        </p>
                      ) : null}
                      <div className="quest-actions">
                        {canAccept && nearby ? (
                          <>
                            <button
                              type="button"
                              data-testid="quest-accept"
                              data-quest-id={quest.questId}
                              onClick={() => {
                                acceptQuest(quest.questId);
                              }}
                            >
                              接取
                            </button>
                            <button
                              type="button"
                              data-testid="quest-accept-hunt"
                              data-quest-id={quest.questId}
                              onClick={() => {
                                acceptQuestAndHunt(quest.questId);
                              }}
                            >
                              接取并前往
                            </button>
                          </>
                        ) : null}
                        {canAccept && !nearby ? (
                          navActive ? (
                            <button
                              type="button"
                              data-testid="quest-accept-stop"
                              data-quest-id={quest.questId}
                              onClick={() => {
                                stopQuestNavigation();
                              }}
                            >
                              停止自动
                            </button>
                          ) : (
                            <button
                              type="button"
                              data-testid="quest-accept-go"
                              data-quest-id={quest.questId}
                              onClick={() => {
                                navigateQuest(quest.questId, 'accept');
                              }}
                            >
                              前往接取
                            </button>
                          )
                        ) : null}
                        {canHunt ? (
                          navActive ? (
                            <button
                              type="button"
                              data-testid="quest-hunt-stop"
                              data-quest-id={quest.questId}
                              onClick={() => {
                                stopQuestNavigation();
                              }}
                            >
                              停止自动
                            </button>
                          ) : (
                            <button
                              type="button"
                              data-testid="quest-hunt"
                              data-quest-id={quest.questId}
                              onClick={() => {
                                navigateQuest(quest.questId, 'hunt');
                              }}
                            >
                              {quest.objective.kind === 'reach' ? '前往探索' : '前往击杀'}
                            </button>
                          )
                        ) : null}
                        {canReturn ? (
                          navActive ? (
                            <button
                              type="button"
                              data-testid="quest-return-stop"
                              data-quest-id={quest.questId}
                              onClick={() => {
                                stopQuestNavigation();
                              }}
                            >
                              停止自动
                            </button>
                          ) : (
                            <button
                              type="button"
                              data-testid="quest-return"
                              data-quest-id={quest.questId}
                              onClick={() => {
                                navigateQuest(quest.questId, 'return');
                              }}
                            >
                              回去交付
                            </button>
                          )
                        ) : null}
                        {canClaim ? (
                          <button
                            type="button"
                            data-testid="quest-claim"
                            data-quest-id={quest.questId}
                            onClick={() => {
                              claimQuest(quest.questId);
                            }}
                          >
                            交付
                          </button>
                        ) : null}
                        {quest.status === 'active' ? (
                          <span className="quest-progress-state">
                            {navActive ? '自动进行中' : '进行中'}
                          </span>
                        ) : null}
                        {quest.status === 'claimed' ? (
                          <span className="quest-progress-state done">
                            {quest.repeat === 'daily' ? '今日已完成' : '已完成'}
                          </span>
                        ) : null}
                        {canAccept && !nearby ? (
                          <span className="quest-distance-hint">
                            可自动前往{location === null ? quest.giverNpcName : location.mapName}
                            接取
                          </span>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </Fragment>
            ))}
            {panelQuests.length === 0 ? <li className="empty">这里暂时没有任务</li> : null}
          </ul>
          <p className="shop-hint">
            任意地图都可以打开这里：点「前往接取」会自动走到发布者身边并接取；
            接取后点「前往击杀」或「前往探索」自动寻路（击杀目标会自动战斗）；
            完成后点「回去交付」返回并自动交付。
          </p>
        </aside>
      ) : null}

      {trade !== null ? (
        <aside
          className="hud shop-panel trade-panel"
          data-testid="trade-panel"
          data-status={trade.status}
          data-trade-id={trade.tradeId}
          aria-label="交易"
        >
          <div className="panel-heading">
            <h2>交易 · {trade.otherDisplayName}</h2>
            <span data-testid="trade-status">{tradeStatusLabel}</span>
            {trade.status === 'completed' || trade.status === 'cancelled' ? (
              <button
                type="button"
                className="panel-close"
                data-testid="trade-close"
                onClick={clearTrade}
              >
                关闭
              </button>
            ) : (
              <button
                type="button"
                className="panel-close"
                data-testid="trade-cancel"
                onClick={cancelTrade}
              >
                取消
              </button>
            )}
          </div>

          {trade.status === 'completed' ? (
            <p className="trade-result" data-testid="trade-result">
              交易完成，物品与金币已经交换。
            </p>
          ) : trade.status === 'cancelled' ? (
            <p className="trade-result warning" data-testid="trade-result">
              交易已取消。
            </p>
          ) : trade.status === 'settling' ? (
            <p className="trade-result" data-testid="trade-result">
              双方已锁定，正在结算…
            </p>
          ) : (
            <p className="trade-result subtle" data-testid="trade-result">
              双方都锁定后自动结算；修改报价会解除双方锁定。
            </p>
          )}

          <div className="trade-columns">
            <section className="trade-side" data-testid="trade-self-side">
              <h3>
                我的报价
                {trade.selfLocked ? <em data-testid="trade-self-locked">已锁定</em> : null}
              </h3>
              <ul className="trade-items" data-testid="trade-self-items">
                {trade.selfItems.map((item) => (
                  <li
                    key={item.itemId}
                    data-testid="trade-self-item"
                    data-item-id={item.itemId}
                    data-template-id={item.templateId}
                    data-quantity={item.quantity}
                  >
                    <ItemIcon
                      templateId={item.templateId}
                      kind={item.kind}
                      {...(item.quality === undefined ? {} : { quality: item.quality })}
                    />
                    <span>{item.name}</span>
                    <em>×{item.quantity}</em>
                    {tradeIsOpen && !trade.selfLocked ? (
                      <button
                        type="button"
                        data-testid="trade-remove-item"
                        onClick={() => {
                          toggleTradeItem(item.itemId);
                        }}
                      >
                        移除
                      </button>
                    ) : null}
                  </li>
                ))}
                {trade.selfItems.length === 0 ? <li className="empty">尚未放入物品</li> : null}
              </ul>
              <p className="trade-gold" data-testid="trade-self-gold">
                金币 {trade.selfGold}
              </p>
            </section>

            <section className="trade-side" data-testid="trade-other-side">
              <h3>
                对方报价
                {trade.otherLocked ? <em data-testid="trade-other-locked">已锁定</em> : null}
              </h3>
              <ul className="trade-items" data-testid="trade-other-items">
                {trade.otherItems.map((item) => (
                  <li
                    key={item.itemId}
                    data-testid="trade-other-item"
                    data-template-id={item.templateId}
                    data-quantity={item.quantity}
                  >
                    <ItemIcon
                      templateId={item.templateId}
                      kind={item.kind}
                      {...(item.quality === undefined ? {} : { quality: item.quality })}
                    />
                    <span>{item.name}</span>
                    <em>×{item.quantity}</em>
                  </li>
                ))}
                {trade.otherItems.length === 0 ? <li className="empty">尚未放入物品</li> : null}
              </ul>
              <p className="trade-gold" data-testid="trade-other-gold">
                金币 {trade.otherGold}
              </p>
            </section>
          </div>

          {tradeIsOpen ? (
            <>
              {!trade.selfLocked ? (
                <div className="trade-gold-editor">
                  <label>
                    我的金币
                    <input
                      data-testid="trade-gold-input"
                      type="number"
                      min={0}
                      max={gold}
                      value={tradeGoldDraft}
                      onChange={(event) => {
                        setTradeGoldDraft(event.target.value);
                      }}
                      onBlur={submitTradeGold}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          submitTradeGold();
                        }
                      }}
                    />
                  </label>
                  <span>持有 {gold}</span>
                  <button type="button" data-testid="trade-gold-set" onClick={submitTradeGold}>
                    确定
                  </button>
                </div>
              ) : null}

              <h3 className="trade-bag-title">
                背包 · 点击整堆加入{trade.selfLocked ? '（已锁定）' : ''}
              </h3>
              <ul className="trade-bag" data-testid="trade-bag">
                {tradeableItems.map((item) => {
                  const offered = tradeOfferedIds.has(item.itemId);
                  const full = !offered && trade.selfItems.length >= TRADE_MAX_ITEM_STACKS;
                  return (
                    <li
                      key={item.itemId}
                      data-testid="trade-bag-item"
                      data-item-id={item.itemId}
                      data-template-id={item.templateId}
                      data-offered={offered ? 'true' : 'false'}
                    >
                      <ItemIcon
                        templateId={item.templateId}
                        kind={item.kind}
                        quality={qualityOf(item)}
                      />
                      <span>
                        {item.name} ×{item.quantity}
                      </span>
                      <button
                        type="button"
                        data-testid="trade-bag-toggle"
                        disabled={trade.selfLocked || full}
                        onClick={() => {
                          toggleTradeItem(item.itemId);
                        }}
                      >
                        {offered ? '移出' : '加入'}
                      </button>
                    </li>
                  );
                })}
                {tradeableItems.length === 0 ? (
                  <li className="empty">背包里没有可交易的物品</li>
                ) : null}
              </ul>

              {trade.selfLocked ? (
                <p className="trade-hint" data-testid="trade-locked-hint">
                  已锁定，等待对方锁定后自动结算。
                </p>
              ) : (
                <button
                  type="button"
                  className="trade-lock"
                  data-testid="trade-lock"
                  onClick={lockTrade}
                >
                  锁定报价
                </button>
              )}
            </>
          ) : null}
        </aside>
      ) : null}

      {guildOpen ? (
        <aside className="hud friend-panel guild-panel" data-testid="guild-panel" aria-label="行会">
          <div className="panel-heading">
            <h2>行会</h2>
            <span data-testid="guild-name">{state.guild?.name ?? '未加入'}</span>
            <button
              type="button"
              className="panel-close"
              data-testid="guild-close"
              onClick={() => {
                setGuildOpen(false);
              }}
            >
              关闭
            </button>
          </div>
          {state.guild === null ? (
            <>
              <section className="guild-create">
                <h3>创建行会</h3>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const name = guildDraft.trim();
                    if (name.length < 2) {
                      return;
                    }
                    if (createGuild(name)) {
                      setGuildDraft('');
                    }
                  }}
                >
                  <input
                    type="text"
                    data-testid="guild-name-input"
                    aria-label="行会名称"
                    placeholder="2–12 个字"
                    maxLength={12}
                    value={guildDraft}
                    onChange={(event) => {
                      setGuildDraft(event.target.value);
                    }}
                  />
                  <button
                    type="submit"
                    data-testid="guild-create"
                    disabled={guildDraft.trim().length < 2}
                  >
                    创建
                  </button>
                </form>
                <p className="shop-hint">角色达到 5 级可以创建行会。会长可以邀请在线玩家。</p>
              </section>
              {state.guildInvite !== null ? (
                <section className="friend-section" data-testid="guild-panel-invite">
                  <h3>行会邀请</h3>
                  <p>
                    {state.guildInvite.fromDisplayName} 邀请你加入「{state.guildInvite.guildName}」
                  </p>
                  <span className="friend-actions">
                    <button
                      type="button"
                      data-testid="guild-panel-invite-accept"
                      onClick={() => {
                        acceptGuildInvite();
                      }}
                    >
                      接受
                    </button>
                    <button
                      type="button"
                      data-testid="guild-panel-invite-decline"
                      onClick={() => {
                        declineGuildInvite();
                      }}
                    >
                      拒绝
                    </button>
                  </span>
                </section>
              ) : null}
              <section className="friend-section guild-directory" data-testid="guild-directory">
                <h3>行会列表</h3>
                {state.guildDirectory === null ? (
                  <p className="empty">正在同步行会…</p>
                ) : state.guildDirectory.length === 0 ? (
                  <p className="empty">本区还没有行会，创建第一个吧</p>
                ) : (
                  <ul>
                    {state.guildDirectory.map((summary) => {
                      const full = summary.memberCount >= summary.memberLimit;
                      return (
                        <li
                          key={summary.guildId}
                          className="guild-directory-row"
                          data-testid="guild-directory-row"
                          data-guild-id={summary.guildId}
                          data-name={summary.name}
                          data-applied={summary.applied ? 'true' : 'false'}
                          data-full={full ? 'true' : 'false'}
                        >
                          <span className="friend-name">
                            {summary.name}
                            <em>
                              {summary.memberCount}/{summary.memberLimit} 人
                            </em>
                          </span>
                          <span className="friend-meta">会长 {summary.leaderName}</span>
                          <button
                            type="button"
                            data-testid="guild-apply"
                            data-guild-id={summary.guildId}
                            disabled={summary.applied || full}
                            onClick={() => {
                              applyToGuild(summary.guildId);
                            }}
                          >
                            {summary.applied ? '申请中' : full ? '已满' : '申请'}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </>
          ) : (
            <>
              <div
                className="guild-summary"
                data-testid="guild-summary"
                data-guild-id={state.guild.guildId}
                data-leader-id={state.guild.leaderId}
              >
                <span data-testid="guild-size">
                  {state.guild.members.length}/{state.guild.memberLimit} 人
                </span>
                <span data-testid="guild-leader">
                  会长 {state.guild.members.find((member) => member.leader)?.displayName ?? '未知'}
                </span>
                <span className="friend-actions">
                  <button
                    type="button"
                    data-testid="guild-leave"
                    onClick={() => {
                      leaveGuild();
                    }}
                  >
                    离会
                  </button>
                  {isGuildLeader ? (
                    <button
                      type="button"
                      className="party-kick"
                      data-testid="guild-disband"
                      onClick={() => {
                        disbandGuild();
                      }}
                    >
                      解散
                    </button>
                  ) : null}
                </span>
              </div>
              {state.guildApplications.length > 0 ? (
                <section
                  className="friend-section guild-applications"
                  data-testid="guild-applications"
                >
                  <h3>入会申请</h3>
                  <ul>
                    {state.guildApplications.map((application) => (
                      <li
                        key={application.applicationId}
                        data-testid="guild-application"
                        data-application-id={application.applicationId}
                        data-player-id={application.playerId}
                        data-name={application.displayName}
                      >
                        <span className="friend-name">
                          {application.displayName}
                          <em>Lv.{application.level}</em>
                        </span>
                        <span className="friend-actions">
                          <button
                            type="button"
                            data-testid="guild-application-accept"
                            data-application-id={application.applicationId}
                            onClick={() => {
                              acceptGuildApplication(application.applicationId);
                            }}
                          >
                            接受
                          </button>
                          <button
                            type="button"
                            data-testid="guild-application-decline"
                            data-application-id={application.applicationId}
                            onClick={() => {
                              declineGuildApplication(application.applicationId);
                            }}
                          >
                            拒绝
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <ul className="friend-list guild-member-list" data-testid="guild-members">
                {state.guild.members.map((member) => (
                  <li
                    key={member.playerId}
                    data-testid="guild-member"
                    data-player-id={member.playerId}
                    data-name={member.displayName}
                    data-online={member.online ? 'true' : 'false'}
                    data-leader={member.leader ? 'true' : 'false'}
                  >
                    <span
                      className={`friend-dot${member.online ? ' online' : ''}`}
                      aria-hidden="true"
                    />
                    <span className="friend-name">
                      {member.displayName}
                      {member.leader ? <em>会长</em> : null}
                      {member.playerId === state.selfId ? <em>你</em> : null}
                    </span>
                    <span className="friend-meta">Lv.{member.level}</span>
                    <span className={`party-member-state ${member.alive ? '' : 'offline'}`}>
                      {!member.online ? '离线' : member.alive ? '在线' : '倒下'}
                    </span>
                    {isGuildLeader && member.playerId !== state.selfId ? (
                      <button
                        type="button"
                        className="party-kick"
                        data-testid="guild-kick"
                        data-player-id={member.playerId}
                        onClick={() => {
                          kickGuildMember(member.playerId);
                        }}
                      >
                        踢出
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
              <p className="shop-hint">
                只有会长可以邀请和踢人；会长离会时，行会交给最早加入的成员。行会频道只有成员能看到。
              </p>
            </>
          )}
        </aside>
      ) : null}

      {rankingOpen ? (
        <aside
          className="hud friend-panel ranking-panel"
          data-testid="ranking-panel"
          aria-label="排行榜"
        >
          <div className="panel-heading">
            <h2>排行榜</h2>
            <span>本区服</span>
            <button
              type="button"
              className="panel-close"
              data-testid="ranking-close"
              onClick={() => {
                setRankingOpen(false);
              }}
            >
              关闭
            </button>
          </div>
          <div className="ranking-tabs" role="tablist" aria-label="排行榜分类">
            {(
              [
                { board: 'level', label: '等级' },
                { board: 'wealth', label: '财富' },
                { board: 'pvp', label: '击杀' },
                { board: 'boss', label: '首领' },
                { board: 'guild', label: '行会' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.board}
                type="button"
                role="tab"
                aria-selected={rankingBoard === tab.board}
                className={`ranking-tab${rankingBoard === tab.board ? ' active' : ''}`}
                data-testid={`ranking-tab-${tab.board}`}
                onClick={() => {
                  setRankingBoard(tab.board);
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {rankingSnapshot === null ? (
            <p className="target-empty">正在读取排行榜…</p>
          ) : rankingSnapshot.board === 'guild' ? (
            <ol className="ranking-list" data-testid="ranking-list">
              {rankingSnapshot.entries.length === 0 ? (
                <li className="empty">本区服还没有行会</li>
              ) : null}
              {rankingSnapshot.entries.map((entry) => (
                <li
                  key={entry.guildId}
                  className="ranking-row"
                  data-testid="ranking-row"
                  data-name={entry.name}
                  data-rank={entry.rank}
                >
                  <span
                    className={`ranking-rank${entry.rank <= 3 ? ' top' : ''}`}
                    data-rank={entry.rank}
                  >
                    {entry.rank}
                  </span>
                  <span className="ranking-main">
                    <strong>{entry.name}</strong>
                    <em>
                      会长 {entry.leaderName} · {entry.memberCount} 人
                    </em>
                  </span>
                  <span className="ranking-value">总等级 {entry.totalLevel}</span>
                </li>
              ))}
            </ol>
          ) : (
            <ol className="ranking-list" data-testid="ranking-list">
              {rankingSnapshot.entries.length === 0 ? (
                <li className="empty">还没有人上榜</li>
              ) : null}
              {rankingSnapshot.entries.map((entry) => (
                <li
                  key={entry.playerId}
                  className="ranking-row"
                  data-testid="ranking-row"
                  data-name={entry.displayName}
                  data-rank={entry.rank}
                >
                  <span
                    className={`ranking-rank${entry.rank <= 3 ? ' top' : ''}`}
                    data-rank={entry.rank}
                  >
                    {entry.rank}
                  </span>
                  <span className="ranking-main">
                    <strong>
                      {entry.displayName}
                      {entry.online ? (
                        <i className="ranking-online" aria-label="在线" title="在线" />
                      ) : null}
                    </strong>
                    <em>
                      Lv.{entry.level} · {CHARACTER_CLASS_CATALOG[entry.classId].name}
                      {entry.guildName === null ? '' : ` · ${entry.guildName}`}
                    </em>
                  </span>
                  <span className="ranking-value">
                    {rankingSnapshot.board === 'level'
                      ? `${entry.value} 经验`
                      : rankingSnapshot.board === 'wealth'
                        ? `${entry.value} 金`
                        : rankingSnapshot.board === 'pvp'
                          ? `${entry.value} 击杀 · ${entry.deaths ?? 0} 阵亡`
                          : `${entry.value} 次首领击杀`}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <p className="ranking-self" data-testid="ranking-self">
            {rankingSelfLabel}
          </p>
          <p className="shop-hint">
            等级榜按等级与经验排序；财富榜按金币排序；击杀榜只计入与对手等级接近的有效击杀；首领榜按首领击杀次数排序；行会榜按成员等级总和排序。榜单来自已保存的角色数据。
          </p>
        </aside>
      ) : null}

      {friendsOpen ? (
        <aside className="hud friend-panel" data-testid="friend-panel" aria-label="好友">
          <div className="panel-heading">
            <h2>好友</h2>
            <span data-testid="friend-count">
              {onlineFriendCount}/{friendTotal} 在线
            </span>
            <button
              type="button"
              className="panel-close"
              data-testid="friend-close"
              onClick={() => {
                setFriendsOpen(false);
              }}
            >
              关闭
            </button>
          </div>
          {state.friends === null ? (
            <p className="target-empty">正在同步好友…</p>
          ) : (
            <>
              {state.friends.incoming.length > 0 ? (
                <section className="friend-section" data-testid="friend-requests">
                  <h3>好友申请</h3>
                  <ul>
                    {state.friends.incoming.map((request) => (
                      <li
                        key={request.requestId}
                        data-testid="friend-request"
                        data-request-id={request.requestId}
                        data-name={request.displayName}
                      >
                        <span className="friend-name">
                          {request.displayName}
                          <em>Lv.{request.level}</em>
                        </span>
                        <span className="friend-actions">
                          <button
                            type="button"
                            data-testid="friend-accept"
                            onClick={() => {
                              acceptFriendRequest(request.requestId);
                            }}
                          >
                            接受
                          </button>
                          <button
                            type="button"
                            data-testid="friend-decline"
                            onClick={() => {
                              declineFriendRequest(request.requestId);
                            }}
                          >
                            拒绝
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {state.friends.outgoing.length > 0 ? (
                <section className="friend-section" data-testid="friend-outgoing">
                  <h3>已发送</h3>
                  <ul>
                    {state.friends.outgoing.map((request) => (
                      <li
                        key={request.requestId}
                        data-testid="friend-outgoing-item"
                        data-name={request.displayName}
                      >
                        <span className="friend-name">{request.displayName}</span>
                        <span className="friend-meta">等待接受</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <ul className="friend-list" data-testid="friend-list">
                {state.friends.friends.length === 0 ? (
                  <li className="empty">还没有好友，在附近玩家或队伍里添加</li>
                ) : null}
                {state.friends.friends.map((friend) => (
                  <li
                    key={friend.playerId}
                    data-testid="friend"
                    data-player-id={friend.playerId}
                    data-name={friend.displayName}
                    data-online={friend.online ? 'true' : 'false'}
                  >
                    <span
                      className={`friend-dot${friend.online ? ' online' : ''}`}
                      aria-hidden="true"
                    />
                    <span className="friend-name">
                      {friend.displayName}
                      {friend.online ? null : <em>离线</em>}
                    </span>
                    <span className="friend-meta">Lv.{friend.level}</span>
                    <span className="friend-actions">
                      {friend.online ? (
                        <button
                          type="button"
                          data-testid="friend-whisper"
                          data-player-id={friend.playerId}
                          className={whisperTarget?.playerId === friend.playerId ? 'active' : ''}
                          onClick={() => {
                            startWhisperTo(friend.playerId, friend.displayName);
                          }}
                        >
                          私聊
                        </button>
                      ) : null}
                      {friend.online ? (
                        <button
                          type="button"
                          data-testid="friend-invite"
                          data-player-id={friend.playerId}
                          disabled={
                            state.party !== null &&
                            (state.party.members.some(
                              (member) => member.playerId === friend.playerId,
                            ) ||
                              state.party.members.length >= state.party.maxMembers)
                          }
                          onClick={() => {
                            inviteToParty(friend.playerId);
                          }}
                        >
                          邀请
                        </button>
                      ) : null}
                      <button
                        type="button"
                        data-testid="friend-remove"
                        data-player-id={friend.playerId}
                        onClick={() => {
                          removeFriend(friend.playerId);
                        }}
                      >
                        删除
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
              {state.friends.recent.length > 0 ? (
                <section className="friend-section" data-testid="recent-teammates">
                  <h3>最近同玩</h3>
                  <ul>
                    {state.friends.recent.map((teammate) => {
                      const alreadyMember =
                        state.party?.members.some(
                          (member) => member.playerId === teammate.playerId,
                        ) ?? false;
                      const partyFull =
                        state.party !== null &&
                        state.party.members.length >= state.party.maxMembers;
                      return (
                        <li
                          key={teammate.playerId}
                          className="recent-teammate"
                          data-testid="recent-teammate"
                          data-player-id={teammate.playerId}
                          data-name={teammate.displayName}
                          data-online={teammate.online ? 'true' : 'false'}
                        >
                          <span
                            className={`friend-dot${teammate.online ? ' online' : ''}`}
                            aria-hidden="true"
                          />
                          <span className="friend-name">
                            {teammate.displayName}
                            {teammate.online ? null : <em>离线</em>}
                          </span>
                          <span className="friend-meta">Lv.{teammate.level}</span>
                          <span className="friend-actions">
                            <button
                              type="button"
                              data-testid="recent-invite"
                              data-player-id={teammate.playerId}
                              disabled={!teammate.online || alreadyMember || partyFull}
                              onClick={() => {
                                inviteToParty(teammate.playerId);
                              }}
                            >
                              邀请
                            </button>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}
              <p className="shop-hint">
                好友可以跨地图邀请组队；组过队的玩家会出现在「最近同玩」，可直接邀请。
              </p>
            </>
          )}
        </aside>
      ) : null}

      {bagOpen && inventory !== null ? (
        <aside className="hud bag-panel" data-testid="inventory-panel" aria-label="背包与装备">
          <div className="panel-heading">
            <h2>背包与装备</h2>
            <span>
              {items.length}/{inventory.capacity}
            </span>
            <button
              type="button"
              className="panel-sort"
              data-testid="bag-sort"
              aria-pressed={bagSorted}
              onClick={() => {
                setBagSorted((sorted) => !sorted);
              }}
            >
              {bagSorted ? '恢复顺序' : '整理'}
            </button>
            <button
              type="button"
              className="panel-close"
              onClick={() => {
                setBagOpen(false);
              }}
            >
              关闭
            </button>
          </div>

          <div className="equipment-grid">
            <div
              className="equipment-slot"
              data-testid="equipment-weapon"
              data-item-id={equipment?.weapon?.itemId ?? ''}
              data-template-id={equipment?.weapon?.templateId ?? ''}
              data-quality={
                equipment?.weapon === null || equipment?.weapon === undefined
                  ? 'none'
                  : qualityOf(equipment.weapon)
              }
            >
              <span className="slot-label">武器</span>
              {equipment?.weapon !== null && equipment?.weapon !== undefined ? (
                <div className="slot-body">
                  <span className="slot-title">
                    <ItemIcon
                      templateId={equipment.weapon.templateId}
                      kind={equipment.weapon.kind}
                      quality={qualityOf(equipment.weapon)}
                    />
                    <strong>
                      {equipment.weapon.name}
                      {equipment.weapon.enhancementLevel !== undefined ? (
                        <em
                          className="item-enhance-tag"
                          data-testid="equipped-enhancement-level"
                        >{`+${String(equipment.weapon.enhancementLevel)}`}</em>
                      ) : null}
                    </strong>
                    {qualityOf(equipment.weapon) === 'rare' ? (
                      <em className="item-quality-tag">{QUALITY_LABELS.rare}</em>
                    ) : null}
                  </span>
                  <span>{itemStatLine(equipment.weapon)}</span>
                  {(() => {
                    const weapon = equipment.weapon;
                    if (weapon === null) {
                      return null;
                    }
                    const upgrade = enhancementFor(weapon);
                    return upgrade === null ? null : (
                      <button
                        type="button"
                        data-testid="enhance-equipped-weapon"
                        data-item-id={weapon.itemId}
                        data-level={weapon.enhancementLevel ?? 0}
                        data-next-level={upgrade.nextLevel}
                        data-affordable={upgrade.affordable}
                        title={upgrade.costLabel}
                        disabled={!upgrade.affordable}
                        onClick={() => {
                          enhance(weapon.itemId);
                        }}
                      >
                        {upgrade.maxed ? '已满级' : `强化 +${String(upgrade.nextLevel)}`}
                      </button>
                    );
                  })()}
                  <button
                    type="button"
                    data-testid="unequip-weapon"
                    onClick={() => {
                      unequip('weapon');
                    }}
                  >
                    卸下
                  </button>
                </div>
              ) : (
                <em>空</em>
              )}
            </div>
            <div
              className="equipment-slot"
              data-testid="equipment-armor"
              data-item-id={equipment?.armor?.itemId ?? ''}
              data-template-id={equipment?.armor?.templateId ?? ''}
              data-quality={
                equipment?.armor === null || equipment?.armor === undefined
                  ? 'none'
                  : qualityOf(equipment.armor)
              }
            >
              <span className="slot-label">护甲</span>
              {equipment?.armor !== null && equipment?.armor !== undefined ? (
                <div className="slot-body">
                  <span className="slot-title">
                    <ItemIcon
                      templateId={equipment.armor.templateId}
                      kind={equipment.armor.kind}
                      quality={qualityOf(equipment.armor)}
                    />
                    <strong>
                      {equipment.armor.name}
                      {equipment.armor.enhancementLevel !== undefined ? (
                        <em
                          className="item-enhance-tag"
                          data-testid="equipped-enhancement-level"
                        >{`+${String(equipment.armor.enhancementLevel)}`}</em>
                      ) : null}
                    </strong>
                    {qualityOf(equipment.armor) === 'rare' ? (
                      <em className="item-quality-tag">{QUALITY_LABELS.rare}</em>
                    ) : null}
                  </span>
                  <span>{itemStatLine(equipment.armor)}</span>
                  {(() => {
                    const armor = equipment.armor;
                    if (armor === null) {
                      return null;
                    }
                    const upgrade = enhancementFor(armor);
                    return upgrade === null ? null : (
                      <button
                        type="button"
                        data-testid="enhance-equipped-armor"
                        data-item-id={armor.itemId}
                        data-level={armor.enhancementLevel ?? 0}
                        data-next-level={upgrade.nextLevel}
                        data-affordable={upgrade.affordable}
                        title={upgrade.costLabel}
                        disabled={!upgrade.affordable}
                        onClick={() => {
                          enhance(armor.itemId);
                        }}
                      >
                        {upgrade.maxed ? '已满级' : `强化 +${String(upgrade.nextLevel)}`}
                      </button>
                    );
                  })()}
                  <button
                    type="button"
                    data-testid="unequip-armor"
                    onClick={() => {
                      unequip('armor');
                    }}
                  >
                    卸下
                  </button>
                </div>
              ) : (
                <em>空</em>
              )}
            </div>
          </div>

          <p className="bag-stats" data-testid="bag-stats">
            攻击 {inventory.attack} · 防御 {inventory.defense} · 金币 {inventory.gold}
          </p>

          <ul className="bag-grid" data-testid="inventory-items">
            {displayedItems.map((item) => (
              <li
                key={item.itemId}
                className={`bag-item bag-item-${qualityOf(item)}`}
                data-testid="inventory-item"
                data-item-id={item.itemId}
                data-template-id={item.templateId}
                data-quantity={item.quantity}
                data-kind={item.kind}
                data-quality={qualityOf(item)}
              >
                <span className="bag-item-head">
                  <ItemIcon
                    templateId={item.templateId}
                    kind={item.kind}
                    quality={qualityOf(item)}
                  />
                  <span className="bag-item-name">
                    {item.name}
                    {item.enhancementLevel !== undefined ? (
                      <em className="item-enhance-tag">{`+${String(item.enhancementLevel)}`}</em>
                    ) : null}
                    {qualityOf(item) === 'rare' ? (
                      <em className="bag-item-quality">{QUALITY_LABELS.rare}</em>
                    ) : null}
                  </span>
                  <span className="bag-item-qty">×{item.quantity}</span>
                </span>
                <span className="bag-item-meta">{itemStatLine(item)}</span>
                {comparisonFor(item) !== '' ? (
                  <span
                    className="bag-item-compare"
                    data-testid="equipment-comparison"
                    data-comparison={comparisonFor(item)}
                  >
                    {comparisonFor(item)}
                  </span>
                ) : null}
                {item.kind === 'weapon' || item.kind === 'armor' ? (
                  <button
                    type="button"
                    data-testid="equip-item"
                    onClick={() => {
                      equip(item.itemId);
                    }}
                  >
                    装备
                  </button>
                ) : null}
                {item.kind === 'consumable' ? (
                  <button
                    type="button"
                    data-testid="use-item"
                    onClick={() => {
                      consumeItem(item.itemId);
                    }}
                  >
                    使用
                  </button>
                ) : null}
                {(() => {
                  const upgrade = enhancementFor(item);
                  return upgrade === null ? null : (
                    <button
                      type="button"
                      data-testid="enhance-item"
                      data-item-id={item.itemId}
                      data-level={item.enhancementLevel ?? 0}
                      data-next-level={upgrade.nextLevel}
                      data-affordable={upgrade.affordable}
                      title={upgrade.costLabel}
                      disabled={!upgrade.affordable}
                      onClick={() => {
                        enhance(item.itemId);
                      }}
                    >
                      {upgrade.maxed ? '已满级' : `强化 +${String(upgrade.nextLevel)}`}
                    </button>
                  );
                })()}
              </li>
            ))}
            {items.length === 0 ? <li className="empty">背包是空的</li> : null}
          </ul>
          <p className="bag-hint" data-testid="enhancement-hint">
            {enhancement === undefined
              ? '装备与使用由服务器事务确认；金币与经验在击杀结算后写入数据库。'
              : `强化消耗金币与${enhancement.materialName}（持有 ${String(enhancementStones)}）；每级增加 ${String(enhancement.bonusPerLevelPermille / 10)}% 装备属性，最高 +${String(enhancement.maxLevel)}，由服务器事务确认。`}
          </p>
        </aside>
      ) : null}

      {characterOpen ? (
        <aside className="hud character-panel" data-testid="character-panel" aria-label="角色面板">
          <div className="panel-heading">
            <h2>角色面板</h2>
            <button
              type="button"
              className="panel-close"
              onClick={() => {
                setCharacterOpen(false);
              }}
            >
              关闭
            </button>
          </div>
          <dl>
            <div>
              <dt>角色</dt>
              <dd>
                {character.name} · {classDefinition.name}
              </dd>
            </div>
            <div>
              <dt>等级</dt>
              <dd data-testid="character-level">{level}</dd>
            </div>
            <div>
              <dt>经验</dt>
              <dd>
                {exp}/{expToNextLevel}
              </dd>
            </div>
            <div>
              <dt>死亡代价</dt>
              <dd data-testid="death-penalty">{deathPenaltyLabel}</dd>
            </div>
            <div>
              <dt>金币</dt>
              <dd>{gold}</dd>
            </div>
            <div>
              <dt>生命</dt>
              <dd>
                {self?.hp ?? inventory?.hp ?? 0}/{self?.maxHp ?? inventory?.maxHp ?? 0}
              </dd>
            </div>
            <div>
              <dt>法力</dt>
              <dd>
                {self?.mp ?? inventory?.mp ?? 0}/{self?.maxMp ?? inventory?.maxMp ?? 0}
              </dd>
            </div>
            <div>
              <dt>护盾</dt>
              <dd data-testid="character-shield">{state.shield?.amount ?? 0}</dd>
            </div>
            <div>
              <dt>攻击 / 防御</dt>
              <dd>
                {inventory?.attack ?? state.combatProfile?.attack ?? 0} /{' '}
                {inventory?.defense ?? state.combatProfile?.defense ?? 0}
              </dd>
            </div>
            <div>
              <dt>武器 / 护甲</dt>
              <dd>
                {equipment?.weapon?.name ?? '空'} / {equipment?.armor?.name ?? '空'}
              </dd>
            </div>
            <div>
              <dt>地图</dt>
              <dd>
                {mapName}（{pvpEnabled ? '可 PK' : '安全区'}）
              </dd>
            </div>
            <div>
              <dt>复活</dt>
              <dd data-testid="revive-countdown">
                {reviveSeconds === null ? '—' : `${String(reviveSeconds)} 秒`}
              </dd>
            </div>
          </dl>
          <p className="bag-hint">
            移动、攻击与死亡复活都由服务端结算；安全区规则随地图编译产物固定。
          </p>
        </aside>
      ) : null}

      {state.levelUpNotice !== null ? (
        <div className="level-up-banner" data-testid="level-up-banner" role="status">
          <strong>升级！</strong> Lv.{state.levelUpNotice.level} · 生命 {state.levelUpNotice.maxHp}{' '}
          · 攻击 {state.levelUpNotice.attack}
        </div>
      ) : null}

      {isDead ? (
        <div
          className="death-banner"
          data-testid="player-dead"
          data-revive-in={reviveSeconds ?? ''}
          role="status"
        >
          你已倒下
          {reviveSeconds === null
            ? '，正在等待复活…'
            : `，${String(reviveSeconds)} 秒后在地图复活点复活`}
        </div>
      ) : null}

      <footer className="hud hud-bottom">
        <p>
          点击怪物锁定并自动攻击（Esc 停止） · 点击地面移动 · WASD/方向键八方向移动 · 空格停止 ·
          技能与 PK 由服务端结算
        </p>
        <p data-testid="command-count">指令 {state.commandCount}</p>
        <p>tick {state.serverTick}</p>
        <p>协议 v1 · 服务端 20Hz 权威战斗 · {pvpEnabled ? '野外 PK' : '安全区'}</p>
      </footer>

      {state.status === 'connecting' ||
      state.status === 'reconnecting' ||
      state.status === 'failed' ? (
        <div
          className="connection-overlay"
          data-testid="connection-overlay"
          data-status={state.status}
          role="status"
        >
          <div className="connection-overlay-card">
            <p className="eyebrow">{state.status === 'failed' ? '连接中断' : '正在连接世界'}</p>
            <strong>{state.detail}</strong>
            {state.status === 'failed' ? (
              <button
                type="button"
                className="rejoin"
                data-testid="overlay-rejoin"
                onClick={rejoin}
              >
                重新加入
              </button>
            ) : (
              <span className="connection-spinner" aria-hidden="true" />
            )}
          </div>
        </div>
      ) : null}

      {state.kicked !== null ? (
        <div
          className="connection-overlay"
          data-testid="kicked-overlay"
          data-kind={state.kicked.kind}
          role="alert"
        >
          <div className="connection-overlay-card">
            <p className="eyebrow">
              {state.kicked.kind === 'banned' ? '账号已封禁' : '连接已被断开'}
            </p>
            <strong>{state.kicked.reason}</strong>
            {state.kicked.kind === 'kicked' ? (
              <button type="button" className="rejoin" data-testid="kicked-rejoin" onClick={rejoin}>
                重新加入
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {state.notices.length > 0 ? (
        <div className="notice-stack" aria-live="polite">
          {state.notices.map((notice, index) => (
            <div
              key={notice.id}
              className={`notice notice-${notice.kind}`}
              data-testid={index === state.notices.length - 1 ? 'last-notice' : 'notice-toast'}
              role="status"
            >
              {notice.message}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
