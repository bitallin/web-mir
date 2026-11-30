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
  auctionListings,
  characters,
  type AuctionListing,
  type Database,
} from '@web-legend/persistence';
import type { ContentBundle, ItemContent } from '@web-legend/contracts';
import { and, asc, count, desc, eq, inArray, lte, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { itemViewFromSnapshot } from './itemView';

export type AuctionServiceOptions = {
  database: Database;
  content: ContentBundle;
  now?: () => Date;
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

  constructor(options: AuctionServiceOptions) {
    this.db = options.database;
    this.content = options.content;
    this.now = options.now ?? (() => new Date());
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
    await this.expire(realmId, now);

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
    const [activePage, mineRows] = await Promise.all([
      this.activePage(realmId, templateIds, sort, page, browse),
      this.db
        .select({
          listing: auctionListings,
          sellerName: characters.name,
          buyerName: buyer.name,
        })
        .from(auctionListings)
        .innerJoin(characters, eq(characters.id, auctionListings.sellerCharacterId))
        .leftJoin(buyer, eq(buyer.id, auctionListings.buyerCharacterId))
        .where(
          and(
            eq(auctionListings.realmId, realmId),
            eq(auctionListings.sellerCharacterId, viewerId),
          ),
        )
        .orderBy(desc(auctionListings.createdAt))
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
        .map((row) => this.listingView(row.listing, row.sellerName, undefined))
        .filter((view): view is AuctionListingView => view !== null),
      mine: mineRows
        .map((row) => this.listingView(row.listing, row.sellerName, row.buyerName ?? undefined))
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
  ): Promise<{ listing: AuctionListing; sellerName: string }[]> {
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
      })
      .from(auctionListings)
      .innerJoin(characters, eq(characters.id, auctionListings.sellerCharacterId))
      .where(where)
      .orderBy(...order)
      .limit(AUCTION_PAGE_SIZE)
      .offset((page - 1) * AUCTION_PAGE_SIZE);
  }

  /** Marks active listings past their deadline as expired (no item movement). */
  async expire(realmId: string, now = this.now()): Promise<void> {
    await this.db
      .update(auctionListings)
      .set({ status: 'expired', updatedAt: now })
      .where(
        and(
          eq(auctionListings.realmId, realmId),
          eq(auctionListings.status, 'active'),
          lte(auctionListings.expiresAt, now),
        ),
      );
  }

  private listingView(
    listing: AuctionListing,
    sellerName: string,
    buyerName: string | undefined,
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
    };
  }
}

/** Case- and width-insensitive search so "ＨＰ" finds "hp potion" (NFKC). */
function normalizeAuctionSearch(value: string | undefined): string {
  return (value ?? '').normalize('NFKC').trim().toLocaleLowerCase('en-US');
}
