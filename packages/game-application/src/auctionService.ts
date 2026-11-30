import {
  AUCTION_HISTORY_LIMIT,
  AUCTION_PAGE_SIZE,
  type AuctionBrowseCategory,
  type AuctionBrowseEcho,
  type AuctionBrowseFilter,
  type AuctionBrowseSort,
  type AuctionListingView,
  type AuctionSnapshot,
} from '@web-legend/contracts';
import {
  auctionBids,
  auctionListings,
  characters,
  type AuctionListing,
  type Database,
} from '@web-legend/persistence';
import type { ContentBundle, ItemContent } from '@web-legend/contracts';
import { and, asc, count, desc, eq, inArray, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { AuctionSettlementService } from './auctionSettlement';
import { itemViewFromSnapshot } from './itemView';

export type AuctionServiceOptions = {
  database: Database;
  content: ContentBundle;
  now?: () => Date;
  /** Shared with the mailbox and the sweep; tests may inject their own. */
  settlement?: Pick<AuctionSettlementService, 'settleDue'>;
};

/**
 * Read side of the town auction house (ADR-061). Writes that move items or
 * gold live in `AssetService`; this service only expires stale listings and
 * projects rows into the private panel snapshot. It never runs inside a tick.
 */
export class AuctionService {
  private readonly db: Database;
  private readonly content: ContentBundle;
  private readonly now: () => Date;
  private readonly settlement: Pick<AuctionSettlementService, 'settleDue'>;

  constructor(options: AuctionServiceOptions) {
    this.db = options.database;
    this.content = options.content;
    this.now = options.now ?? (() => new Date());
    this.settlement =
      options.settlement ??
      new AuctionSettlementService({
        database: options.database,
        content: options.content,
        ...(options.now === undefined ? {} : { now: options.now }),
      });
  }

  async browse(
    realmId: string,
    viewerId: string,
    filter: AuctionBrowseFilter = {},
  ): Promise<AuctionSnapshot> {
    const now = this.now();
    const rule = this.content.rules?.auction;
    if (rule === undefined) {
      return { enabled: false, listings: [], mine: [], serverTime: now.getTime() };
    }
    // Settling before the read means the panel never shows a listing that has
    // already ended; a bounded batch keeps one browse cheap (ADR-064).
    await this.settlement.settleDue({ realmId, limit: 10 });

    const searchText = (filter.search ?? '').trim();
    const search = normalizeAuctionSearch(searchText);
    const category: AuctionBrowseCategory = filter.category ?? 'all';
    const sort: AuctionBrowseSort = filter.sort ?? 'newest';
    const page = filter.page ?? 1;
    const templateIds = this.matchingTemplateIds(search, category);
    const browse: AuctionBrowseEcho = {
      // Echo the player's own casing; matching used the normalized form.
      ...(searchText.length === 0 ? {} : { search: searchText }),
      category,
      sort,
      page,
      pageSize: AUCTION_PAGE_SIZE,
      total: 0,
      hasMore: false,
    };

    const buyer = alias(characters, 'auction_buyer');
    const activeBid = and(
      eq(auctionBids.listingId, auctionListings.id),
      eq(auctionBids.status, 'active'),
    );
    const [activePage, mineRows, biddingRows] = await Promise.all([
      this.activePage(realmId, templateIds, sort, page, browse),
      this.db
        .select({
          listing: auctionListings,
          sellerName: characters.name,
          buyerName: buyer.name,
          bidAmount: auctionBids.amount,
          bidderId: auctionBids.bidderCharacterId,
        })
        .from(auctionListings)
        .innerJoin(characters, eq(characters.id, auctionListings.sellerCharacterId))
        .leftJoin(buyer, eq(buyer.id, auctionListings.buyerCharacterId))
        .leftJoin(auctionBids, activeBid)
        .where(
          and(
            eq(auctionListings.realmId, realmId),
            eq(auctionListings.sellerCharacterId, viewerId),
          ),
        )
        .orderBy(desc(auctionListings.createdAt))
        .limit(AUCTION_HISTORY_LIMIT),
      // Listings where this player's gold is currently escrowed, so the panel
      // can show what they are leading without searching the market (ADR-064).
      this.db
        .select({
          listing: auctionListings,
          sellerName: characters.name,
          bidAmount: auctionBids.amount,
          bidderId: auctionBids.bidderCharacterId,
        })
        .from(auctionBids)
        .innerJoin(auctionListings, eq(auctionListings.id, auctionBids.listingId))
        .innerJoin(characters, eq(characters.id, auctionListings.sellerCharacterId))
        .where(
          and(
            eq(auctionBids.bidderCharacterId, viewerId),
            eq(auctionBids.status, 'active'),
            eq(auctionListings.status, 'active'),
          ),
        )
        .orderBy(desc(auctionBids.createdAt))
        .limit(AUCTION_HISTORY_LIMIT),
    ]);

    return {
      enabled: true,
      rule: {
        taxPermille: rule.taxPermille,
        listingFeePermille: rule.listingFeePermille,
        minListingFee: rule.minListingFee,
        maxListings: rule.maxListingsPerCharacter,
        durationHours: rule.durationHours,
        rangeTiles: rule.rangeTiles,
      },
      browse,
      listings: activePage
        .map((row) =>
          this.listingView(
            row.listing,
            row.sellerName,
            undefined,
            viewerId,
            row.bidAmount,
            row.bidderId,
          ),
        )
        .filter((view): view is AuctionListingView => view !== null),
      mine: mineRows
        .map((row) =>
          this.listingView(
            row.listing,
            row.sellerName,
            row.buyerName ?? undefined,
            viewerId,
            row.bidAmount,
            row.bidderId,
          ),
        )
        .filter((view): view is AuctionListingView => view !== null),
      biddings: biddingRows
        .map((row) =>
          this.listingView(
            row.listing,
            row.sellerName,
            undefined,
            viewerId,
            row.bidAmount,
            row.bidderId,
          ),
        )
        .filter((view): view is AuctionListingView => view !== null),
      serverTime: now.getTime(),
    };
  }

  /**
   * Template ids accepted by the current filter, or `null` when the whole
   * market qualifies. Names live in the fixed content bundle, so search never
   * needs a SQL text index and historical releases keep the same schema.
   */
  private matchingTemplateIds(search: string, category: AuctionBrowseCategory): string[] | null {
    if (search.length === 0 && category === 'all') {
      return null;
    }
    const ids: string[] = [];
    for (const [id, definition] of Object.entries<ItemContent>(this.content.items)) {
      if (category !== 'all' && definition.kind !== category) {
        continue;
      }
      if (search.length > 0 && !normalizeAuctionSearch(definition.name).includes(search)) {
        continue;
      }
      ids.push(id);
    }
    return ids;
  }

  /** One page of active listings, plus the total that matched the filter. */
  private async activePage(
    realmId: string,
    templateIds: string[] | null,
    sort: AuctionBrowseSort,
    page: number,
    browse: AuctionBrowseEcho,
  ): Promise<
    {
      listing: AuctionListing;
      sellerName: string;
      bidAmount: number | null;
      bidderId: string | null;
    }[]
  > {
    if (templateIds !== null && templateIds.length === 0) {
      return [];
    }
    const conditions: (SQL | undefined)[] = [
      eq(auctionListings.realmId, realmId),
      eq(auctionListings.status, 'active'),
    ];
    if (templateIds !== null) {
      conditions.push(inArray(auctionListings.itemTemplateId, templateIds));
    }
    const where = and(...conditions);
    const [totalRow] = await this.db.select({ total: count() }).from(auctionListings).where(where);
    const total = Number(totalRow?.total ?? 0);
    browse.total = total;
    browse.hasMore = page * AUCTION_PAGE_SIZE < total;
    const order =
      sort === 'price_asc'
        ? [asc(auctionListings.price), desc(auctionListings.createdAt), desc(auctionListings.id)]
        : sort === 'price_desc'
          ? [desc(auctionListings.price), desc(auctionListings.createdAt), desc(auctionListings.id)]
          : [desc(auctionListings.createdAt), desc(auctionListings.id)];
    return this.db
      .select({
        listing: auctionListings,
        sellerName: characters.name,
        bidAmount: auctionBids.amount,
        bidderId: auctionBids.bidderCharacterId,
      })
      .from(auctionListings)
      .innerJoin(characters, eq(characters.id, auctionListings.sellerCharacterId))
      .leftJoin(
        auctionBids,
        and(eq(auctionBids.listingId, auctionListings.id), eq(auctionBids.status, 'active')),
      )
      .where(where)
      .orderBy(...order)
      .limit(AUCTION_PAGE_SIZE)
      .offset((page - 1) * AUCTION_PAGE_SIZE);
  }

  private listingView(
    listing: AuctionListing,
    sellerName: string,
    buyerName: string | undefined,
    viewerId: string,
    bidAmount: number | null,
    bidderId: string | null,
  ): AuctionListingView | null {
    const definition = this.content.items[listing.itemTemplateId];
    if (definition === undefined) {
      return null;
    }
    const item = itemViewFromSnapshot(
      {
        // Sold stacks may have been merged into a buyer's stack and the
        // instance row deleted; the listing id is a stable display key.
        itemId: listing.itemInstanceId ?? listing.id,
        templateId: listing.itemTemplateId,
        quantity: listing.itemQuantity,
        enhancementLevel: listing.itemEnhancementLevel,
      },
      this.content.items,
      this.content.rules?.enhancement,
    );
    return {
      listingId: listing.id,
      sellerId: listing.sellerCharacterId,
      sellerName,
      item,
      price: listing.price,
      status: listing.status,
      createdAt: listing.createdAt.getTime(),
      expiresAt: listing.expiresAt.getTime(),
      ...(listing.soldAt === null ? {} : { soldAt: listing.soldAt.getTime() }),
      ...(listing.claimedAt === null ? {} : { claimedAt: listing.claimedAt.getTime() }),
      ...(buyerName === undefined ? {} : { buyerName }),
      tax: listing.tax,
      proceeds: listing.proceeds,
      ...(bidAmount === null ? {} : { bidAmount }),
      // Only the leading bidder learns that the bid is theirs.
      ...(bidderId === null || bidderId !== viewerId ? {} : { highestBidderId: bidderId }),
    };
  }
}

/** Case- and width-insensitive search so "ＨＰ" finds "hp potion" (NFKC). */
function normalizeAuctionSearch(value: string | undefined): string {
  return (value ?? '').normalize('NFKC').trim().toLocaleLowerCase('en-US');
}
