import {
  AUCTION_MAX_PRICE,
  AUCTION_MIN_BID,
  AUCTION_MIN_BID_INCREMENT,
  DEFAULT_CONTESTED_DELAY_MS,
  DEFAULT_PVP_DIMINISHING,
  DEFAULT_PVP_HONOR_LEVEL_GAP,
  INVENTORY_CAPACITY,
  LOOT_EXPIRY_MS,
  LOOT_OWNER_WINDOW_MS,
  MAIL_MAX_ATTACHMENTS,
  MAIL_MAX_GOLD,
  MAIL_MAX_MESSAGES,
  TRADE_MAX_GOLD,
  auctionListingFee,
  auctionTax,
  normalizeCharacterName,
  TRADE_MAX_ITEM_STACKS,
  type AssetCommandKind,
  type ContentBundle,
  type EnhancementResult,
  type EnhancementRule,
  type EnhancementView,
  type EquipmentSlot,
  type InventorySnapshot,
  type LootClaimed,
  type QuestContent,
  type ShopCurrency,
} from '@web-legend/contracts';
import {
  DEFAULT_CONTENT_BUNDLE,
  advanceQuestOnKill,
  applyDeathPenalty,
  applyExperience,
  dailyPeriodKey,
  canEquip,
  combatStatsFor,
  enhancedEquipmentBonuses,
  enhancementCost,
  experienceForNextLevel,
  findInventoryPlacement,
  honorForPvpKill,
  isConsumable,
  isShopQuantityAllowed,
  isTradeableItem,
  itemBuyPrice,
  itemSellPrice,
  purchaseCost,
  requireItem,
  requireLootTable,
  rollLoot,
  saleValue,
  statsWithEquipment,
  type CombatStats,
  type ItemDefinition,
  type QuestRecordState,
  type Rng,
} from '@web-legend/game-domain';
import {
  advanceCharacterQuest,
  assetCommands,
  auctionBids,
  auctionListings,
  characters,
  currencyLedger,
  findCharacterQuestForUpdate,
  findWallet,
  insertCharacterQuest,
  itemInstances,
  mailAttachments,
  mailMessages,
  listCharacterQuestsForPeriod,
  listEquippedItems,
  listInventoryItems,
  listOpenWorldDrops,
  lockInventoryItemsByTemplate,
  markCharacterQuestClaimed,
  purgeExpiredWorldDrops,
  pvpKillEvents,
  wallets,
  worldDrops,
  type Character,
  type Database,
  type DbExecutor,
  type ExpiredDropCleanup,
  type ItemInstance,
} from '@web-legend/persistence';
import { and, asc, count, eq, gte, inArray, isNull, sql } from 'drizzle-orm';

import { AssetError } from './errors';
import { toItemView } from './itemView';

/** Claimed drop rows remain as audit history for a week after expiry. */
const DEFAULT_CLAIMED_DROP_RETENTION_MS = 7 * 24 * 60 * 60 * 1_000;

const DROP_OFFSETS = [
  { x: 0, y: 0 },
  { x: 450, y: 180 },
  { x: -420, y: 360 },
  { x: 320, y: -360 },
] as const;

type AuctionBidRow = typeof auctionBids.$inferSelect;

/**
 * De-duplicated ids in ascending order. Asset commands that touch several
 * characters lock their rows in this order, which is what keeps two crossed
 * trades or bids from deadlocking.
 */
function uniqueSorted(ids: readonly string[]): string[] {
  return [...new Set(ids)].sort();
}

export type AssetServiceOptions = {
  now?: () => Date;
  rng?: Rng;
  /** Fixed Room content release; omitted means the shipped baseline (ADR-022). */
  content?: ContentBundle;
};

export type LoadedAssets = {
  character: Character;
  snapshot: InventorySnapshot;
  stats: CombatStats;
};

export type LootDropView = {
  dropId: string;
  itemId: string;
  templateId: string;
  displayName: string;
  quantity: number;
  x: number;
  y: number;
  /** Empty for contested drops, which have no owner (ADR-041). */
  ownerId: string;
  /** Epoch ms when the owner window ends; 0 when there is no owner. */
  ownerExpiresAt?: number;
  /** Epoch ms before which a contested drop cannot be picked; 0 when unlocked. */
  pickupLockedUntil?: number;
  expiresAt: number;
};

export type KillQuestUpdate = {
  record: QuestRecordState;
  /** True when this kill completed the objective. */
  completedNow: boolean;
};

export type KillRewardOutcome = {
  snapshot: InventorySnapshot;
  stats: CombatStats;
  expGained: number;
  goldGained: number;
  leveledUp: boolean;
  drops: LootDropView[];
  /** Active quests whose progress advanced in this same transaction. */
  questUpdates: KillQuestUpdate[];
};

export type PickupOutcome = {
  snapshot: InventorySnapshot;
  stats: CombatStats;
  deduplicated: boolean;
  claimed: LootClaimed | null;
};

export type AssetCommandOutcome = {
  snapshot: InventorySnapshot;
  stats: CombatStats;
  deduplicated: boolean;
  /** Present after a consumable changed the authoritative vitals. */
  vitals?: { hp: number; mp: number };
};

export type EnhanceOutcome = AssetCommandOutcome & {
  /** Null on a deduplicated replay: nothing was spent or upgraded. */
  enhancement: EnhancementResult | null;
};

export type KillRewardInput = {
  characterId: string;
  mapId: string;
  /** Globally unique per monster death; the idempotency key derives from it. */
  reference: string;
  monsterTemplateId: string;
  x: number;
  y: number;
};

export type DeathPenaltyInput = {
  characterId: string;
  /** Death event id; one penalty per death, however often the event is seen. */
  deathId: string;
};

export type PvpKillInput = {
  killerCharacterId: string;
  victimCharacterId: string;
  /** Death event id; one record per death, however often the event is seen. */
  deathId: string;
};

export type PvpKillOutcome = {
  /** False when the victim was below the content level gap. */
  counted: boolean;
  /** Honour before same-victim diminishing returns. */
  honorBase: number;
  honorGained: number;
  /** True when diminishing returns cut the full reward for this kill. */
  honorSuppressed: boolean;
  killerKills: number;
  killerHonor: number;
  victimDeaths: number;
};

export type PartyKillRewardInput = {
  characterId: string;
  /** The killer's reward reference; one assist share per kill and member. */
  reference: string;
  monsterTemplateId: string;
  /** Share of the monster's base experience, in per-mille. */
  sharePermille: number;
};

export type PartyKillRewardOutcome = {
  snapshot: InventorySnapshot;
  stats: CombatStats;
  expGained: number;
  leveledUp: boolean;
  /** Assisting member's kill quests that advanced in this same transaction. */
  questUpdates: KillQuestUpdate[];
};

export type DungeonClearInput = {
  characterId: string;
  /** One clear reward per instance and character, so retries cannot pay twice. */
  instanceId: string;
};

export type DungeonClearOutcome = {
  snapshot: InventorySnapshot;
  stats: CombatStats;
  expGained: number;
  goldGained: number;
  leveledUp: boolean;
};

export type DeathPenaltyOutcome = {
  snapshot: InventorySnapshot;
  xpLost: number;
  protectedByLevel: boolean;
};

export type PickupInput = {
  characterId: string;
  commandId: string;
  dropId: string;
  mapId: string;
  /**
   * The picker's current party members, including the picker. The room is the
   * authority for transient party state; a drop's owner window also admits the
   * owner's party (ADR-035).
   */
  partyMemberIds?: readonly string[];
};

export type EquipInput = { characterId: string; commandId: string; itemId: string };
export type UnequipInput = { characterId: string; commandId: string; slot: EquipmentSlot };
export type EnhanceInput = { characterId: string; commandId: string; itemId: string };
export type UseInput = {
  characterId: string;
  commandId: string;
  itemId: string;
  vitals: { hp: number; mp: number };
};

export type BuyInput = {
  characterId: string;
  commandId: string;
  merchantId: string;
  templateId: string;
  quantity: number;
};

export type SellInput = {
  characterId: string;
  commandId: string;
  merchantId: string;
  itemId: string;
  quantity: number;
};

/** One side of a trade as the room last observed it (ADR-050). */
export type TradeSettlementSide = {
  characterId: string;
  items: readonly { itemId: string; quantity: number }[];
  gold: number;
};

export type TradeSettlementInput = {
  tradeId: string;
  sides: readonly [TradeSettlementSide, TradeSettlementSide];
};

export type TradeSettlementSideResult = {
  characterId: string;
  snapshot: InventorySnapshot;
  stats: CombatStats;
};

export type TradeSettlementOutcome = {
  deduplicated: boolean;
  sides: TradeSettlementSideResult[];
};

export type ShopBuyOutcome = AssetCommandOutcome & {
  purchased: {
    templateId: string;
    quantity: number;
    unitPrice: number;
    totalCost: number;
    currency: ShopCurrency;
  } | null;
};

export type ShopSellOutcome = AssetCommandOutcome & {
  sold: {
    itemId: string;
    templateId: string;
    quantity: number;
    unitPrice: number;
    totalValue: number;
  } | null;
};

export type AuctionListInput = {
  characterId: string;
  commandId: string;
  realmId: string;
  itemId: string;
  price: number;
};

export type AuctionBuyInput = {
  characterId: string;
  commandId: string;
  realmId: string;
  listingId: string;
};

export type AuctionBidInput = {
  characterId: string;
  commandId: string;
  realmId: string;
  listingId: string;
  amount: number;
};

export type AuctionReturnInput = {
  characterId: string;
  commandId: string;
  realmId: string;
  listingId: string;
};

/**
 * Gold returned to a player whose bid lost (outbid, bought out, cancelled or
 * refunded). The room forwards the notice and snapshot to that player, who may
 * be on another map.
 */
export type AuctionRefundNotice = {
  characterId: string;
  amount: number;
  listingId: string;
  snapshot: InventorySnapshot;
};

/** What one due listing turned into when it was settled (ADR-064). */
export type AuctionSettlementOutcome = {
  listingId: string;
  kind: 'returned' | 'bid_won';
  sellerId: string;
  winnerId: string | null;
  itemName: string;
  quantity: number;
  /** Winning bid, or 0 when nothing was bid. */
  amount: number;
  tax: number;
  proceeds: number;
};

/** A completed sale, so the room can tell the seller what happened. */
export type AuctionSaleNotice = {
  sellerId: string;
  itemName: string;
  quantity: number;
  price: number;
  tax: number;
  proceeds: number;
};

export type AuctionListOutcome = AssetCommandOutcome & {
  listingId: string | null;
  fee: number;
};

export type AuctionBuyOutcome = AssetCommandOutcome & {
  sale: AuctionSaleNotice | null;
  /** New seller state, so the room can refresh an online seller's HUD. */
  sellerSnapshot: InventorySnapshot | null;
  /** Highest bid that the buyout displaced, so the room can tell that player. */
  refund: AuctionRefundNotice | null;
};

export type AuctionBidOutcome = AssetCommandOutcome & {
  bid: { listingId: string; amount: number } | null;
  /** Seller of the listing, so their open panel can refresh the amount. */
  sellerId: string | null;
  /** Previous highest bidder whose gold was returned in this transaction. */
  refund: AuctionRefundNotice | null;
};

export type AuctionReturnOutcome = AssetCommandOutcome & {
  returned: { listingId: string; templateId: string; quantity: number } | null;
  /** A cancelled listing with a bid refunds that bidder (ADR-064). */
  refund: AuctionRefundNotice | null;
};

export type ClaimMailOutcome = AssetCommandOutcome & {
  mailId: string;
  gold: number;
  items: { templateId: string; name: string; quantity: number }[];
};

/** A player letter sent to another character, online or offline (ADR-063). */
export type SendMailOutcome = AssetCommandOutcome & {
  /** Null on an idempotent replay: the original send already committed. */
  mailId: string | null;
  recipientId: string | null;
  recipientName: string | null;
  gold: number;
  items: { templateId: string; name: string; quantity: number }[];
};

export type QuestCommandInput = { characterId: string; commandId: string; questId: string };

export type AcceptQuestOutcome = AssetCommandOutcome & { record: QuestRecordState };

/**
 * Arrival completion is not an asset change and carries no client command: the
 * room observes the authoritative position and this transaction records it
 * idempotently under the character row lock (ADR-042).
 */
export type ReachQuestOutcome = {
  record: QuestRecordState;
  completedNow: boolean;
};

