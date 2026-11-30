import { z } from 'zod';

import { itemViewSchema } from './economy';

/**
 * Realm auction house wire contract (ADR-061). Listings are kept in PostgreSQL;
 * the browser only submits intents. The house itself is a town NPC: every
 * command carries the NPC id and the room enforces proximity.
 */

/** Defensive upper bound; every listing is also checked against the wallet. */
export const AUCTION_MAX_PRICE = 1_000_000;
/** Upper bound the snapshot schema accepts for one browse page. */
export const AUCTION_BROWSE_LIMIT = 50;
/** Listings per browse page; the panel pages through the realm market. */
export const AUCTION_PAGE_SIZE = 20;
/** Deepest page a browse may ask for. */
export const AUCTION_MAX_PAGE = 100;
/** Item-name search length, after trimming. */
export const AUCTION_SEARCH_MAX_LENGTH = 32;
/** Own listings returned by one snapshot, newest first. */
export const AUCTION_HISTORY_LIMIT = 30;
/** Smallest opening bid, in gold. The first bid may start below the buyout. */
export const AUCTION_MIN_BID = 1;
/** Each later bid must beat the current one by at least this many gold. */
export const AUCTION_MIN_BID_INCREMENT = 1;
/** Hard wire bound; content may choose a smaller per-character limit. */
export const AUCTION_MAX_LISTINGS = 20;
/** Client-side hint for the town NPC; the server uses the content rule. */
export const AUCTION_DEFAULT_RANGE_TILES = 3;

/** Item kinds double as browse categories, so content drives the filter. */
export const AUCTION_BROWSE_CATEGORIES = [
  'all',
  'weapon',
  'armor',
  'consumable',
  'material',
] as const;
export const auctionBrowseCategorySchema = z.enum(AUCTION_BROWSE_CATEGORIES);
export type AuctionBrowseCategory = z.infer<typeof auctionBrowseCategorySchema>;

export const AUCTION_BROWSE_SORTS = ['newest', 'price_asc', 'price_desc'] as const;
export const auctionBrowseSortSchema = z.enum(AUCTION_BROWSE_SORTS);
export type AuctionBrowseSort = z.infer<typeof auctionBrowseSortSchema>;

/**
 * What the buyer asked the market to show. Every field is optional so an old
 * client (or a plugin that only opens the panel) keeps the newest-first page.
 */
export const auctionBrowseFilterSchema = z
  .object({
    search: z.string().trim().min(1).max(AUCTION_SEARCH_MAX_LENGTH).optional(),
    category: auctionBrowseCategorySchema.optional(),
    sort: auctionBrowseSortSchema.optional(),
    page: z.number().int().min(1).max(AUCTION_MAX_PAGE).optional(),
  })
  .strict();
export type AuctionBrowseFilter = z.infer<typeof auctionBrowseFilterSchema>;

/**
 * How the server actually answered a browse. The panel renders its controls
 * from this echo, so paging stays correct after a server-side clamp.
 */
export const auctionBrowseEchoSchema = z
  .object({
    search: z.string().max(AUCTION_SEARCH_MAX_LENGTH).optional(),
    category: auctionBrowseCategorySchema,
    sort: auctionBrowseSortSchema,
    page: z.number().int().min(1).max(AUCTION_MAX_PAGE),
    pageSize: z.number().int().min(1).max(AUCTION_BROWSE_LIMIT),
    total: z.number().int().nonnegative(),
    hasMore: z.boolean(),
  })
  .strict();
export type AuctionBrowseEcho = z.infer<typeof auctionBrowseEchoSchema>;

export const AUCTION_STATUSES = ['active', 'sold', 'cancelled', 'expired'] as const;
export const auctionStatusSchema = z.enum(AUCTION_STATUSES);
export type AuctionStatus = z.infer<typeof auctionStatusSchema>;

export const npcIdSchema = z
  .string()
  .min(3)
  .max(32)
  .regex(/^[a-z][a-z0-9_]*$/u, 'NPC id must be lowercase snake_case');

/**
 * One listing as the panel renders it. The item is a frozen view: the room
 * reads it from the listing row, not from the live item, so history still
 * renders after an item was merged into a buyer's existing stack.
 */
export const auctionListingViewSchema = z
  .object({
    listingId: z.uuid(),
    sellerId: z.uuid(),
    sellerName: z.string().min(1).max(32),
    item: itemViewSchema,
    price: z.number().int().min(1).max(AUCTION_MAX_PRICE),
    status: auctionStatusSchema,
    createdAt: z.number().nonnegative(),
    expiresAt: z.number().nonnegative(),
    soldAt: z.number().nonnegative().optional(),
    claimedAt: z.number().nonnegative().optional(),
    buyerName: z.string().min(1).max(32).optional(),
    /** Tax kept by the house for a completed sale, in gold. */
    tax: z.number().int().nonnegative().optional(),
    /** Gold the seller received after tax, in gold. */
    proceeds: z.number().int().nonnegative().optional(),
    /** Highest bid so far, in gold; absent when nobody has bid (ADR-064). */
    bidAmount: z.number().int().min(1).max(AUCTION_MAX_PRICE).optional(),
    /**
     * Echoed only to the highest bidder: the panel shows "领先" without
     * telling everyone else who is bidding (ADR-064).
     */
    highestBidderId: z.uuid().optional(),
  })
  .strict();

