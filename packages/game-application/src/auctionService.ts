import {
  AUCTION_BROWSE_LIMIT,
  AUCTION_HISTORY_LIMIT,
  type AuctionListingView,
  type AuctionSnapshot,
} from '@web-legend/contracts';
import {
  auctionListings,
  characters,
  type AuctionListing,
  type Database,
} from '@web-legend/persistence';
import type { ContentBundle } from '@web-legend/contracts';
import { and, desc, eq, lte } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { itemViewFromSnapshot } from './itemView';

export type AuctionServiceOptions = {
  database: Database;
  content: ContentBundle;
  now?: () => Date;
};

/**
 * Read side of the town auction house (ADR-062). Writes that move items or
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

  async browse(realmId: string, viewerId: string): Promise<AuctionSnapshot> {
    const now = this.now();
    const rule = this.content.rules?.auction;
    if (rule === undefined) {
      return { enabled: false, listings: [], mine: [], serverTime: now.getTime() };
    }
    await this.expire(realmId, now);
    const buyer = alias(characters, 'auction_buyer');
    const activeRows = await this.db
      .select({
        listing: auctionListings,
        sellerName: characters.name,
      })
      .from(auctionListings)
      .innerJoin(characters, eq(characters.id, auctionListings.sellerCharacterId))
      .where(and(eq(auctionListings.realmId, realmId), eq(auctionListings.status, 'active')))
      .orderBy(desc(auctionListings.createdAt))
      .limit(AUCTION_BROWSE_LIMIT);

    const mineRows = await this.db
      .select({
        listing: auctionListings,
        sellerName: characters.name,
        buyerName: buyer.name,
      })
      .from(auctionListings)
      .innerJoin(characters, eq(characters.id, auctionListings.sellerCharacterId))
      .leftJoin(buyer, eq(buyer.id, auctionListings.buyerCharacterId))
      .where(
        and(eq(auctionListings.realmId, realmId), eq(auctionListings.sellerCharacterId, viewerId)),
      )
      .orderBy(desc(auctionListings.createdAt))
      .limit(AUCTION_HISTORY_LIMIT);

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
      listings: activeRows
        .map((row) => this.listingView(row.listing, row.sellerName, undefined))
        .filter((view): view is AuctionListingView => view !== null),
      mine: mineRows
        .map((row) => this.listingView(row.listing, row.sellerName, row.buyerName ?? undefined))
        .filter((view): view is AuctionListingView => view !== null),
      serverTime: now.getTime(),
    };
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