export type ClaimQuestOutcome = AssetCommandOutcome & {
  record: QuestRecordState;
  leveledUp: boolean;
  expGained: number;
  goldGained: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function questRecordOf(row: {
  questId: string;
  periodKey: string;
  status: 'active' | 'completed' | 'claimed';
  progress: number;
}): QuestRecordState {
  return {
    questId: row.questId,
    periodKey: row.periodKey,
    status: row.status,
    progress: row.progress,
  };
}

/**
 * Transactional asset use cases for phase 5 (ADR-020). Every mutation here runs
 * in one PostgreSQL transaction, uses a unique idempotency key and reads the
 * committed state back inside the same transaction. The game room calls these
 * from an async queue; the fixed tick never awaits them.
 */
export class AssetService {
  private readonly now: () => Date;
  private readonly rng: Rng;
  private readonly content: ContentBundle;

  constructor(
    private readonly db: Database,
    options: AssetServiceOptions = {},
  ) {
    this.now = options.now ?? (() => new Date());
    this.rng = options.rng ?? Math.random;
    this.content = options.content ?? DEFAULT_CONTENT_BUNDLE;
  }

  async loadAssets(characterId: string): Promise<LoadedAssets> {
    return this.loadAssetsWithin(this.db, characterId);
  }

  /** Quest rows for the join handshake; separate from the asset snapshot. */
  async loadQuestRecords(characterId: string): Promise<QuestRecordState[]> {
    const periodKey = this.currentPeriodKey(this.now());
    const rows = await listCharacterQuestsForPeriod(this.db, characterId, periodKey);
    return rows.map((row) => questRecordOf(row));
  }

  /** Empty for one-time quests, the realm day for dailies, null if misconfigured. */
  private periodKeyForQuest(quest: QuestContent, now: Date): string | null {
    if (quest.repeat !== 'daily') {
      return '';
    }
    const rule = this.content.rules?.dailyReset;
    return rule === undefined ? null : dailyPeriodKey(now, rule);
  }

  private currentPeriodKey(now: Date): string {
    const rule = this.content.rules?.dailyReset;
    return rule === undefined ? '' : dailyPeriodKey(now, rule);
  }

  /**
   * Unclaimed drops used to restore a room's loot after a restart. A retired
   * template is skipped and reported instead of failing the whole map: one bad
   * row must not hide every other drop (TD-DATA-04).
   */
  async loadOpenDrops(
    mapId: string,
    onUnknownTemplate?: (templateId: string) => void,
  ): Promise<LootDropView[]> {
    const now = this.now();
    const rows = await listOpenWorldDrops(this.db, mapId, now);
    const drops: LootDropView[] = [];
    for (const { drop, item } of rows) {
      let definition: ItemDefinition;
      try {
        definition = requireItem(item.templateId, this.content.items);
      } catch {
        onUnknownTemplate?.(item.templateId);
        continue;
      }
      const ownerActive =
        drop.ownerCharacterId !== null &&
        drop.ownerExpiresAt !== null &&
        drop.ownerExpiresAt.getTime() > now.getTime();
      drops.push({
        dropId: drop.id,
        itemId: item.id,
        templateId: item.templateId,
        displayName: definition.name,
        quantity: item.quantity,
        x: drop.x,
        y: drop.y,
        ownerId: ownerActive && drop.ownerCharacterId !== null ? drop.ownerCharacterId : '',
        ownerExpiresAt: drop.ownerExpiresAt?.getTime() ?? 0,
        pickupLockedUntil: drop.pickupLockedUntil?.getTime() ?? 0,
        expiresAt: drop.expiresAt.getTime(),
      });
    }
    return drops;
  }

  /**
   * Removes expired unclaimed drops (and their ground item rows) plus old
   * claimed history. Safe to run from a room maintenance timer: it takes no
   * player lock and touches no live asset.
   */
  async purgeExpiredDrops(
    options: { mapId?: string; limit?: number; claimedRetentionMs?: number } = {},
  ): Promise<ExpiredDropCleanup> {
    const now = this.now();
    return this.db.transaction((tx) =>
      purgeExpiredWorldDrops(tx, {
        now,
        claimedRetentionMs: options.claimedRetentionMs ?? DEFAULT_CLAIMED_DROP_RETENTION_MS,
        ...(options.mapId === undefined ? {} : { mapId: options.mapId }),
        ...(options.limit === undefined ? {} : { limit: options.limit }),
      }),
    );
  }

  /**
   * Grants experience, gold and ground drops for one monster death. Returns
   * `null` when the kill reference was already settled, so a retry can never
   * pay twice.
   */
  async grantKillReward(input: KillRewardInput): Promise<KillRewardOutcome | null> {
    const now = this.now();
    const table = requireLootTable(input.monsterTemplateId, this.content.lootTables);

    return this.db.transaction(async (tx) => {
      // Lock the character before writing the idempotency row: the foreign key
      // takes a share lock on the same row, and share-then-exclusive ordering
      // deadlocks under concurrency (EL-012).
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }

      const claimed = await tx
        .insert(assetCommands)
        .values({
          characterId: input.characterId,
          kind: 'kill_reward',
          idempotencyKey: `kill:${input.reference}`,
          createdAt: now,
        })
        .onConflictDoNothing({ target: assetCommands.idempotencyKey })
        .returning({ id: assetCommands.id });
      if (claimed.length === 0) {
        return null;
      }

      const roll = rollLoot(table, this.rng);
      const progression = applyExperience(character.level, character.exp, roll.exp);
      const leveledUp = progression.levelsGained > 0;
      // Persist the effective (equipment-adjusted) maxima, not the base class
      // table: otherwise a kill silently lowers a geared character's HP cap
      // until the next equipment change rewrites it (TD-DATA-01).
      const equipped = await listEquippedItems(tx, character.id);
      const stats = statsWithEquipment(
        combatStatsFor(character.classId, progression.level, this.content),
        this.equipmentBonusesFor(equipped),
      );
      const hp = leveledUp ? stats.maxHp : clamp(character.hp, 0, stats.maxHp);
      const mp = leveledUp ? stats.maxMp : clamp(character.mp, 0, stats.maxMp);

      // Boss kills are credited in the same transaction as the reward, so a
      // rolled-back reward or a replayed reference can never move the board.
      const bossKill = this.content.monsters[input.monsterTemplateId]?.boss === true;
      await tx
        .update(characters)
        .set({
          level: progression.level,
          exp: progression.exp,
          hp,
          mp,
          maxHp: stats.maxHp,
          maxMp: stats.maxMp,
          ...(bossKill ? { bossKills: sql`${characters.bossKills} + 1` } : {}),
          version: sql`${characters.version} + 1`,
          updatedAt: now,
        })
        .where(eq(characters.id, character.id));

      if (roll.gold > 0) {
        const [wallet] = await tx
          .insert(wallets)
          .values({ characterId: character.id, balance: roll.gold, version: 1, updatedAt: now })
          .onConflictDoUpdate({
            target: wallets.characterId,
            set: {
              balance: sql`${wallets.balance} + ${roll.gold}`,
              version: sql`${wallets.version} + 1`,
              updatedAt: now,
            },
          })
          .returning({ balance: wallets.balance });
        if (wallet === undefined) {
          throw new AssetError('SERVICE_UNAVAILABLE');
        }
        await tx.insert(currencyLedger).values({
          characterId: character.id,
          currencyType: 'gold',
          delta: roll.gold,
          balanceAfter: wallet.balance,
          reason: 'monster_kill',
          referenceId: input.reference,
          idempotencyKey: `kill:${input.reference}:gold`,
          createdAt: now,
        });
      }

      const contestedDelayMs =
        this.content.rules?.loot?.contestedDelayMs ?? DEFAULT_CONTESTED_DELAY_MS;
      const drops: LootDropView[] = [];
      for (const [index, entry] of roll.items.entries()) {
        const definition = requireItem(entry.templateId, this.content.items);
        const [item] = await tx
          .insert(itemInstances)
          .values({
            templateId: entry.templateId,
            container: 'ground',
            quantity: entry.quantity,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        if (item === undefined) {
          throw new AssetError('SERVICE_UNAVAILABLE');
        }
        const offset = DROP_OFFSETS[index % DROP_OFFSETS.length] ?? DROP_OFFSETS[0];
        // Contested drops are unowned, locked for a while and hand-picked only;
        // they also live long enough to contest after the lock (ADR-041).
        const contested = entry.contested === true;
        const ownerExpiresAt = contested ? null : new Date(now.getTime() + LOOT_OWNER_WINDOW_MS);
        const pickupLockedUntil = contested ? new Date(now.getTime() + contestedDelayMs) : null;
        const expiresAt = new Date(
          now.getTime() + (contested ? contestedDelayMs : 0) + LOOT_EXPIRY_MS,
        );
        const [drop] = await tx
          .insert(worldDrops)
          .values({
            mapId: input.mapId,
            x: input.x + offset.x,
            y: input.y + offset.y,
            itemInstanceId: item.id,
            ownerCharacterId: contested ? null : character.id,
            ownerExpiresAt,
            pickupLockedUntil,
            expiresAt,
            createdAt: now,
          })
          .returning();
        if (drop === undefined) {
          throw new AssetError('SERVICE_UNAVAILABLE');
        }
        drops.push({
          dropId: drop.id,
          itemId: item.id,
          templateId: item.templateId,
          displayName: definition.name,
          quantity: item.quantity,
          x: drop.x,
          y: drop.y,
          ownerId: contested ? '' : character.id,
          ownerExpiresAt: ownerExpiresAt?.getTime() ?? 0,
          pickupLockedUntil: pickupLockedUntil?.getTime() ?? 0,
          expiresAt: drop.expiresAt.getTime(),
        });
      }

      // Quest progress shares the reward transaction: a committed kill always
      // advances its objective exactly once, and a rolled-back reward cannot
      // leave a quest half-credited (ADR-034).
      const questUpdates = await this.advanceQuestsOnKill(
        tx,
        character.id,
        input.monsterTemplateId,
        now,
      );

      const loaded = await this.loadAssetsWithin(tx, character.id);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        expGained: roll.exp,
        goldGained: roll.gold,
        leveledUp,
        drops,
        questUpdates,
      };
    });
  }

  /**
   * Records one player kill (ADR-058/059). Both character rows are locked in
   * id order to keep concurrent cross-writes deadlock-free. A kill counts, and
   * pays the release's honour, only when the victim is no more than
   * `honorLevelGap` levels below the killer; deaths always count. Repeated
   * kills of the same victim inside the content window pay diminishing
   * honour. The death event id makes a retry idempotent, exactly like a kill
   * reward.
   */
  async recordPvpKill(input: PvpKillInput): Promise<PvpKillOutcome | null> {
    if (input.killerCharacterId === input.victimCharacterId) {
      throw new AssetError('INVALID_PAYLOAD');
    }
    const now = this.now();
    const rule = this.content.rules?.pvp;
    const honorGap = rule?.honorLevelGap ?? DEFAULT_PVP_HONOR_LEVEL_GAP;

    return this.db.transaction(async (tx) => {
      const ids = [input.killerCharacterId, input.victimCharacterId].sort();
      const rows = await tx
        .select()
        .from(characters)
        .where(inArray(characters.id, ids))
        .orderBy(asc(characters.id))
        .for('update');
      const killer = rows.find((row) => row.id === input.killerCharacterId);
      const victim = rows.find((row) => row.id === input.victimCharacterId);
      if (killer === undefined || victim === undefined) {
        throw new AssetError('INVALID_SESSION');
      }

      const claimed = await tx
        .insert(assetCommands)
        .values({
          characterId: killer.id,
          kind: 'pvp_kill_record',
          idempotencyKey: `pvp:${input.deathId}`,
          createdAt: now,
        })
        .onConflictDoNothing({ target: assetCommands.idempotencyKey })
        .returning({ id: assetCommands.id });
      if (claimed.length === 0) {
        return null;
      }

      const counted = victim.level >= killer.level - honorGap;
      const honorBase = counted ? (rule?.honorPerKill ?? 0) : 0;
      let honorGained = 0;
      if (counted) {
        const windowSeconds =
          rule?.diminishing?.windowSeconds ?? DEFAULT_PVP_DIMINISHING.windowSeconds;
        const windowStart = new Date(now.getTime() - windowSeconds * 1_000);
        const [prior] = await tx
          .select({ value: count() })
          .from(pvpKillEvents)
          .where(
            and(
              eq(pvpKillEvents.killerId, killer.id),
              eq(pvpKillEvents.victimId, victim.id),
              gte(pvpKillEvents.createdAt, windowStart),
            ),
          );
        honorGained = honorForPvpKill(rule, prior?.value ?? 0);
      }
      const honorSuppressed = counted && honorGained < honorBase;
      const killerKills = killer.pvpKills + (counted ? 1 : 0);
      const killerHonor = killer.honor + honorGained;
      const victimDeaths = victim.pvpDeaths + 1;

      if (counted) {
        await tx.insert(pvpKillEvents).values({
          killerId: killer.id,
          victimId: victim.id,
          deathId: input.deathId,
          honorAwarded: honorGained,
          createdAt: now,
        });
        await tx.insert(currencyLedger).values({
          characterId: killer.id,
          currencyType: 'honor',
          delta: honorGained,
          balanceAfter: killerHonor,
          reason: 'pvp_kill',
          referenceId: input.deathId,
          idempotencyKey: `honor:${input.deathId}`,
          createdAt: now,
        });
        await tx
          .update(characters)
          .set({
            pvpKills: killerKills,
            honor: killerHonor,
            version: sql`${characters.version} + 1`,
            updatedAt: now,
          })
          .where(eq(characters.id, killer.id));
      }
      await tx
        .update(characters)
        .set({
          pvpDeaths: victimDeaths,
          version: sql`${characters.version} + 1`,
          updatedAt: now,
        })
        .where(eq(characters.id, victim.id));

      return {
        counted,
        honorBase,
        honorGained,
        honorSuppressed,
        killerKills,
        killerHonor,
        victimDeaths,
      };
    });
  }

  /**
   * Pays the dungeon clear bonus to one member still inside the instance
   * (ADR-052). The idempotency key is the instance id rather than the boss
   * death event, so a duplicated death broadcast, a room retry or a reconnect
   * cannot pay the same member twice for one run.
   */
  async grantDungeonClearReward(input: DungeonClearInput): Promise<DungeonClearOutcome | null> {
    const reward = this.content.rules?.dungeon?.clearReward;
    if (reward === undefined) {
      return null;
    }
    const now = this.now();

    return this.db.transaction(async (tx) => {
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }

      const claimed = await tx
        .insert(assetCommands)
        .values({
          characterId: input.characterId,
          kind: 'dungeon_clear_reward',
          idempotencyKey: `dungeon-clear:${input.instanceId}:${input.characterId}`,
          createdAt: now,
        })
        .onConflictDoNothing({ target: assetCommands.idempotencyKey })
        .returning({ id: assetCommands.id });
      if (claimed.length === 0) {
        return null;
      }

      const progression = applyExperience(character.level, character.exp, reward.exp);
      const leveledUp = progression.levelsGained > 0;
      const equipped = await listEquippedItems(tx, character.id);
      const stats = statsWithEquipment(
        combatStatsFor(character.classId, progression.level, this.content),
        this.equipmentBonusesFor(equipped),
      );
      const hp = leveledUp ? stats.maxHp : clamp(character.hp, 0, stats.maxHp);
      const mp = leveledUp ? stats.maxMp : clamp(character.mp, 0, stats.maxMp);

      await tx
        .update(characters)
        .set({
          level: progression.level,
          exp: progression.exp,
          hp,
          mp,
          maxHp: stats.maxHp,
          maxMp: stats.maxMp,
          version: sql`${characters.version} + 1`,
          updatedAt: now,
        })
        .where(eq(characters.id, character.id));

      if (reward.gold > 0) {
        const [wallet] = await tx
          .insert(wallets)
          .values({ characterId: character.id, balance: reward.gold, version: 1, updatedAt: now })
          .onConflictDoUpdate({
            target: wallets.characterId,
            set: {
              balance: sql`${wallets.balance} + ${reward.gold}`,
              version: sql`${wallets.version} + 1`,
              updatedAt: now,
            },
          })
          .returning({ balance: wallets.balance });
        if (wallet === undefined) {
          throw new AssetError('SERVICE_UNAVAILABLE');
        }
        await tx.insert(currencyLedger).values({
          characterId: character.id,
          currencyType: 'gold',
          delta: reward.gold,
          balanceAfter: wallet.balance,
          reason: 'dungeon_clear',
          referenceId: input.instanceId,
          idempotencyKey: `dungeon-clear:${input.instanceId}:${input.characterId}:gold`,
          createdAt: now,
        });
      }

      const loaded = await this.loadAssetsWithin(tx, character.id);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        expGained: reward.exp,
        goldGained: reward.gold,
        leveledUp,
      };
    });
  }

  /**
   * Shares one monster kill with a nearby party member (ADR-035, ADR-060). The
   * killer's transaction already rolled the full reward; assists receive a
   * fixed share of the loot table's base experience, so the amount is
   * deterministic and a retry cannot re-roll it. Gold and drops stay
   * killer-only, but the assist advances the member's own kill quests in this
   * same transaction. Returns `null` when the share was already settled or the
   * table pays none.
   */
  async grantPartyKillExperience(
    input: PartyKillRewardInput,
  ): Promise<PartyKillRewardOutcome | null> {
    const table = requireLootTable(input.monsterTemplateId, this.content.lootTables);
    const share = Math.floor((table.exp * input.sharePermille) / 1_000);
    if (share <= 0) {
      return null;
    }
    const now = this.now();

    return this.db.transaction(async (tx) => {
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }

      const claimed = await tx
        .insert(assetCommands)
        .values({
          characterId: input.characterId,
          kind: 'party_kill_reward',
          idempotencyKey: `party_kill:${input.reference}:${input.characterId}`,
          createdAt: now,
        })
        .onConflictDoNothing({ target: assetCommands.idempotencyKey })
        .returning({ id: assetCommands.id });
      if (claimed.length === 0) {
        return null;
      }

      const progression = applyExperience(character.level, character.exp, share);
      const leveledUp = progression.levelsGained > 0;
      const equipped = await listEquippedItems(tx, character.id);
      const stats = statsWithEquipment(
        combatStatsFor(character.classId, progression.level, this.content),
        this.equipmentBonusesFor(equipped),
      );
      const hp = leveledUp ? stats.maxHp : clamp(character.hp, 0, stats.maxHp);
      const mp = leveledUp ? stats.maxMp : clamp(character.mp, 0, stats.maxMp);

      await tx
        .update(characters)
        .set({
          level: progression.level,
          exp: progression.exp,
          hp,
          mp,
          maxHp: stats.maxHp,
          maxMp: stats.maxMp,
          version: sql`${characters.version} + 1`,
          updatedAt: now,
        })
        .where(eq(characters.id, character.id));

      const questUpdates = await this.advanceQuestsOnKill(
        tx,
        character.id,
        input.monsterTemplateId,
        now,
      );

      const loaded = await this.loadAssetsWithin(tx, character.id);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        expGained: share,
        leveledUp,
        questUpdates,
      };
    });
  }

  /**
   * PvE death cost: removes a content-configured share of the experience
   * progress inside the current level. Runs in the same asset queue as kill
   * rewards, locks the character row first and records one idempotency row per
   * death, so a retried or duplicated death event can never double-charge.
   * Releases without a `rules.deathPenalty` section keep death penalty-free.
   */
  async applyDeathPenalty(input: DeathPenaltyInput): Promise<DeathPenaltyOutcome | null> {
    const rule = this.content.rules?.deathPenalty;
    if (rule === undefined) {
      return null;
    }
    const now = this.now();

    return this.db.transaction(async (tx) => {
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }

      const claimed = await tx
        .insert(assetCommands)
        .values({
          characterId: input.characterId,
          kind: 'death_penalty',
          idempotencyKey: `death:${input.deathId}`,
          createdAt: now,
        })
        .onConflictDoNothing({ target: assetCommands.idempotencyKey })
        .returning({ id: assetCommands.id });
      if (claimed.length === 0) {
        return null;
      }

      const protectedByLevel = character.level < rule.protectBelowLevel;
      const penalty = applyDeathPenalty(character.level, character.exp, rule);
      if (penalty.lost > 0) {
        await tx
          .update(characters)
          .set({
            exp: penalty.exp,
            version: sql`${characters.version} + 1`,
            updatedAt: now,
          })
          .where(eq(characters.id, character.id));
      }

      const loaded = await this.loadAssetsWithin(tx, character.id);
      return {
        snapshot: loaded.snapshot,
        xpLost: penalty.lost,
        protectedByLevel,
      };
    });
  }

  async pickup(input: PickupInput): Promise<PickupOutcome> {
    const now = this.now();
    return this.db.transaction(async (tx) => {
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }

      const inserted = await this.claimCommand(
        tx,
        input.characterId,
        'loot_pickup',
        input.commandId,
      );
      if (!inserted) {
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return {
          snapshot: current.snapshot,
          stats: current.stats,
          deduplicated: true,
          claimed: null,
        };
      }

      const [drop] = await tx
        .select()
        .from(worldDrops)
        .where(eq(worldDrops.id, input.dropId))
        .for('update');
      if (drop === undefined || drop.mapId !== input.mapId) {
        throw new AssetError('ITEM_NOT_FOUND');
      }
      if (drop.claimedAt !== null) {
        throw new AssetError('ALREADY_CLAIMED');
      }
      if (drop.expiresAt.getTime() <= now.getTime()) {
        throw new AssetError('DROP_EXPIRED');
      }
      if (drop.pickupLockedUntil !== null && drop.pickupLockedUntil.getTime() > now.getTime()) {
        throw new AssetError('DROP_LOCKED');
      }
      if (
        drop.ownerCharacterId !== null &&
        drop.ownerCharacterId !== input.characterId &&
        drop.ownerExpiresAt !== null &&
        drop.ownerExpiresAt.getTime() > now.getTime() &&
        !(input.partyMemberIds ?? []).includes(drop.ownerCharacterId)
      ) {
        throw new AssetError('NOT_OWNER');
      }

      const [item] = await tx
        .select()
        .from(itemInstances)
        .where(eq(itemInstances.id, drop.itemInstanceId))
        .for('update');
      if (item === undefined || item.container !== 'ground' || item.characterId !== null) {
        throw new AssetError('ITEM_NOT_FOUND');
      }

      const inventory = await listInventoryItems(tx, input.characterId);
      const placement = findInventoryPlacement(
        {
          items: inventory.map((entry) => ({
            itemId: entry.id,
            templateId: entry.templateId,
            quantity: entry.quantity,
            slotIndex: entry.slotIndex ?? 0,
          })),
          templateId: item.templateId,
          quantity: item.quantity,
          capacity: INVENTORY_CAPACITY,
        },
        this.content.items,
      );
      if (placement === null) {
        throw new AssetError('INVENTORY_FULL');
      }

      if (placement.kind === 'merge') {
        await tx
          .update(itemInstances)
          .set({
            quantity: placement.resultingQuantity,
            version: sql`${itemInstances.version} + 1`,
            updatedAt: now,
          })
          .where(eq(itemInstances.id, placement.targetItemId));
        // The ground instance is absorbed; the drop row cascades away with it.
        await tx.delete(itemInstances).where(eq(itemInstances.id, item.id));
      } else {
        await tx
          .update(itemInstances)
          .set({
            characterId: input.characterId,
            container: 'inventory',
            slotIndex: placement.slotIndex,
            equipSlot: null,
            version: sql`${itemInstances.version} + 1`,
            updatedAt: now,
          })
          .where(eq(itemInstances.id, item.id));
        await tx
          .update(worldDrops)
          .set({ claimedAt: now, claimedByCharacterId: input.characterId })
          .where(eq(worldDrops.id, drop.id));
      }

      const definition = requireItem(item.templateId, this.content.items);
      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        deduplicated: false,
        claimed: {
          dropId: drop.id,
          itemId: item.id,
          templateId: item.templateId,
          name: definition.name,
          quantity: item.quantity,
          claimerId: input.characterId,
          claimerName: character.name,
          serverTime: now.getTime(),
        },
      };
    });
  }

  async equip(input: EquipInput): Promise<AssetCommandOutcome> {
    const now = this.now();
    return this.db.transaction(async (tx) => {
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }
      if (!(await this.claimCommand(tx, input.characterId, 'inventory_equip', input.commandId))) {
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return { snapshot: current.snapshot, stats: current.stats, deduplicated: true };
      }

      const [item] = await tx
        .select()
        .from(itemInstances)
        .where(
          and(
            eq(itemInstances.id, input.itemId),
            eq(itemInstances.characterId, input.characterId),
            eq(itemInstances.container, 'inventory'),
          ),
        )
        .for('update');
      if (item === undefined) {
        throw new AssetError('ITEM_NOT_FOUND');
      }

      const definition = requireItem(item.templateId, this.content.items);
      const equippable = canEquip(definition, character.classId, character.level);
      if (equippable === 'notEquippable') {
        throw new AssetError('ITEM_NOT_EQUIPPABLE');
      }
      if (equippable === 'wrongClass') {
        throw new AssetError('CLASS_RESTRICTED');
      }
      if (equippable === 'levelTooLow') {
        throw new AssetError('LEVEL_TOO_LOW');
      }

      const slot = definition.equipSlot;
      if (slot === undefined) {
        throw new AssetError('ITEM_NOT_EQUIPPABLE');
      }
      const [current] = await tx
        .select()
        .from(itemInstances)
        .where(
          and(
            eq(itemInstances.characterId, input.characterId),
            eq(itemInstances.container, 'equipment'),
            eq(itemInstances.equipSlot, slot),
          ),
        )
        .for('update');

      await tx
        .update(itemInstances)
        .set({
          container: 'equipment',
          equipSlot: slot,
          slotIndex: null,
          version: sql`${itemInstances.version} + 1`,
          updatedAt: now,
        })
        .where(eq(itemInstances.id, item.id));

      if (current !== undefined) {
        await tx
          .update(itemInstances)
          .set({
            container: 'inventory',
            equipSlot: null,
            slotIndex: item.slotIndex,
            version: sql`${itemInstances.version} + 1`,
            updatedAt: now,
          })
          .where(eq(itemInstances.id, current.id));
      }

      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      return { snapshot: loaded.snapshot, stats: loaded.stats, deduplicated: false };
    });
  }

  async unequip(input: UnequipInput): Promise<AssetCommandOutcome> {
    const now = this.now();
    return this.db.transaction(async (tx) => {
      // Serialize every bag mutation for this character so two operations can
      // never pick the same free slot. The character lock must come before the
      // idempotency insert: its foreign key takes a share lock on the same row,
      // and share-then-exclusive ordering deadlocks under concurrency (EL-012).
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }
      if (!(await this.claimCommand(tx, input.characterId, 'inventory_unequip', input.commandId))) {
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return { snapshot: current.snapshot, stats: current.stats, deduplicated: true };
      }

      const [equipped] = await tx
        .select()
        .from(itemInstances)
        .where(
          and(
            eq(itemInstances.characterId, input.characterId),
            eq(itemInstances.container, 'equipment'),
            eq(itemInstances.equipSlot, input.slot),
          ),
        )
        .for('update');
      if (equipped === undefined) {
        throw new AssetError('SLOT_EMPTY');
      }

      const inventory = await listInventoryItems(tx, input.characterId);
      const placement = findInventoryPlacement(
        {
          items: inventory.map((entry) => ({
            itemId: entry.id,
            templateId: entry.templateId,
            quantity: entry.quantity,
            slotIndex: entry.slotIndex ?? 0,
          })),
          templateId: equipped.templateId,
          quantity: equipped.quantity,
          capacity: INVENTORY_CAPACITY,
        },
        this.content.items,
      );
      if (placement === null || placement.kind !== 'slot') {
        throw new AssetError('INVENTORY_FULL');
      }

      await tx
        .update(itemInstances)
        .set({
          container: 'inventory',
          equipSlot: null,
          slotIndex: placement.slotIndex,
          version: sql`${itemInstances.version} + 1`,
          updatedAt: now,
        })
        .where(eq(itemInstances.id, equipped.id));

      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      return { snapshot: loaded.snapshot, stats: loaded.stats, deduplicated: false };
    });
  }

  /**
   * Upgrades one owned weapon or armor by one level (ADR-054). The price is
   * paid in gold and one content-defined material in the same transaction as
   * the level change; a retry with the same command id spends nothing. The
   * roll is deliberately deterministic: failure odds are an economy decision
   * that needs drop-rate data before it can be tuned, so the first version
   * only sells guarantees.
   */
  async enhance(input: EnhanceInput): Promise<EnhanceOutcome> {
    const now = this.now();
    const rule = this.content.rules?.enhancement;
    return this.db.transaction(async (tx) => {
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }
      if (rule === undefined) {
        throw new AssetError('ENHANCEMENT_UNAVAILABLE');
      }

      const inserted = await this.claimCommand(
        tx,
        input.characterId,
        'inventory_enhance',
        input.commandId,
      );
      if (!inserted) {
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return {
          snapshot: current.snapshot,
          stats: current.stats,
          deduplicated: true,
          enhancement: null,
        };
      }

      const [item] = await tx
        .select()
        .from(itemInstances)
        .where(
          and(
            eq(itemInstances.id, input.itemId),
            eq(itemInstances.characterId, input.characterId),
            inArray(itemInstances.container, ['inventory', 'equipment']),
          ),
        )
        .for('update');
      if (item === undefined) {
        throw new AssetError('ITEM_NOT_FOUND');
      }

      const definition = requireItem(item.templateId, this.content.items);
      if (definition.equipSlot === undefined) {
        throw new AssetError('ITEM_NOT_ENHANCEABLE');
      }
      const cost = enhancementCost(rule, item.enhancementLevel);
      if (cost === null) {
        throw new AssetError('ENHANCEMENT_MAXED');
      }

      const [wallet] = await tx
        .update(wallets)
        .set({
          balance: sql`${wallets.balance} - ${cost.gold}`,
          version: sql`${wallets.version} + 1`,
          updatedAt: now,
        })
        .where(and(eq(wallets.characterId, input.characterId), gte(wallets.balance, cost.gold)))
        .returning({ balance: wallets.balance });
      if (wallet === undefined) {
        throw new AssetError('INSUFFICIENT_GOLD');
      }
      if (cost.materials > 0) {
        const consumed = await this.consumeInventoryItems(
          tx,
          character.id,
          rule.materialTemplateId,
          cost.materials,
          now,
        );
        if (!consumed) {
          throw new AssetError('ENHANCEMENT_MATERIALS_MISSING');
        }
      }
      if (cost.gold > 0) {
        await tx.insert(currencyLedger).values({
          characterId: character.id,
          currencyType: 'gold',
          delta: -cost.gold,
          balanceAfter: wallet.balance,
          reason: 'enhancement',
          referenceId: item.id,
          idempotencyKey: `enhance:${input.characterId}:${input.commandId}:gold`,
          createdAt: now,
        });
      }

      const level = item.enhancementLevel + 1;
      await tx
        .update(itemInstances)
        .set({
          enhancementLevel: level,
          version: sql`${itemInstances.version} + 1`,
          updatedAt: now,
        })
        .where(eq(itemInstances.id, item.id));

      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        deduplicated: false,
        enhancement: {
          itemId: item.id,
          templateId: item.templateId,
          name: definition.name,
          level,
          maxLevel: rule.maxLevel,
          goldSpent: cost.gold,
          materialTemplateId: rule.materialTemplateId,
          materialSpent: cost.materials,
          serverTime: now.getTime(),
        },
      };
    });
  }

  async use(input: UseInput): Promise<AssetCommandOutcome> {
    const now = this.now();
    return this.db.transaction(async (tx) => {
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }
      if (!(await this.claimCommand(tx, input.characterId, 'inventory_use', input.commandId))) {
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return { snapshot: current.snapshot, stats: current.stats, deduplicated: true };
      }

      const [item] = await tx
        .select()
        .from(itemInstances)
        .where(
          and(
            eq(itemInstances.id, input.itemId),
            eq(itemInstances.characterId, input.characterId),
            eq(itemInstances.container, 'inventory'),
          ),
        )
        .for('update');
      if (item === undefined) {
        throw new AssetError('ITEM_NOT_FOUND');
      }

      const definition = requireItem(item.templateId, this.content.items);
      if (!isConsumable(definition)) {
        throw new AssetError('ITEM_NOT_USABLE');
      }
      if (character.level < definition.levelRequirement) {
        throw new AssetError('LEVEL_TOO_LOW');
      }

      const equipped = await listEquippedItems(tx, input.characterId);
      const stats = statsWithEquipment(
        combatStatsFor(character.classId, character.level, this.content),
        this.equipmentBonusesFor(equipped),
      );

      const currentHp = clamp(Math.floor(input.vitals.hp), 0, stats.maxHp);
      const currentMp = clamp(Math.floor(input.vitals.mp), 0, stats.maxMp);
      if (currentHp <= 0) {
        throw new AssetError('PLAYER_DEAD');
      }
      const nextHp = Math.min(stats.maxHp, currentHp + definition.healHp);
      const nextMp = Math.min(stats.maxMp, currentMp + definition.healMp);
      if (nextHp === currentHp && nextMp === currentMp) {
        throw new AssetError('ITEM_NOT_USABLE');
      }

      await tx
        .update(characters)
        .set({
          hp: nextHp,
          mp: nextMp,
          version: sql`${characters.version} + 1`,
          updatedAt: now,
        })
        .where(eq(characters.id, character.id));

      if (item.quantity > 1) {
        await tx
          .update(itemInstances)
          .set({
            quantity: item.quantity - 1,
            version: sql`${itemInstances.version} + 1`,
            updatedAt: now,
          })
          .where(eq(itemInstances.id, item.id));
      } else {
        await tx.delete(itemInstances).where(eq(itemInstances.id, item.id));
      }

      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        deduplicated: false,
        vitals: { hp: nextHp, mp: nextMp },
      };
    });
  }

  async buy(input: BuyInput): Promise<ShopBuyOutcome> {
    const now = this.now();
    return this.db.transaction(async (tx) => {
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }

      const definition = this.content.items[input.templateId];
      const honorPrice = definition?.honorPrice ?? 0;
      if (definition === undefined || (itemBuyPrice(definition) <= 0 && honorPrice <= 0)) {
        throw new AssetError('NOT_SOLD_HERE');
      }
      // Honour purchases are a separate command kind so the audit trail tells
      // a PvP reward redemption apart from a gold purchase (ADR-059).
      const kind: AssetCommandKind = honorPrice > 0 ? 'honor_purchase' : 'shop_buy';
      const inserted = await this.claimCommand(tx, input.characterId, kind, input.commandId);
      if (!inserted) {
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return {
          snapshot: current.snapshot,
          stats: current.stats,
          deduplicated: true,
          purchased: null,
        };
      }

      if (definition.classId !== undefined && definition.classId !== character.classId) {
        throw new AssetError('CLASS_RESTRICTED');
      }
      if (!isShopQuantityAllowed(definition, input.quantity)) {
        throw new AssetError('INVALID_QUANTITY');
      }

      const unitPrice = honorPrice > 0 ? honorPrice : itemBuyPrice(definition);
      const totalCost =
        honorPrice > 0 ? honorPrice * input.quantity : purchaseCost(definition, input.quantity);
      const currency: ShopCurrency = honorPrice > 0 ? 'honor' : 'gold';
      let goldBalanceAfter: number | null = null;

      if (honorPrice > 0) {
        if (character.level < definition.levelRequirement) {
          throw new AssetError('LEVEL_TOO_LOW');
        }
        // The conditional decrement is the balance check and the debit in one
        // statement, so two vendors can never spend the same honour twice.
        const [updated] = await tx
          .update(characters)
          .set({
            honor: sql`${characters.honor} - ${totalCost}`,
            version: sql`${characters.version} + 1`,
            updatedAt: now,
          })
          .where(and(eq(characters.id, input.characterId), gte(characters.honor, totalCost)))
          .returning({ honor: characters.honor });
        if (updated === undefined) {
          throw new AssetError('INSUFFICIENT_HONOR');
        }
        await tx.insert(currencyLedger).values({
          characterId: input.characterId,
          currencyType: 'honor',
          delta: -totalCost,
          balanceAfter: updated.honor,
          reason: 'honor_purchase',
          referenceId: `${input.merchantId}:${input.templateId}`,
          idempotencyKey: `honor_purchase:${input.characterId}:${input.commandId}`,
          createdAt: now,
        });
      } else {
        // Conditional update makes the balance check and the debit one atomic
        // step; a concurrent purchase can never drive the wallet negative.
        const [wallet] = await tx
          .update(wallets)
          .set({
            balance: sql`${wallets.balance} - ${totalCost}`,
            version: sql`${wallets.version} + 1`,
            updatedAt: now,
          })
          .where(and(eq(wallets.characterId, input.characterId), gte(wallets.balance, totalCost)))
          .returning({ balance: wallets.balance });
        if (wallet === undefined) {
          throw new AssetError('INSUFFICIENT_GOLD');
        }
        goldBalanceAfter = wallet.balance;
      }

      const inventory = await listInventoryItems(tx, input.characterId);
      const placement = findInventoryPlacement(
        {
          items: inventory.map((entry) => ({
            itemId: entry.id,
            templateId: entry.templateId,
            quantity: entry.quantity,
            slotIndex: entry.slotIndex ?? 0,
          })),
          templateId: input.templateId,
          quantity: input.quantity,
          capacity: INVENTORY_CAPACITY,
        },
        this.content.items,
      );
      if (placement === null) {
        throw new AssetError('INVENTORY_FULL');
      }

      if (placement.kind === 'merge') {
        await tx
          .update(itemInstances)
          .set({
            quantity: sql`${itemInstances.quantity} + ${input.quantity}`,
            version: sql`${itemInstances.version} + 1`,
            updatedAt: now,
          })
          .where(eq(itemInstances.id, placement.targetItemId));
      } else {
        await tx.insert(itemInstances).values({
          templateId: input.templateId,
          characterId: input.characterId,
          container: 'inventory',
          slotIndex: placement.slotIndex,
          quantity: input.quantity,
          createdAt: now,
          updatedAt: now,
        });
      }

      if (goldBalanceAfter !== null) {
        await tx.insert(currencyLedger).values({
          characterId: input.characterId,
          currencyType: 'gold',
          delta: -totalCost,
          balanceAfter: goldBalanceAfter,
          reason: 'shop_purchase',
          referenceId: `${input.merchantId}:${input.templateId}`,
          // Include the kind: asset_commands claims are kind-scoped, so the same
          // commandId must also produce distinct ledger keys for buy and sell.
          idempotencyKey: `shop_buy:${input.characterId}:${input.commandId}:gold`,
          createdAt: now,
        });
      }

      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        deduplicated: false,
        purchased: {
          templateId: input.templateId,
          quantity: input.quantity,
          unitPrice,
          totalCost,
          currency,
        },
      };
    });
  }

  async sell(input: SellInput): Promise<ShopSellOutcome> {
    const now = this.now();
    return this.db.transaction(async (tx) => {
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }

      const inserted = await this.claimCommand(tx, input.characterId, 'shop_sell', input.commandId);
      if (!inserted) {
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return {
          snapshot: current.snapshot,
          stats: current.stats,
          deduplicated: true,
          sold: null,
        };
      }

      const [item] = await tx
        .select()
        .from(itemInstances)
        .where(eq(itemInstances.id, input.itemId))
        .for('update');
      if (
        item === undefined ||
        item.characterId !== input.characterId ||
        item.container !== 'inventory'
      ) {
        throw new AssetError('ITEM_NOT_FOUND');
      }

      const definition = requireItem(item.templateId, this.content.items);
      const unitPrice = itemSellPrice(definition);
      if (unitPrice <= 0) {
        throw new AssetError('CANNOT_SELL');
      }
      if (!isShopQuantityAllowed(definition, input.quantity) || input.quantity > item.quantity) {
        throw new AssetError('INVALID_QUANTITY');
      }

      const totalValue = saleValue(definition, input.quantity);
      if (input.quantity === item.quantity) {
        await tx.delete(itemInstances).where(eq(itemInstances.id, item.id));
      } else {
        await tx
          .update(itemInstances)
          .set({
            quantity: sql`${itemInstances.quantity} - ${input.quantity}`,
            version: sql`${itemInstances.version} + 1`,
            updatedAt: now,
          })
          .where(eq(itemInstances.id, item.id));
      }

      const [wallet] = await tx
        .insert(wallets)
        .values({
          characterId: input.characterId,
          balance: totalValue,
          version: 1,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: wallets.characterId,
          set: {
            balance: sql`${wallets.balance} + ${totalValue}`,
            version: sql`${wallets.version} + 1`,
            updatedAt: now,
          },
        })
        .returning({ balance: wallets.balance });
      if (wallet === undefined) {
        throw new AssetError('SERVICE_UNAVAILABLE');
      }

      await tx.insert(currencyLedger).values({
        characterId: input.characterId,
        currencyType: 'gold',
        delta: totalValue,
        balanceAfter: wallet.balance,
        reason: 'shop_sale',
        referenceId: `${input.merchantId}:${item.id}`,
        idempotencyKey: `shop_sell:${input.characterId}:${input.commandId}:gold`,
        createdAt: now,
      });

      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        deduplicated: false,
        sold: {
          itemId: item.id,
          templateId: item.templateId,
          quantity: input.quantity,
          unitPrice,
          totalValue,
        },
      };
    });
  }

  /**
   * Settles one face-to-face trade atomically (ADR-050). Both character rows
   * are locked in UUID order before anything else, so two crossed trades cannot
   * deadlock; every offered row, wallet and ledger entry then changes inside
   * the same transaction. The room has already verified ownership in memory,
   * but this transaction re-checks everything against PostgreSQL because the
   * offer is only a client-observed intention.
   */
  async settleTrade(input: TradeSettlementInput): Promise<TradeSettlementOutcome> {
    const now = this.now();
    const [left, right] = [...input.sides].sort((a, b) =>
      a.characterId < b.characterId ? -1 : a.characterId > b.characterId ? 1 : 0,
    ) as [TradeSettlementSide, TradeSettlementSide];
    if (left.characterId === right.characterId) {
      throw new AssetError('TRADE_SELF');
    }
    for (const side of [left, right]) {
      if (
        side.items.length > TRADE_MAX_ITEM_STACKS ||
        !Number.isSafeInteger(side.gold) ||
        side.gold < 0 ||
        side.gold > TRADE_MAX_GOLD
      ) {
        throw new AssetError('INVALID_QUANTITY');
      }
      if (new Set(side.items.map((entry) => entry.itemId)).size !== side.items.length) {
        throw new AssetError('TRADE_ITEM_UNAVAILABLE');
      }
    }

    return this.db.transaction(async (tx) => {
      const lockedCharacters = await tx
        .select({ id: characters.id })
        .from(characters)
        .where(inArray(characters.id, [left.characterId, right.characterId]))
        .orderBy(asc(characters.id))
        .for('update');
      if (lockedCharacters.length !== 2) {
        throw new AssetError('INVALID_SESSION');
      }

      const leftClaimed = await this.claimCommand(
        tx,
        left.characterId,
        'trade_settle',
        input.tradeId,
      );
      const rightClaimed = await this.claimCommand(
        tx,
        right.characterId,
        'trade_settle',
        input.tradeId,
      );
      if (leftClaimed !== rightClaimed) {
        throw new AssetError('SERVICE_UNAVAILABLE');
      }
      if (!leftClaimed) {
        const leftAssets = await this.loadAssetsWithin(tx, left.characterId);
        const rightAssets = await this.loadAssetsWithin(tx, right.characterId);
        return {
          deduplicated: true,
          sides: [
            {
              characterId: left.characterId,
              snapshot: leftAssets.snapshot,
              stats: leftAssets.stats,
            },
            {
              characterId: right.characterId,
              snapshot: rightAssets.snapshot,
              stats: rightAssets.stats,
            },
          ],
        };
      }

      const itemIds = [...left.items, ...right.items].map((entry) => entry.itemId);
      const itemRows =
        itemIds.length === 0
          ? []
          : await tx
              .select()
              .from(itemInstances)
              .where(inArray(itemInstances.id, itemIds))
              .orderBy(asc(itemInstances.id))
              .for('update');
      const itemById = new Map(itemRows.map((row) => [row.id, row]));
      for (const side of [left, right]) {
        for (const entry of side.items) {
          const row = itemById.get(entry.itemId);
          const definition = row === undefined ? undefined : this.content.items[row.templateId];
          if (
            row === undefined ||
            definition === undefined ||
            row.characterId !== side.characterId ||
            row.container !== 'inventory' ||
            row.quantity !== entry.quantity ||
            !isTradeableItem(definition)
          ) {
            throw new AssetError('TRADE_ITEM_UNAVAILABLE');
          }
        }
      }

      const walletRows = await tx
        .select()
        .from(wallets)
        .where(inArray(wallets.characterId, [left.characterId, right.characterId]))
        .orderBy(asc(wallets.characterId))
        .for('update');
      const walletByCharacter = new Map(walletRows.map((row) => [row.characterId, row]));
      for (const side of [left, right]) {
        const balance = walletByCharacter.get(side.characterId)?.balance ?? 0;
        if (side.gold > balance) {
          throw new AssetError('INSUFFICIENT_GOLD');
        }
      }

      // Simulate the receiver's inventory after its own offers leave, then plan
      // each incoming stack against those slots. The real rows are parked in
      // the next step, so a swap never needs two rows in one slot.
      const leftInventory = await listInventoryItems(tx, left.characterId);
      const rightInventory = await listInventoryItems(tx, right.characterId);
      const leftOffered = new Set(left.items.map((entry) => entry.itemId));
      const rightOffered = new Set(right.items.map((entry) => entry.itemId));
      type SimulatedStack = {
        itemId: string;
        templateId: string;
        quantity: number;
        slotIndex: number;
      };
      const leftState: SimulatedStack[] = leftInventory
        .filter((row) => !leftOffered.has(row.id))
        .map((row) => ({
          itemId: row.id,
          templateId: row.templateId,
          quantity: row.quantity,
          slotIndex: row.slotIndex ?? 0,
        }));
      const rightState: SimulatedStack[] = rightInventory
        .filter((row) => !rightOffered.has(row.id))
        .map((row) => ({
          itemId: row.id,
          templateId: row.templateId,
          quantity: row.quantity,
          slotIndex: row.slotIndex ?? 0,
        }));

      type PlacementPlan = {
        source: ItemInstance;
        toCharacterId: string;
        placement: ReturnType<typeof findInventoryPlacement>;
      };
      const plans: PlacementPlan[] = [];
      const planIncoming = (
        offeredIds: readonly string[],
        toCharacterId: string,
        state: SimulatedStack[],
      ): void => {
        const offeredRows = offeredIds
          .map((itemId) => itemById.get(itemId))
          .filter((row): row is ItemInstance => row !== undefined)
          .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        for (const row of offeredRows) {
          const placement = findInventoryPlacement(
            {
              items: state,
              templateId: row.templateId,
              quantity: row.quantity,
              capacity: INVENTORY_CAPACITY,
            },
            this.content.items,
          );
          if (placement === null) {
            throw new AssetError('INVENTORY_FULL');
          }
          if (placement.kind === 'merge') {
            const target = state.find((entry) => entry.itemId === placement.targetItemId);
            if (target === undefined) {
              throw new AssetError('SERVICE_UNAVAILABLE');
            }
            target.quantity = placement.resultingQuantity;
          } else {
            state.push({
              itemId: row.id,
              templateId: row.templateId,
              quantity: row.quantity,
              slotIndex: placement.slotIndex,
            });
          }
          plans.push({ source: row, toCharacterId, placement });
        }
      };
      planIncoming(
        left.items.map((entry) => entry.itemId),
        right.characterId,
        rightState,
      );
      planIncoming(
        right.items.map((entry) => entry.itemId),
        left.characterId,
        leftState,
      );

      const moves: {
        source: ItemInstance;
        toCharacterId: string;
        slotIndex: number;
      }[] = [];
      const merges: { source: ItemInstance; targetItemId: string }[] = [];
      for (const plan of plans) {
        if (plan.placement === null) {
          throw new AssetError('SERVICE_UNAVAILABLE');
        }
        if (plan.placement.kind === 'merge') {
          merges.push({ source: plan.source, targetItemId: plan.placement.targetItemId });
        } else {
          moves.push({
            source: plan.source,
            toCharacterId: plan.toCharacterId,
            slotIndex: plan.placement.slotIndex,
          });
        }
      }

      // A swap can make two rows want each other's slot. Park every moving row
      // under its new owner with a unique negative slot first, consume merged
      // stacks next, then assign the real slots. Item ids survive the move, so
      // drop/audit rows that reference an instance stay valid.
      for (const [index, move] of moves.entries()) {
        await tx
          .update(itemInstances)
          .set({
            characterId: move.toCharacterId,
            slotIndex: -(index + 1),
            version: sql`${itemInstances.version} + 1`,
            updatedAt: now,
          })
          .where(eq(itemInstances.id, move.source.id));
      }
      for (const merge of merges) {
        await tx.delete(itemInstances).where(eq(itemInstances.id, merge.source.id));
        await tx
          .update(itemInstances)
          .set({
            quantity: sql`${itemInstances.quantity} + ${merge.source.quantity}`,
            version: sql`${itemInstances.version} + 1`,
            updatedAt: now,
          })
          .where(eq(itemInstances.id, merge.targetItemId));
      }
      for (const move of moves) {
        await tx
          .update(itemInstances)
          .set({
            slotIndex: move.slotIndex,
            version: sql`${itemInstances.version} + 1`,
            updatedAt: now,
          })
          .where(eq(itemInstances.id, move.source.id));
      }

      const walletDeltas: [TradeSettlementSide, number][] = [
        [left, right.gold - left.gold],
        [right, left.gold - right.gold],
      ];
      for (const [side, delta] of walletDeltas) {
        if (delta === 0) {
          continue;
        }
        const wallet = walletByCharacter.get(side.characterId);
        const balanceAfter = (wallet?.balance ?? 0) + delta;
        if (balanceAfter < 0) {
          throw new AssetError('INSUFFICIENT_GOLD');
        }
        if (wallet === undefined) {
          await tx.insert(wallets).values({
            characterId: side.characterId,
            balance: balanceAfter,
            version: 1,
            updatedAt: now,
          });
        } else {
          await tx
            .update(wallets)
            .set({
              balance: balanceAfter,
              version: sql`${wallets.version} + 1`,
              updatedAt: now,
            })
            .where(eq(wallets.characterId, side.characterId));
        }
        await tx.insert(currencyLedger).values({
          characterId: side.characterId,
          currencyType: 'gold',
          delta,
          balanceAfter,
          reason: 'trade_settle',
          referenceId: input.tradeId,
          idempotencyKey: `trade_settle:${side.characterId}:${input.tradeId}:gold`,
          createdAt: now,
        });
      }

      const leftAssets = await this.loadAssetsWithin(tx, left.characterId);
      const rightAssets = await this.loadAssetsWithin(tx, right.characterId);
      return {
        deduplicated: false,
        sides: [
          {
            characterId: left.characterId,
            snapshot: leftAssets.snapshot,
            stats: leftAssets.stats,
          },
          {
            characterId: right.characterId,
            snapshot: rightAssets.snapshot,
            stats: rightAssets.stats,
          },
        ],
      };
    });
  }

  /**
   * Lists one whole stack at the auction house (ADR-061). The item leaves the
   * bag for the `auction` container, the listing fee is a gold sink, and the
   * listing row keeps an item snapshot so history survives a merged stack.
   */
  async createAuctionListing(input: AuctionListInput): Promise<AuctionListOutcome> {
    const now = this.now();
    const rule = this.content.rules?.auction;
    if (rule === undefined) {
      throw new AssetError('AUCTION_UNAVAILABLE');
    }
    if (!Number.isInteger(input.price) || input.price < 1 || input.price > AUCTION_MAX_PRICE) {
      throw new AssetError('AUCTION_PRICE_INVALID');
    }
    const fee = auctionListingFee(input.price, rule.listingFeePermille, rule.minListingFee);
    // A listing that costs at least its own price can only destroy value.
    if (fee >= input.price) {
      throw new AssetError('AUCTION_PRICE_INVALID');
    }
    return this.db.transaction(async (tx) => {
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }
      const claimed = await this.claimCommand(
        tx,
        input.characterId,
        'auction_list',
        input.commandId,
      );
      if (!claimed) {
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return {
          snapshot: current.snapshot,
          stats: current.stats,
          deduplicated: true,
          listingId: null,
          fee: 0,
        };
      }

      const [item] = await tx
        .select()
        .from(itemInstances)
        .where(eq(itemInstances.id, input.itemId))
        .for('update');
      const definition = item === undefined ? undefined : this.content.items[item.templateId];
      if (
        item === undefined ||
        definition === undefined ||
        item.characterId !== input.characterId ||
        item.container !== 'inventory' ||
        !isTradeableItem(definition)
      ) {
        throw new AssetError('AUCTION_ITEM_UNAVAILABLE');
      }

      const [listed] = await tx
        .select({ value: count() })
        .from(auctionListings)
        .where(
          and(
            eq(auctionListings.realmId, input.realmId),
            eq(auctionListings.sellerCharacterId, input.characterId),
            inArray(auctionListings.status, ['active', 'expired']),
            isNull(auctionListings.claimedAt),
          ),
        );
      if ((listed?.value ?? 0) >= rule.maxListingsPerCharacter) {
        throw new AssetError('AUCTION_LIMIT_REACHED');
      }

      const [wallet] = await tx
        .update(wallets)
        .set({
          balance: sql`${wallets.balance} - ${fee}`,
          version: sql`${wallets.version} + 1`,
          updatedAt: now,
        })
        .where(and(eq(wallets.characterId, input.characterId), gte(wallets.balance, fee)))
        .returning({ balance: wallets.balance });
      if (wallet === undefined) {
        throw new AssetError('INSUFFICIENT_GOLD');
      }

      const expiresAt = new Date(now.getTime() + rule.durationHours * 3_600_000);
      const [listing] = await tx
        .insert(auctionListings)
        .values({
          realmId: input.realmId,
          sellerCharacterId: input.characterId,
          itemInstanceId: item.id,
          itemTemplateId: item.templateId,
          itemQuantity: item.quantity,
          itemEnhancementLevel: item.enhancementLevel,
          price: input.price,
          status: 'active',
          expiresAt,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: auctionListings.id });
      if (listing === undefined) {
        throw new AssetError('SERVICE_UNAVAILABLE');
      }

      await tx
        .update(itemInstances)
        .set({
          container: 'auction',
          slotIndex: null,
          version: sql`${itemInstances.version} + 1`,
          updatedAt: now,
        })
        .where(eq(itemInstances.id, item.id));

      await tx.insert(currencyLedger).values({
        characterId: input.characterId,
        currencyType: 'gold',
        delta: -fee,
        balanceAfter: wallet.balance,
        reason: 'auction_fee',
        referenceId: listing.id,
        idempotencyKey: `auction_fee:${input.characterId}:${input.commandId}:gold`,
        createdAt: now,
      });

      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        deduplicated: false,
        listingId: listing.id,
        fee,
      };
    });
  }

  /**
   * Buys one active listing. Both character rows are locked in UUID order
   * before the listing row, so a crossed purchase cannot deadlock. The buyer
   * pays the full price, the seller receives the proceeds after the house tax,
   * and the item moves in the same transaction (ADR-061).
   */
  async buyAuctionListing(input: AuctionBuyInput): Promise<AuctionBuyOutcome> {
    const now = this.now();
    const rule = this.content.rules?.auction;
    if (rule === undefined) {
      throw new AssetError('AUCTION_UNAVAILABLE');
    }
    return this.db.transaction(async (tx) => {
      // Read the seller before locking so both character rows can be locked in
      // UUID order. Status and self-purchase are checked after the idempotency
      // claim: a replay of a completed purchase must return `deduplicated` even
      // though the listing it bought is now sold.
      const [preview] = await tx
        .select({ sellerCharacterId: auctionListings.sellerCharacterId })
        .from(auctionListings)
        .where(eq(auctionListings.id, input.listingId))
        .limit(1);
      if (preview === undefined) {
        throw new AssetError('AUCTION_LISTING_UNAVAILABLE');
      }
      if (preview.sellerCharacterId === input.characterId) {
        throw new AssetError('AUCTION_SELF_PURCHASE');
      }
      const previewBid = await this.activeAuctionBid(tx, input.listingId);
      const lockIds = uniqueSorted([
        input.characterId,
        preview.sellerCharacterId,
        ...(previewBid === undefined ? [] : [previewBid.bidderCharacterId]),
      ]);
      const locked = await tx
        .select({ id: characters.id })
        .from(characters)
        .where(inArray(characters.id, lockIds))
        .orderBy(asc(characters.id))
        .for('update');
      if (locked.length !== lockIds.length) {
        throw new AssetError('INVALID_SESSION');
      }
      const claimed = await this.claimCommand(
        tx,
        input.characterId,
        'auction_buy',
        input.commandId,
      );
      if (!claimed) {
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return {
          snapshot: current.snapshot,
          stats: current.stats,
          deduplicated: true,
          sale: null,
          sellerSnapshot: null,
          refund: null,
        };
      }

      const [listing] = await tx
        .select()
        .from(auctionListings)
        .where(eq(auctionListings.id, input.listingId))
        .for('update');
      if (
        listing === undefined ||
        listing.realmId !== input.realmId ||
        listing.status !== 'active' ||
        listing.expiresAt.getTime() <= now.getTime()
      ) {
        throw new AssetError('AUCTION_LISTING_UNAVAILABLE');
      }
      if (listing.sellerCharacterId === input.characterId) {
        throw new AssetError('AUCTION_SELF_PURCHASE');
      }
      if (listing.itemInstanceId === null) {
        throw new AssetError('AUCTION_LISTING_UNAVAILABLE');
      }
      const [item] = await tx
        .select()
        .from(itemInstances)
        .where(eq(itemInstances.id, listing.itemInstanceId))
        .for('update');
      const definition =
        item === undefined ? undefined : this.content.items[listing.itemTemplateId];
      if (
        item === undefined ||
        definition === undefined ||
        item.characterId !== listing.sellerCharacterId ||
        item.container !== 'auction' ||
        item.templateId !== listing.itemTemplateId ||
        item.quantity !== listing.itemQuantity
      ) {
        throw new AssetError('AUCTION_LISTING_UNAVAILABLE');
      }

      const [buyerWallet] = await tx
        .update(wallets)
        .set({
          balance: sql`${wallets.balance} - ${listing.price}`,
          version: sql`${wallets.version} + 1`,
          updatedAt: now,
        })
        .where(and(eq(wallets.characterId, input.characterId), gte(wallets.balance, listing.price)))
        .returning({ balance: wallets.balance });
      if (buyerWallet === undefined) {
        throw new AssetError('INSUFFICIENT_GOLD');
      }

      const tax = auctionTax(listing.price, rule.taxPermille);
      const proceeds = listing.price - tax;
      const [sellerWallet] = await tx
        .insert(wallets)
        .values({
          characterId: listing.sellerCharacterId,
          balance: proceeds,
          version: 1,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: wallets.characterId,
          set: {
            balance: sql`${wallets.balance} + ${proceeds}`,
            version: sql`${wallets.version} + 1`,
            updatedAt: now,
          },
        })
        .returning({ balance: wallets.balance });
      if (sellerWallet === undefined) {
        throw new AssetError('SERVICE_UNAVAILABLE');
      }

      await tx.insert(currencyLedger).values({
        characterId: input.characterId,
        currencyType: 'gold',
        delta: -listing.price,
        balanceAfter: buyerWallet.balance,
        reason: 'auction_purchase',
        referenceId: listing.id,
        idempotencyKey: `auction_buy:${input.characterId}:${input.commandId}:gold`,
        createdAt: now,
      });
      await tx.insert(currencyLedger).values({
        characterId: listing.sellerCharacterId,
        currencyType: 'gold',
        delta: proceeds,
        balanceAfter: sellerWallet.balance,
        reason: 'auction_sale',
        referenceId: listing.id,
        // The listing can sell at most once; the listing id is the stable key
        // even though the seller did not submit this command.
        idempotencyKey: `auction_sale:${listing.id}:gold`,
        createdAt: now,
      });

      await this.placeAuctionItemInBag(tx, input.characterId, item, now);

      await tx
        .update(auctionListings)
        .set({
          status: 'sold',
          buyerCharacterId: input.characterId,
          tax,
          proceeds,
          soldAt: now,
          updatedAt: now,
        })
        .where(eq(auctionListings.id, listing.id));

      // A buyout ends the bidding: the highest bidder gets the escrowed gold
      // back in this same transaction (ADR-064). Refunding after the buyer and
      // seller wallet writes means a bidder who is also the buyer sees the
      // final balance, not a mid-transaction one.
      const refund = await this.refundActiveAuctionBid(tx, {
        listingId: listing.id,
        nextStatus: 'outbid',
        lockedCharacterIds: lockIds,
        now,
      });

      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      const sellerLoaded = await this.loadAssetsWithin(tx, listing.sellerCharacterId);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        deduplicated: false,
        sale: {
          sellerId: listing.sellerCharacterId,
          itemName: definition.name,
          quantity: item.quantity,
          price: listing.price,
          tax,
          proceeds,
        },
        sellerSnapshot: sellerLoaded.snapshot,
        refund,
      };
    });
  }

  /**
   * Places a bid below the buyout price (ADR-064). The gold leaves the wallet
   * at bid time and stays in escrow; the previous highest bid is refunded in
   * the same transaction, so a bid is never lost between accounts. Buying out,
   * cancelling or letting the listing expire always returns the escrow.
   */
  async bidAuctionListing(input: AuctionBidInput): Promise<AuctionBidOutcome> {
    const now = this.now();
    const rule = this.content.rules?.auction;
    if (rule === undefined) {
      throw new AssetError('AUCTION_UNAVAILABLE');
    }
    if (
      !Number.isInteger(input.amount) ||
      input.amount < AUCTION_MIN_BID ||
      input.amount > AUCTION_MAX_PRICE
    ) {
      throw new AssetError('AUCTION_PRICE_INVALID');
    }
    return this.db.transaction(async (tx) => {
      // Read the seller and the standing bid before locking so every touched
      // character row can be locked in UUID order, matching the buyout path.
      const [preview] = await tx
        .select({ sellerCharacterId: auctionListings.sellerCharacterId })
        .from(auctionListings)
        .where(eq(auctionListings.id, input.listingId))
        .limit(1);
      if (preview === undefined) {
        throw new AssetError('AUCTION_LISTING_UNAVAILABLE');
      }
      if (preview.sellerCharacterId === input.characterId) {
        throw new AssetError('AUCTION_BID_SELF');
      }
      // No rejection before the idempotency claim: a retried command must come
      // back as `deduplicated`, not as "you are already the highest bidder".
      const previewBid = await this.activeAuctionBid(tx, input.listingId);
      const lockIds = uniqueSorted([
        input.characterId,
        preview.sellerCharacterId,
        ...(previewBid === undefined ? [] : [previewBid.bidderCharacterId]),
      ]);
      const locked = await tx
        .select({ id: characters.id })
        .from(characters)
        .where(inArray(characters.id, lockIds))
        .orderBy(asc(characters.id))
        .for('update');
      if (locked.length !== lockIds.length) {
        throw new AssetError('INVALID_SESSION');
      }
      const claimed = await this.claimCommand(
        tx,
        input.characterId,
        'auction_bid',
        input.commandId,
      );
      if (!claimed) {
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return {
          snapshot: current.snapshot,
          stats: current.stats,
          deduplicated: true,
          bid: null,
          sellerId: null,
          refund: null,
        };
      }

      const [listing] = await tx
        .select()
        .from(auctionListings)
        .where(eq(auctionListings.id, input.listingId))
        .for('update');
      if (
        listing === undefined ||
        listing.realmId !== input.realmId ||
        listing.status !== 'active' ||
        listing.expiresAt.getTime() <= now.getTime()
      ) {
        throw new AssetError('AUCTION_LISTING_UNAVAILABLE');
      }
      if (listing.sellerCharacterId === input.characterId) {
        throw new AssetError('AUCTION_BID_SELF');
      }

      const activeBid = await this.activeAuctionBid(tx, listing.id, true);
      if (activeBid !== undefined && !lockIds.includes(activeBid.bidderCharacterId)) {
        // The standing bid changed between the preview and the listing lock;
        // the player's panel is stale, so ask them to refresh.
        throw new AssetError('AUCTION_LISTING_UNAVAILABLE');
      }
      if (activeBid?.bidderCharacterId === input.characterId) {
        throw new AssetError('AUCTION_BID_ALREADY_HIGHEST');
      }
      const minimumBid =
        activeBid === undefined ? AUCTION_MIN_BID : activeBid.amount + AUCTION_MIN_BID_INCREMENT;
      if (input.amount < minimumBid) {
        throw new AssetError('AUCTION_BID_TOO_LOW');
      }
      if (input.amount >= listing.price) {
        throw new AssetError('AUCTION_BID_ABOVE_PRICE');
      }

      const [wallet] = await tx
        .update(wallets)
        .set({
          balance: sql`${wallets.balance} - ${input.amount}`,
          version: sql`${wallets.version} + 1`,
          updatedAt: now,
        })
        .where(and(eq(wallets.characterId, input.characterId), gte(wallets.balance, input.amount)))
        .returning({ balance: wallets.balance });
      if (wallet === undefined) {
        throw new AssetError('INSUFFICIENT_GOLD');
      }

      // The partial unique index allows one active bid per listing, so the
      // displaced bid must leave that state before the new row is inserted.
      let refund: AuctionRefundNotice | null = null;
      if (activeBid !== undefined) {
        await tx
          .update(auctionBids)
          .set({ status: 'outbid', updatedAt: now })
          .where(eq(auctionBids.id, activeBid.id));
        await this.creditGoldWithin(tx, {
          characterId: activeBid.bidderCharacterId,
          amount: activeBid.amount,
          reason: 'auction_bid_refund',
          referenceId: listing.id,
          idempotencyKey: `auction_bid_refund:${activeBid.id}:gold`,
          now,
        });
        const previous = await this.loadAssetsWithin(tx, activeBid.bidderCharacterId);
        refund = {
          characterId: activeBid.bidderCharacterId,
          amount: activeBid.amount,
          listingId: listing.id,
          snapshot: previous.snapshot,
        };
      }

      const [bid] = await tx
        .insert(auctionBids)
        .values({
          listingId: listing.id,
          bidderCharacterId: input.characterId,
          amount: input.amount,
          status: 'active',
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: auctionBids.id });
      if (bid === undefined) {
        throw new AssetError('SERVICE_UNAVAILABLE');
      }
      await tx.insert(currencyLedger).values({
        characterId: input.characterId,
        currencyType: 'gold',
        delta: -input.amount,
        balanceAfter: wallet.balance,
        reason: 'auction_bid',
        referenceId: listing.id,
        idempotencyKey: `auction_bid:${bid.id}:gold`,
        createdAt: now,
      });

      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        deduplicated: false,
        bid: { listingId: listing.id, amount: input.amount },
        sellerId: listing.sellerCharacterId,
        refund,
      };
    });
  }

  /** Cancels an active (or already expired) listing and returns the item. */
  async cancelAuctionListing(input: AuctionReturnInput): Promise<AuctionReturnOutcome> {
    return this.returnAuctionListing(input, 'auction_cancel', false);
  }

  /** Claims an expired listing's item; active listings must be cancelled. */
  async claimAuctionListing(input: AuctionReturnInput): Promise<AuctionReturnOutcome> {
    return this.returnAuctionListing(input, 'auction_claim', true);
  }

  /**
   * Shared return path for cancel and claim. The listing row and the escrowed
   * item are locked before the bag is touched; a full bag rolls everything back
   * so the listing keeps its item.
   */
  private async returnAuctionListing(
    input: AuctionReturnInput,
    kind: 'auction_cancel' | 'auction_claim',
    requiresExpiry: boolean,
  ): Promise<AuctionReturnOutcome> {
    const now = this.now();
    return this.db.transaction(async (tx) => {
      // The seller and a standing bidder (when one exists) are locked in UUID
      // order before the listing, so cancelling under a bid cannot deadlock.
      const previewBid = await this.activeAuctionBid(tx, input.listingId);
      const lockIds = uniqueSorted([
        input.characterId,
        ...(previewBid === undefined ? [] : [previewBid.bidderCharacterId]),
      ]);
      const locked = await tx
        .select({ id: characters.id })
        .from(characters)
        .where(inArray(characters.id, lockIds))
        .orderBy(asc(characters.id))
        .for('update');
      if (locked.length !== lockIds.length) {
        throw new AssetError('INVALID_SESSION');
      }
      const claimed = await this.claimCommand(tx, input.characterId, kind, input.commandId);
      if (!claimed) {
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return {
          snapshot: current.snapshot,
          stats: current.stats,
          deduplicated: true,
          returned: null,
          refund: null,
        };
      }

      const [listing] = await tx
        .select()
        .from(auctionListings)
        .where(eq(auctionListings.id, input.listingId))
        .for('update');
      if (
        listing === undefined ||
        listing.realmId !== input.realmId ||
        listing.sellerCharacterId !== input.characterId ||
        listing.claimedAt !== null ||
        listing.status === 'sold' ||
        listing.status === 'cancelled'
      ) {
        throw new AssetError('AUCTION_LISTING_UNAVAILABLE');
      }
      const expired = listing.status === 'expired' || listing.expiresAt.getTime() <= now.getTime();
      if (requiresExpiry && !expired) {
        throw new AssetError('AUCTION_LISTING_UNAVAILABLE');
      }
      const activeBid = await this.activeAuctionBid(tx, listing.id, true);
      if (activeBid !== undefined && !lockIds.includes(activeBid.bidderCharacterId)) {
        throw new AssetError('AUCTION_LISTING_UNAVAILABLE');
      }
      // An expired listing under a standing bid belongs to the settlement path:
      // the winner takes the item and the seller is paid from escrow.
      if (requiresExpiry && activeBid !== undefined) {
        throw new AssetError('AUCTION_LISTING_UNAVAILABLE');
      }
      if (listing.itemInstanceId === null) {
        throw new AssetError('AUCTION_LISTING_UNAVAILABLE');
      }
      const [item] = await tx
        .select()
        .from(itemInstances)
        .where(eq(itemInstances.id, listing.itemInstanceId))
        .for('update');
      if (
        item === undefined ||
        item.characterId !== input.characterId ||
        item.container !== 'auction'
      ) {
        throw new AssetError('AUCTION_LISTING_UNAVAILABLE');
      }

      await this.placeAuctionItemInBag(tx, input.characterId, item, now);

      await tx
        .update(auctionListings)
        .set({
          status: expired ? 'expired' : 'cancelled',
          claimedAt: now,
          updatedAt: now,
        })
        .where(eq(auctionListings.id, listing.id));

      const refund =
        kind === 'auction_cancel'
          ? await this.refundActiveAuctionBid(tx, {
              listingId: listing.id,
              nextStatus: 'cancelled',
              lockedCharacterIds: lockIds,
              now,
            })
          : null;

      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        deduplicated: false,
        returned: {
          listingId: listing.id,
          templateId: item.templateId,
          quantity: item.quantity,
        },
        refund,
      };
    });
  }

  /** Moves one escrowed item row into a character's bag, merging if possible. */
  private async placeAuctionItemInBag(
    tx: DbExecutor,
    characterId: string,
    item: ItemInstance,
    now: Date,
  ): Promise<void> {
    const inventory = await listInventoryItems(tx, characterId);
    const placement = findInventoryPlacement(
      {
        items: inventory.map((entry) => ({
          itemId: entry.id,
          templateId: entry.templateId,
          quantity: entry.quantity,
          slotIndex: entry.slotIndex ?? 0,
        })),
        templateId: item.templateId,
        quantity: item.quantity,
        capacity: INVENTORY_CAPACITY,
      },
      this.content.items,
    );
    if (placement === null) {
      throw new AssetError('INVENTORY_FULL');
    }
    if (placement.kind === 'merge') {
      await tx
        .update(itemInstances)
        .set({
          quantity: sql`${itemInstances.quantity} + ${item.quantity}`,
          version: sql`${itemInstances.version} + 1`,
          updatedAt: now,
        })
        .where(eq(itemInstances.id, placement.targetItemId));
      await tx.delete(itemInstances).where(eq(itemInstances.id, item.id));
      return;
    }
    await tx
      .update(itemInstances)
      .set({
        characterId,
        container: 'inventory',
        slotIndex: placement.slotIndex,
        version: sql`${itemInstances.version} + 1`,
        updatedAt: now,
      })
      .where(eq(itemInstances.id, item.id));
  }

  /**
   * Settles one due listing (ADR-064). Without bids the item returns to the
   * seller's mailbox, as before. With a standing bid the winner receives the
   * item by mail and the seller receives the tax-free proceeds as mail gold,
   * so settlement needs no wallet write and cannot half-pay anyone: both
   * messages and the listing's terminal state commit together.
   *
   * Returns null when the listing is not due, already settled or broken; a
   * broken row is left untouched for repair instead of silently dropping the
   * item. The listing row lock plus `source_listing_id` uniqueness make the
   * call safe to run from a browse, a mailbox open and the background sweep.
   */
  async settleAuctionListing(listingId: string): Promise<AuctionSettlementOutcome | null> {
    const now = this.now();
    const rule = this.content.rules?.auction;
    if (rule === undefined) {
      return null;
    }
    return this.db.transaction(async (tx) => {
      const [listing] = await tx
        .select()
        .from(auctionListings)
        .where(eq(auctionListings.id, listingId))
        .for('update');
      if (
        listing === undefined ||
        listing.status !== 'active' ||
        listing.expiresAt.getTime() > now.getTime()
      ) {
        return null;
      }
      const bid = await this.activeAuctionBid(tx, listing.id, true);
      const itemInstanceId = listing.itemInstanceId;
      const [item] =
        itemInstanceId === null
          ? []
          : await tx
              .select()
              .from(itemInstances)
              .where(eq(itemInstances.id, itemInstanceId))
              .for('update');
      if (
        item === undefined ||
        item.characterId !== listing.sellerCharacterId ||
        item.container !== 'auction' ||
        item.templateId !== listing.itemTemplateId
      ) {
        return null;
      }
      const definition = this.content.items[listing.itemTemplateId];
      const itemName = definition?.name ?? listing.itemTemplateId;
      const [existingMail] = await tx
        .select({ id: mailMessages.id })
        .from(mailMessages)
        .where(eq(mailMessages.sourceListingId, listing.id))
        .limit(1);

      if (bid === undefined) {
        if (existingMail === undefined) {
          const [mail] = await tx
            .insert(mailMessages)
            .values({
              recipientCharacterId: listing.sellerCharacterId,
              sender: 'auction',
              senderName: '拍卖行',
              subject: `上架物品到期：${itemName} ×${String(item.quantity)}`,
              body: '你上架的物品未在期限内售出，已由拍卖行寄回。请到主城邮箱领取。',
              gold: 0,
              sourceListingId: listing.id,
              createdAt: now,
              updatedAt: now,
            })
            .returning({ id: mailMessages.id });
          if (mail === undefined) {
            throw new AssetError('SERVICE_UNAVAILABLE');
          }
          await tx.insert(mailAttachments).values({
            mailMessageId: mail.id,
            itemInstanceId: item.id,
            position: 0,
          });
          await tx
            .update(itemInstances)
            .set({
              container: 'mail',
              slotIndex: null,
              version: sql`${itemInstances.version} + 1`,
              updatedAt: now,
            })
            .where(eq(itemInstances.id, item.id));
        }
        await tx
          .update(auctionListings)
          .set({ status: 'expired', claimedAt: now, updatedAt: now })
          .where(eq(auctionListings.id, listing.id));
        return {
          listingId: listing.id,
          kind: 'returned',
          sellerId: listing.sellerCharacterId,
          winnerId: null,
          itemName,
          quantity: item.quantity,
          amount: 0,
          tax: 0,
          proceeds: 0,
        };
      }

      const tax = auctionTax(bid.amount, rule.taxPermille);
      const proceeds = bid.amount - tax;
      if (existingMail === undefined) {
        const [winnerMail] = await tx
          .insert(mailMessages)
          .values({
            recipientCharacterId: bid.bidderCharacterId,
            sender: 'auction',
            senderName: '拍卖行',
            subject: `你拍得的物品：${itemName} ×${String(item.quantity)}`,
            body: `你在拍卖行以 ${String(bid.amount)} 金币拍得这件物品，金币已从出价时扣除。物品已寄到邮箱，请到主城邮箱领取。`,
            gold: 0,
            sourceListingId: listing.id,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: mailMessages.id });
        if (winnerMail === undefined) {
          throw new AssetError('SERVICE_UNAVAILABLE');
        }
        await tx.insert(mailAttachments).values({
          mailMessageId: winnerMail.id,
          itemInstanceId: item.id,
          position: 0,
        });
        await tx
          .update(itemInstances)
          .set({
            // The winner now owns the item; the mail claim checks ownership.
            characterId: bid.bidderCharacterId,
            container: 'mail',
            slotIndex: null,
            version: sql`${itemInstances.version} + 1`,
            updatedAt: now,
          })
          .where(eq(itemInstances.id, item.id));
        if (proceeds > 0) {
          // The seller's gold arrives as mail gold, so it is paid exactly once
          // when claimed and the settlement itself writes no wallet row.
          await tx.insert(mailMessages).values({
            recipientCharacterId: listing.sellerCharacterId,
            sender: 'auction',
            senderName: '拍卖行',
            subject: `拍卖成交：${itemName} ×${String(item.quantity)}`,
            body: `该物品以 ${String(bid.amount)} 金币成交，扣除 ${String(tax)} 金币税费后，${String(proceeds)} 金币已寄到邮箱。`,
            gold: proceeds,
            createdAt: now,
            updatedAt: now,
          });
        }
      }
      await tx
        .update(auctionBids)
        .set({ status: 'won', updatedAt: now })
        .where(eq(auctionBids.id, bid.id));
      await tx
        .update(auctionListings)
        .set({
          status: 'sold',
          buyerCharacterId: bid.bidderCharacterId,
          tax,
          proceeds,
          soldAt: now,
          claimedAt: now,
          updatedAt: now,
        })
        .where(eq(auctionListings.id, listing.id));
      return {
        listingId: listing.id,
        kind: 'bid_won',
        sellerId: listing.sellerCharacterId,
        winnerId: bid.bidderCharacterId,
        itemName,
        quantity: item.quantity,
        amount: bid.amount,
        tax,
        proceeds,
      };
    });
  }

  /** Current highest bid on a listing, optionally row-locked. */
  private async activeAuctionBid(
    tx: DbExecutor,
    listingId: string,
    lock = false,
  ): Promise<AuctionBidRow | undefined> {
    const where = and(eq(auctionBids.listingId, listingId), eq(auctionBids.status, 'active'));
    if (lock) {
      const [row] = await tx.select().from(auctionBids).where(where).limit(1).for('update');
      return row;
    }
    const [row] = await tx.select().from(auctionBids).where(where).limit(1);
    return row;
  }

  /**
   * Marks the standing bid as ended and returns its escrowed gold. The caller
   * must have locked the bidder's character row; if the bidder changed after
   * the caller planned its locks, the command is refused so the panel refreshes
   * instead of touching an unlocked character.
   */
  private async refundActiveAuctionBid(
    tx: DbExecutor,
    input: {
      listingId: string;
      nextStatus: 'outbid' | 'cancelled';
      lockedCharacterIds: string[];
      now: Date;
    },
  ): Promise<AuctionRefundNotice | null> {
    const bid = await this.activeAuctionBid(tx, input.listingId, true);
    if (bid === undefined) {
      return null;
    }
    if (!input.lockedCharacterIds.includes(bid.bidderCharacterId)) {
      throw new AssetError('AUCTION_LISTING_UNAVAILABLE');
    }
    await tx
      .update(auctionBids)
      .set({ status: input.nextStatus, updatedAt: input.now })
      .where(eq(auctionBids.id, bid.id));
    await this.creditGoldWithin(tx, {
      characterId: bid.bidderCharacterId,
      amount: bid.amount,
      reason: 'auction_bid_refund',
      referenceId: input.listingId,
      idempotencyKey: `auction_bid_refund:${bid.id}:gold`,
      now: input.now,
    });
    const loaded = await this.loadAssetsWithin(tx, bid.bidderCharacterId);
    return {
      characterId: bid.bidderCharacterId,
      amount: bid.amount,
      listingId: input.listingId,
      snapshot: loaded.snapshot,
    };
  }

  /** Credits gold and records the matching ledger row inside a transaction. */
  private async creditGoldWithin(
    tx: DbExecutor,
    input: {
      characterId: string;
      amount: number;
      reason: string;
      referenceId: string;
      idempotencyKey: string;
      now: Date;
    },
  ): Promise<number> {
    const [wallet] = await tx
      .insert(wallets)
      .values({
        characterId: input.characterId,
        balance: input.amount,
        version: 1,
        updatedAt: input.now,
      })
      .onConflictDoUpdate({
        target: wallets.characterId,
        set: {
          balance: sql`${wallets.balance} + ${input.amount}`,
          version: sql`${wallets.version} + 1`,
          updatedAt: input.now,
        },
      })
      .returning({ balance: wallets.balance });
    if (wallet === undefined) {
      throw new AssetError('SERVICE_UNAVAILABLE');
    }
    await tx.insert(currencyLedger).values({
      characterId: input.characterId,
      currencyType: 'gold',
      delta: input.amount,
      balanceAfter: wallet.balance,
      reason: input.reason,
      referenceId: input.referenceId,
      idempotencyKey: input.idempotencyKey,
      createdAt: input.now,
    });
    return wallet.balance;
  }

  /**
   * Takes every attachment and the gold from one mail message in a single
   * transaction. A full bag rolls the whole claim back, so a message can never
   * lose part of its contents (ADR-062).
   */
  async claimMail(input: {
    characterId: string;
    commandId: string;
    mailId: string;
  }): Promise<ClaimMailOutcome> {
    const now = this.now();
    return this.db.transaction(async (tx) => {
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }
      const claimed = await this.claimCommand(tx, input.characterId, 'mail_claim', input.commandId);
      if (!claimed) {
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return {
          snapshot: current.snapshot,
          stats: current.stats,
          deduplicated: true,
          mailId: input.mailId,
          gold: 0,
          items: [],
        };
      }

      const [mail] = await tx
        .select()
        .from(mailMessages)
        .where(
          and(
            eq(mailMessages.id, input.mailId),
            eq(mailMessages.recipientCharacterId, input.characterId),
            isNull(mailMessages.deletedAt),
          ),
        )
        .for('update');
      if (mail === undefined) {
        throw new AssetError('MAIL_NOT_FOUND');
      }
      if (mail.claimedAt !== null) {
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return {
          snapshot: current.snapshot,
          stats: current.stats,
          deduplicated: true,
          mailId: mail.id,
          gold: 0,
          items: [],
        };
      }

      const attachments = await tx
        .select({ itemInstanceId: mailAttachments.itemInstanceId })
        .from(mailAttachments)
        .where(eq(mailAttachments.mailMessageId, mail.id))
        .orderBy(asc(mailAttachments.position));
      const itemIds = attachments.map((entry) => entry.itemInstanceId);
      const rows =
        itemIds.length === 0
          ? []
          : await tx
              .select()
              .from(itemInstances)
              .where(inArray(itemInstances.id, itemIds))
              .for('update');
      const byId = new Map(rows.map((row) => [row.id, row]));
      const items = itemIds.map((itemId) => {
        const item = byId.get(itemId);
        if (
          item === undefined ||
          item.characterId !== input.characterId ||
          item.container !== 'mail'
        ) {
          throw new AssetError('MAIL_NOT_FOUND');
        }
        return item;
      });

      await this.placeMailItemsInBag(tx, input.characterId, items, now);

      let gold = 0;
      if (mail.gold > 0) {
        const [wallet] = await tx
          .insert(wallets)
          .values({
            characterId: input.characterId,
            balance: mail.gold,
            version: 1,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: wallets.characterId,
            set: {
              balance: sql`${wallets.balance} + ${mail.gold}`,
              version: sql`${wallets.version} + 1`,
              updatedAt: now,
            },
          })
          .returning({ balance: wallets.balance });
        if (wallet === undefined) {
          throw new AssetError('SERVICE_UNAVAILABLE');
        }
        await tx.insert(currencyLedger).values({
          characterId: input.characterId,
          currencyType: 'gold',
          delta: mail.gold,
          balanceAfter: wallet.balance,
          reason: 'mail_claim',
          referenceId: mail.id,
          idempotencyKey: `mail_claim:${input.characterId}:${input.commandId}:gold`,
          createdAt: now,
        });
        gold = mail.gold;
      }

      // Attachments now live in the bag (or were merged into an existing
      // stack); the message no longer points at them.
      await tx.delete(mailAttachments).where(eq(mailAttachments.mailMessageId, mail.id));
      await tx
        .update(mailMessages)
        .set({
          claimedAt: now,
          readAt: mail.readAt ?? now,
          updatedAt: now,
        })
        .where(eq(mailMessages.id, mail.id));

      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        deduplicated: false,
        mailId: mail.id,
        gold,
        items: items.map((item) => ({
          templateId: item.templateId,
          name: this.content.items[item.templateId]?.name ?? item.templateId,
          quantity: item.quantity,
        })),
      };
    });
  }

  /**
   * Sends a player letter with gold and/or whole inventory stacks (ADR-063).
   * The letter, wallet debit, ledger row, item moves and attachments commit
   * together; the recipient claims through `claimMail` on their next visit.
   * The recipient row is intentionally not locked: two players mailing each
   * other would otherwise be able to form a lock-order cycle. The mailbox cap
   * is therefore advisory under concurrent sends, not an asset invariant.
   */
  async sendMail(input: {
    characterId: string;
    realmId: string;
    commandId: string;
    recipientName: string;
    subject?: string;
    body?: string;
    gold: number;
    itemIds: readonly string[];
  }): Promise<SendMailOutcome> {
    const now = this.now();
    return this.db.transaction(async (tx) => {
      const [sender] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (sender === undefined) {
        throw new AssetError('INVALID_SESSION');
      }
      const claimed = await this.claimCommand(tx, input.characterId, 'mail_send', input.commandId);
      if (!claimed) {
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return {
          snapshot: current.snapshot,
          stats: current.stats,
          deduplicated: true,
          mailId: null,
          recipientId: null,
          recipientName: null,
          gold: 0,
          items: [],
        };
      }

      const itemIds = input.itemIds;
      if (
        itemIds.length > MAIL_MAX_ATTACHMENTS ||
        new Set(itemIds).size !== itemIds.length ||
        !Number.isInteger(input.gold) ||
        input.gold < 0 ||
        input.gold > MAIL_MAX_GOLD
      ) {
        throw new AssetError('INVALID_QUANTITY');
      }
      if (input.gold === 0 && itemIds.length === 0) {
        throw new AssetError('MAIL_EMPTY');
      }

      const normalized = normalizeCharacterName(input.recipientName);
      const [recipient] = await tx
        .select()
        .from(characters)
        .where(
          and(eq(characters.realmId, input.realmId), eq(characters.nameNormalized, normalized)),
        )
        .limit(1);
      if (recipient === undefined) {
        throw new AssetError('MAIL_RECIPIENT_NOT_FOUND');
      }
      if (recipient.id === input.characterId) {
        throw new AssetError('MAIL_RECIPIENT_SELF');
      }

      const [mailbox] = await tx
        .select({ value: count() })
        .from(mailMessages)
        .where(
          and(eq(mailMessages.recipientCharacterId, recipient.id), isNull(mailMessages.deletedAt)),
        );
      if ((mailbox?.value ?? 0) >= MAIL_MAX_MESSAGES) {
        throw new AssetError('MAIL_RECIPIENT_FULL');
      }

      const rows =
        itemIds.length === 0
          ? []
          : await tx
              .select()
              .from(itemInstances)
              .where(
                and(
                  inArray(itemInstances.id, [...itemIds]),
                  eq(itemInstances.characterId, input.characterId),
                  eq(itemInstances.container, 'inventory'),
                ),
              )
              .for('update');
      const byId = new Map(rows.map((row) => [row.id, row]));
      const items = itemIds.map((itemId) => {
        const item = byId.get(itemId);
        if (item === undefined) {
          throw new AssetError('MAIL_ITEM_UNAVAILABLE');
        }
        const definition = this.content.items[item.templateId];
        if (definition === undefined || !isTradeableItem(definition)) {
          throw new AssetError('MAIL_ITEM_UNAVAILABLE');
        }
        return item;
      });

      const subject = input.subject?.trim() ?? '';
      const body = input.body?.trim() ?? '';
      const [mail] = await tx
        .insert(mailMessages)
        .values({
          recipientCharacterId: recipient.id,
          sender: 'player',
          senderName: sender.name,
          senderCharacterId: sender.id,
          subject: subject.length > 0 ? subject : '无标题',
          body,
          gold: input.gold,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: mailMessages.id });
      if (mail === undefined) {
        throw new AssetError('SERVICE_UNAVAILABLE');
      }

      if (items.length > 0) {
        await tx
          .update(itemInstances)
          .set({
            characterId: recipient.id,
            container: 'mail',
            slotIndex: null,
            version: sql`${itemInstances.version} + 1`,
            updatedAt: now,
          })
          .where(
            inArray(
              itemInstances.id,
              items.map((item) => item.id),
            ),
          );
        await tx.insert(mailAttachments).values(
          items.map((item, position) => ({
            mailMessageId: mail.id,
            itemInstanceId: item.id,
            position,
          })),
        );
      }

      if (input.gold > 0) {
        const [wallet] = await tx
          .update(wallets)
          .set({
            balance: sql`${wallets.balance} - ${input.gold}`,
            version: sql`${wallets.version} + 1`,
            updatedAt: now,
          })
          .where(and(eq(wallets.characterId, input.characterId), gte(wallets.balance, input.gold)))
          .returning({ balance: wallets.balance });
        if (wallet === undefined) {
          throw new AssetError('INSUFFICIENT_GOLD');
        }
        await tx.insert(currencyLedger).values({
          characterId: input.characterId,
          currencyType: 'gold',
          delta: -input.gold,
          balanceAfter: wallet.balance,
          reason: 'mail_send',
          referenceId: mail.id,
          idempotencyKey: `mail_send:${input.characterId}:${input.commandId}:gold`,
          createdAt: now,
        });
      }

      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        deduplicated: false,
        mailId: mail.id,
        recipientId: recipient.id,
        recipientName: recipient.name,
        gold: input.gold,
        items: items.map((item) => ({
          templateId: item.templateId,
          name: this.content.items[item.templateId]?.name ?? item.templateId,
          quantity: item.quantity,
        })),
      };
    });
  }

  /**
   * Places every attachment into the bag or throws `INVENTORY_FULL` before the
   * caller writes gold or marks the message claimed. Placements are simulated
   * against the bag as it grows, so two attachments cannot both take the same
   * free slot.
   */
  private async placeMailItemsInBag(
    tx: DbExecutor,
    characterId: string,
    items: readonly ItemInstance[],
    now: Date,
  ): Promise<void> {
    const inventory = await listInventoryItems(tx, characterId);
    const simulated = inventory.map((entry) => ({
      itemId: entry.id,
      templateId: entry.templateId,
      quantity: entry.quantity,
      slotIndex: entry.slotIndex ?? 0,
    }));
    for (const item of items) {
      const placement = findInventoryPlacement(
        {
          items: simulated,
          templateId: item.templateId,
          quantity: item.quantity,
          capacity: INVENTORY_CAPACITY,
        },
        this.content.items,
      );
      if (placement === null) {
        throw new AssetError('INVENTORY_FULL');
      }
      if (placement.kind === 'merge') {
        await tx
          .update(itemInstances)
          .set({
            quantity: sql`${itemInstances.quantity} + ${item.quantity}`,
            version: sql`${itemInstances.version} + 1`,
            updatedAt: now,
          })
          .where(eq(itemInstances.id, placement.targetItemId));
        await tx.delete(itemInstances).where(eq(itemInstances.id, item.id));
        const target = simulated.find((entry) => entry.itemId === placement.targetItemId);
        if (target !== undefined) {
          target.quantity = placement.resultingQuantity;
        }
        continue;
      }
      await tx
        .update(itemInstances)
        .set({
          characterId,
          container: 'inventory',
          slotIndex: placement.slotIndex,
          version: sql`${itemInstances.version} + 1`,
          updatedAt: now,
        })
        .where(eq(itemInstances.id, item.id));
      simulated.push({
        itemId: item.id,
        templateId: item.templateId,
        quantity: item.quantity,
        slotIndex: placement.slotIndex,
      });
    }
  }

  /**
   * Accepts one quest at its giver. The Room validates NPC proximity; this
   * transaction re-checks the level and prerequisite chain so a forged command
   * cannot skip the story (ADR-034).
   */
  async acceptQuest(input: QuestCommandInput): Promise<AcceptQuestOutcome> {
    const now = this.now();
    return this.db.transaction(async (tx) => {
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }

      const quest = this.content.quests?.[input.questId];
      if (quest === undefined) {
        throw new AssetError('QUEST_UNAVAILABLE');
      }
      // A daily quest without a reset rule can never be scheduled; treat it as
      // unavailable instead of failing the transaction later (ADR-038).
      const periodKey = this.periodKeyForQuest(quest, now);
      if (periodKey === null) {
        throw new AssetError('QUEST_UNAVAILABLE');
      }

      const inserted = await this.claimCommand(
        tx,
        input.characterId,
        'quest_accept',
        input.commandId,
      );
      if (!inserted) {
        const existing = await findCharacterQuestForUpdate(
          tx,
          input.characterId,
          input.questId,
          periodKey,
        );
        if (existing === undefined) {
          throw new AssetError('QUEST_UNAVAILABLE');
        }
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return {
          snapshot: current.snapshot,
          stats: current.stats,
          deduplicated: true,
          record: questRecordOf(existing),
        };
      }

      if (character.level < quest.levelRequirement) {
        throw new AssetError('QUEST_UNAVAILABLE');
      }
      const existing = await findCharacterQuestForUpdate(
        tx,
        input.characterId,
        input.questId,
        periodKey,
      );
      if (existing !== undefined) {
        throw new AssetError(
          existing.status === 'claimed' ? 'QUEST_ALREADY_CLAIMED' : 'QUEST_UNAVAILABLE',
        );
      }
      if (quest.prerequisiteQuestId !== undefined) {
        // Content validation forbids daily quests as prerequisites, so chain
        // steps only ever look at one-time rows (periodKey '').
        const prerequisite = await findCharacterQuestForUpdate(
          tx,
          input.characterId,
          quest.prerequisiteQuestId,
          '',
        );
        if (prerequisite?.status !== 'claimed') {
          throw new AssetError('QUEST_UNAVAILABLE');
        }
      }

      const row = await insertCharacterQuest(tx, {
        characterId: input.characterId,
        questId: quest.id,
        periodKey,
        now,
      });
      if (row === undefined) {
        throw new AssetError('SERVICE_UNAVAILABLE');
      }

      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        deduplicated: false,
        record: questRecordOf(row),
      };
    });
  }

  /**
   * Marks an arrival quest completed once the room has observed the character
   * inside its target area. Repeated observations are harmless: only an active
   * row is advanced, under the same character lock as accept and claim.
   */
  async completeReachQuest(input: {
    characterId: string;
    questId: string;
  }): Promise<ReachQuestOutcome> {
    const now = this.now();
    return this.db.transaction(async (tx) => {
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }

      const quest = this.content.quests?.[input.questId];
      if (quest === undefined || quest.objective.kind !== 'reach') {
        throw new AssetError('QUEST_UNAVAILABLE');
      }
      const periodKey = this.periodKeyForQuest(quest, now);
      if (periodKey === null) {
        throw new AssetError('QUEST_UNAVAILABLE');
      }

      const record = await findCharacterQuestForUpdate(
        tx,
        input.characterId,
        input.questId,
        periodKey,
      );
      if (record === undefined) {
        throw new AssetError('QUEST_NOT_ACTIVE');
      }
      if (record.status === 'completed' || record.status === 'claimed') {
        return { record: questRecordOf(record), completedNow: false };
      }

      const updated = await advanceCharacterQuest(tx, {
        characterId: input.characterId,
        questId: quest.id,
        periodKey,
        progress: 1,
        completed: true,
        now,
      });
      if (updated === undefined) {
        throw new AssetError('SERVICE_UNAVAILABLE');
      }
      return { record: questRecordOf(updated), completedNow: true };
    });
  }

  /**
   * Turns in a completed quest: experience, gold and items commit together with
   * the claimed row. A broken bag or a duplicate command never pays twice.
   */
  async claimQuest(input: QuestCommandInput): Promise<ClaimQuestOutcome> {
    const now = this.now();
    return this.db.transaction(async (tx) => {
      const [character] = await tx
        .select()
        .from(characters)
        .where(eq(characters.id, input.characterId))
        .for('update');
      if (character === undefined) {
        throw new AssetError('INVALID_SESSION');
      }

      const quest = this.content.quests?.[input.questId];
      if (quest === undefined) {
        throw new AssetError('QUEST_UNAVAILABLE');
      }
      const periodKey = this.periodKeyForQuest(quest, now);
      if (periodKey === null) {
        throw new AssetError('QUEST_UNAVAILABLE');
      }

      const inserted = await this.claimCommand(
        tx,
        input.characterId,
        'quest_claim',
        input.commandId,
      );
      if (!inserted) {
        const existing = await findCharacterQuestForUpdate(
          tx,
          input.characterId,
          input.questId,
          periodKey,
        );
        if (existing === undefined) {
          throw new AssetError('QUEST_NOT_ACTIVE');
        }
        const current = await this.loadAssetsWithin(tx, input.characterId);
        return {
          snapshot: current.snapshot,
          stats: current.stats,
          deduplicated: true,
          record: questRecordOf(existing),
          leveledUp: false,
          expGained: 0,
          goldGained: 0,
        };
      }

      const record = await findCharacterQuestForUpdate(
        tx,
        input.characterId,
        input.questId,
        periodKey,
      );
      if (record === undefined) {
        throw new AssetError('QUEST_NOT_ACTIVE');
      }
      if (record.status === 'claimed') {
        throw new AssetError('QUEST_ALREADY_CLAIMED');
      }
      if (quest.objective.kind === 'collect') {
        // Turn-in consumes the bag items in the same transaction that pays the
        // reward, so a retry or a concurrent claim can never pay twice (ADR-040).
        const consumed = await this.consumeInventoryItems(
          tx,
          character.id,
          quest.objective.templateId,
          quest.objective.count,
          now,
        );
        if (!consumed) {
          throw new AssetError('QUEST_ITEMS_MISSING');
        }
        if (record.status === 'active') {
          const completed = await advanceCharacterQuest(tx, {
            characterId: input.characterId,
            questId: quest.id,
            periodKey,
            progress: quest.objective.count,
            completed: true,
            now,
          });
          if (completed === undefined) {
            throw new AssetError('SERVICE_UNAVAILABLE');
          }
        }
      } else if (record.status !== 'completed') {
        throw new AssetError('QUEST_NOT_COMPLETE');
      }

      const progression = applyExperience(character.level, character.exp, quest.rewards.exp);
      const leveledUp = progression.levelsGained > 0;
      const equipped = await listEquippedItems(tx, character.id);
      const stats = statsWithEquipment(
        combatStatsFor(character.classId, progression.level, this.content),
        this.equipmentBonusesFor(equipped),
      );
      const hp = leveledUp ? stats.maxHp : clamp(character.hp, 0, stats.maxHp);
      const mp = leveledUp ? stats.maxMp : clamp(character.mp, 0, stats.maxMp);

      await tx
        .update(characters)
        .set({
          level: progression.level,
          exp: progression.exp,
          hp,
          mp,
          maxHp: stats.maxHp,
          maxMp: stats.maxMp,
          version: sql`${characters.version} + 1`,
          updatedAt: now,
        })
        .where(eq(characters.id, character.id));

      if (quest.rewards.gold > 0) {
        const [wallet] = await tx
          .insert(wallets)
          .values({
            characterId: character.id,
            balance: quest.rewards.gold,
            version: 1,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: wallets.characterId,
            set: {
              balance: sql`${wallets.balance} + ${quest.rewards.gold}`,
              version: sql`${wallets.version} + 1`,
              updatedAt: now,
            },
          })
          .returning({ balance: wallets.balance });
        if (wallet === undefined) {
          throw new AssetError('SERVICE_UNAVAILABLE');
        }
        await tx.insert(currencyLedger).values({
          characterId: character.id,
          currencyType: 'gold',
          delta: quest.rewards.gold,
          balanceAfter: wallet.balance,
          reason: 'quest_reward',
          referenceId: quest.id,
          idempotencyKey: `quest_claim:${input.characterId}:${input.commandId}:gold`,
          createdAt: now,
        });
      }

      await this.placeQuestRewardItems(tx, character.id, quest.rewards.items, now);

      const claimed = await markCharacterQuestClaimed(tx, {
        characterId: input.characterId,
        questId: quest.id,
        periodKey,
        now,
      });
      if (claimed === undefined) {
        throw new AssetError('SERVICE_UNAVAILABLE');
      }

      const loaded = await this.loadAssetsWithin(tx, input.characterId);
      return {
        snapshot: loaded.snapshot,
        stats: loaded.stats,
        deduplicated: false,
        record: questRecordOf(claimed),
        leveledUp,
        expGained: quest.rewards.exp,
        goldGained: quest.rewards.gold,
      };
    });
  }

  /**
   * Removes `count` items of one template from the bag, earliest slot first.
   * Returns false without touching anything when the bag holds too few, so the
   * caller can reject the turn-in or upgrade cleanly.
   */
  private async consumeInventoryItems(
    executor: DbExecutor,
    characterId: string,
    templateId: string,
    count: number,
    now: Date,
  ): Promise<boolean> {
    const stacks = await lockInventoryItemsByTemplate(executor, characterId, templateId);
    const total = stacks.reduce((sum, stack) => sum + stack.quantity, 0);
    if (total < count) {
      return false;
    }
    let remaining = count;
    for (const stack of stacks) {
      if (remaining <= 0) {
        break;
      }
      if (stack.quantity <= remaining) {
        await executor.delete(itemInstances).where(eq(itemInstances.id, stack.id));
        remaining -= stack.quantity;
      } else {
        await executor
          .update(itemInstances)
          .set({
            quantity: sql`${itemInstances.quantity} - ${remaining}`,
            version: sql`${itemInstances.version} + 1`,
            updatedAt: now,
          })
          .where(eq(itemInstances.id, stack.id));
        remaining = 0;
      }
    }
    return true;
  }

  private async advanceQuestsOnKill(
    executor: DbExecutor,
    characterId: string,
    monsterId: string,
    now: Date,
  ): Promise<KillQuestUpdate[]> {
    const quests = this.content.quests;
    if (quests === undefined) {
      return [];
    }
    const periodKey = this.currentPeriodKey(now);
    const records = await listCharacterQuestsForPeriod(executor, characterId, periodKey);
    const updates: KillQuestUpdate[] = [];
    for (const row of records) {
      const quest = quests[row.questId];
      if (quest === undefined) {
        continue;
      }
      const change = advanceQuestOnKill(quest, questRecordOf(row), monsterId, periodKey);
      if (change === null) {
        continue;
      }
      const updated = await advanceCharacterQuest(executor, {
        characterId,
        questId: quest.id,
        periodKey: row.periodKey,
        progress: change.progress,
        completed: change.completed,
        now,
      });
      if (updated !== undefined) {
        updates.push({ record: questRecordOf(updated), completedNow: change.completed });
      }
    }
    return updates;
  }

  private async placeQuestRewardItems(
    executor: DbExecutor,
    characterId: string,
    items: readonly { templateId: string; quantity: number }[],
    now: Date,
  ): Promise<void> {
    if (items.length === 0) {
      return;
    }
    const inventory = await listInventoryItems(executor, characterId);
    const simulated = inventory.map((entry) => ({
      itemId: entry.id,
      templateId: entry.templateId,
      quantity: entry.quantity,
      slotIndex: entry.slotIndex ?? 0,
    }));
    for (const reward of items) {
      const placement = findInventoryPlacement(
        {
          items: simulated,
          templateId: reward.templateId,
          quantity: reward.quantity,
          capacity: INVENTORY_CAPACITY,
        },
        this.content.items,
      );
      if (placement === null) {
        throw new AssetError('INVENTORY_FULL');
      }
      if (placement.kind === 'merge') {
        await executor
          .update(itemInstances)
          .set({
            quantity: sql`${itemInstances.quantity} + ${reward.quantity}`,
            version: sql`${itemInstances.version} + 1`,
            updatedAt: now,
          })
          .where(eq(itemInstances.id, placement.targetItemId));
        const target = simulated.find((entry) => entry.itemId === placement.targetItemId);
        if (target !== undefined) {
          target.quantity = placement.resultingQuantity;
        }
        continue;
      }
      await executor.insert(itemInstances).values({
        templateId: reward.templateId,
        characterId,
        container: 'inventory',
        slotIndex: placement.slotIndex,
        quantity: reward.quantity,
        createdAt: now,
        updatedAt: now,
      });
      simulated.push({
        itemId: `reward-${String(simulated.length)}-${reward.templateId}`,
        templateId: reward.templateId,
        quantity: reward.quantity,
        slotIndex: placement.slotIndex,
      });
    }
  }

  private async claimCommand(
    executor: DbExecutor,
    characterId: string,
    kind: AssetCommandKind,
    commandId: string,
  ): Promise<boolean> {
    const inserted = await executor
      .insert(assetCommands)
      .values({
        characterId,
        kind,
        // Scope the key to the character: a client-generated command id is not
        // globally unique, and two players may legitimately reuse one (TD-DATA-06).
        idempotencyKey: `cmd:${characterId}:${kind}:${commandId}`,
        createdAt: this.now(),
      })
      .onConflictDoNothing({ target: assetCommands.idempotencyKey })
      .returning({ id: assetCommands.id });
    return inserted.length > 0;
  }

  private async loadAssetsWithin(executor: DbExecutor, characterId: string): Promise<LoadedAssets> {
    const [character] = await executor
      .select()
      .from(characters)
      .where(eq(characters.id, characterId))
      .limit(1);
    if (character === undefined) {
      throw new AssetError('INVALID_SESSION');
    }

    const inventory = await listInventoryItems(executor, characterId);
    const equipped = await listEquippedItems(executor, characterId);
    const wallet = await findWallet(executor, characterId);
    const enhancementRule = this.content.rules?.enhancement;
    const stats = statsWithEquipment(
      combatStatsFor(character.classId, character.level, this.content),
      this.equipmentBonusesFor(equipped),
    );
    const weapon = equipped.find((entry) => entry.equipSlot === 'weapon');
    const armor = equipped.find((entry) => entry.equipSlot === 'armor');

    const snapshot: InventorySnapshot = {
      characterId: character.id,
      level: character.level,
      exp: character.exp,
      expToNextLevel: experienceForNextLevel(character.level),
      gold: wallet?.balance ?? 0,
      honor: character.honor,
      hp: clamp(character.hp, 0, stats.maxHp),
      maxHp: stats.maxHp,
      mp: clamp(character.mp, 0, stats.maxMp),
      maxMp: stats.maxMp,
      attack: stats.attack,
      defense: stats.defense,
      capacity: INVENTORY_CAPACITY,
      items: inventory.map((entry) => toItemView(entry, this.content.items, enhancementRule)),
      equipment: {
        weapon:
          weapon === undefined ? null : toItemView(weapon, this.content.items, enhancementRule),
        armor: armor === undefined ? null : toItemView(armor, this.content.items, enhancementRule),
      },
      ...(enhancementRule === undefined
        ? {}
        : { enhancement: this.enhancementView(enhancementRule) }),
    };

    return { character, snapshot, stats };
  }

  private enhancementView(rule: EnhancementRule): EnhancementView {
    const material = requireItem(rule.materialTemplateId, this.content.items);
    return {
      maxLevel: rule.maxLevel,
      bonusPerLevelPermille: rule.bonusPerLevelPermille,
      materialTemplateId: material.id,
      materialName: material.name,
      levels: rule.levels.slice(0, rule.maxLevel).map((entry) => ({ ...entry })),
    };
  }

  private equipmentBonusesFor(
    equipped: readonly Pick<ItemInstance, 'templateId' | 'enhancementLevel'>[],
  ) {
    return enhancedEquipmentBonuses(
      equipped.map((entry) => ({
        definition: requireItem(entry.templateId, this.content.items),
        enhancementLevel: entry.enhancementLevel,
      })),
      this.content.rules?.enhancement,
    );
  }
}