export type AuctionListingView = z.infer<typeof auctionListingViewSchema>;

/** Fees copied from the room's fixed content release; the server recomputes. */
export const auctionRuleViewSchema = z
  .object({
    taxPermille: z.number().int().min(0).max(500),
    listingFeePermille: z.number().int().min(0).max(200),
    minListingFee: z.number().int().min(0).max(10_000),
    maxListings: z.number().int().min(1).max(AUCTION_MAX_LISTINGS),
    durationHours: z.number().int().min(1).max(720),
    rangeTiles: z.number().min(1).max(6),
  })
  .strict();

export type AuctionRuleView = z.infer<typeof auctionRuleViewSchema>;

/**
 * Private auction state for one character. `enabled` is false when the room's
 * content release has no auction rule; the panel then explains why instead of
 * offering commands the server would reject. Own listings keep sold and
 * expired rows so the seller can see what happened.
 */
export const auctionSnapshotSchema = z
  .object({
    enabled: z.boolean(),
    rule: auctionRuleViewSchema.optional(),
    /** Echo of the browse the server answered; absent on pre-S14A replies. */
    browse: auctionBrowseEchoSchema.optional(),
    listings: z.array(auctionListingViewSchema).max(AUCTION_BROWSE_LIMIT),
    mine: z.array(auctionListingViewSchema).max(AUCTION_HISTORY_LIMIT),
    /**
     * Listings where this character holds the highest bid and the gold is in
     * escrow. Additive: pre-bidding clients simply ignore the field.
     */
    biddings: z.array(auctionListingViewSchema).max(AUCTION_HISTORY_LIMIT).optional(),
    serverTime: z.number().nonnegative(),
  })
  .strict();

export type AuctionSnapshot = z.infer<typeof auctionSnapshotSchema>;

const auctionCommandBase = {
  protocolVersion: z.number().int().positive(),
  commandId: z.uuid(),
  clientSequence: z.number().int().min(0).max(2_147_483_647),
  npcId: npcIdSchema,
};

export const auctionBrowseCommandSchema = z
  .object({
    ...auctionCommandBase,
    ...auctionBrowseFilterSchema.shape,
  })
  .strict();

export type AuctionBrowseCommand = z.infer<typeof auctionBrowseCommandSchema>;

/** Whole stacks are listed; the server derives quantity from the item row. */
export const auctionSellCommandSchema = z
  .object({
    ...auctionCommandBase,
    itemId: z.uuid(),
    price: z.number().int().min(1).max(AUCTION_MAX_PRICE),
  })
  .strict();

export type AuctionSellCommand = z.infer<typeof auctionSellCommandSchema>;

export const auctionBuyCommandSchema = z
  .object({
    ...auctionCommandBase,
    listingId: z.uuid(),
  })
  .strict();

export type AuctionBuyCommand = z.infer<typeof auctionBuyCommandSchema>;

/** An offer below the buyout price; the gold leaves the wallet at bid time. */
export const auctionBidCommandSchema = z
  .object({
    ...auctionCommandBase,
    listingId: z.uuid(),
    amount: z.number().int().min(AUCTION_MIN_BID).max(AUCTION_MAX_PRICE),
  })
  .strict();

export type AuctionBidCommand = z.infer<typeof auctionBidCommandSchema>;

export const auctionCancelCommandSchema = z
  .object({
    ...auctionCommandBase,
    listingId: z.uuid(),
  })
  .strict();

export type AuctionCancelCommand = z.infer<typeof auctionCancelCommandSchema>;

/** Returns an expired listing's item to the seller's bag. */
export const auctionClaimCommandSchema = z
  .object({
    ...auctionCommandBase,
    listingId: z.uuid(),
  })
  .strict();

export type AuctionClaimCommand = z.infer<typeof auctionClaimCommandSchema>;

/** Gold the house keeps from a sale; both sides use the same formula. */
export function auctionTax(price: number, taxPermille: number): number {
  return Math.floor((price * taxPermille) / 1_000);
}

/** Smallest bid that would beat the current one; shared with the panel. */
export function auctionMinimumBid(currentBid: number | undefined): number {
  return currentBid === undefined ? AUCTION_MIN_BID : currentBid + AUCTION_MIN_BID_INCREMENT;
}

/** Gold charged when a listing is created (never refunded). */
export function auctionListingFee(
  price: number,
  feePermille: number,
  minListingFee: number,
): number {
  return Math.max(minListingFee, Math.floor((price * feePermille) / 1_000));
}
