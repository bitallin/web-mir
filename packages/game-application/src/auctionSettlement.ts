import type { ContentBundle } from '@web-legend/contracts';
import { auctionBids, auctionListings, type Database } from '@web-legend/persistence';
import { and, asc, eq, inArray, isNull, lte } from 'drizzle-orm';

import { AssetService, type AuctionSettlementOutcome } from './assetService';

export type AuctionSettlementServiceOptions = {
  database: Database;
  content: ContentBundle;
  now?: () => Date;
  assets?: AssetService;
};

/**
 * Finds due auction listings and lets `AssetService` settle each one (ADR-064).
 * Scanning lives here so the auction browse, the mailbox and the game server's
 * background sweep all share one path. Settlement is idempotent per listing,
 * so overlapping triggers only waste a row lock, never an item or a payment.
 */
export class AuctionSettlementService {
  private readonly db: Database;
  private readonly now: () => Date;
  private readonly assets: AssetService;

  constructor(options: AuctionSettlementServiceOptions) {
    this.db = options.database;
    this.now = options.now ?? (() => new Date());
    this.assets =
      options.assets ??
      new AssetService(options.database, {
        content: options.content,
        ...(options.now === undefined ? {} : { now: options.now }),
      });
  }

  /**
   * Settles up to `limit` due listings. At least one filter keeps a single
   * call bounded: a realm sweep, one seller's listings or the listings a
   * player currently leads.
   */
  async settleDue(
    options: {
      realmId?: string;
      sellerCharacterId?: string;
      bidderCharacterId?: string;
      limit?: number;
    } = {},
  ): Promise<AuctionSettlementOutcome[]> {
    const now = this.now();
    const conditions = [
      eq(auctionListings.status, 'active'),
      lte(auctionListings.expiresAt, now),
      isNull(auctionListings.claimedAt),
    ];
    if (options.realmId !== undefined) {
      conditions.push(eq(auctionListings.realmId, options.realmId));
    }
    if (options.sellerCharacterId !== undefined) {
      conditions.push(eq(auctionListings.sellerCharacterId, options.sellerCharacterId));
    }
    if (options.bidderCharacterId !== undefined) {
      const bids = await this.db
        .select({ listingId: auctionBids.listingId })
        .from(auctionBids)
        .where(
          and(
            eq(auctionBids.bidderCharacterId, options.bidderCharacterId),
            eq(auctionBids.status, 'active'),
          ),
        );
      if (bids.length === 0) {
        return [];
      }
      conditions.push(
        inArray(
          auctionListings.id,
          bids.map((bid) => bid.listingId),
        ),
      );
    }
    const due = await this.db
      .select({ id: auctionListings.id })
      .from(auctionListings)
      .where(and(...conditions))
      .orderBy(asc(auctionListings.expiresAt))
      .limit(options.limit ?? 25);

    const settled: AuctionSettlementOutcome[] = [];
    for (const row of due) {
      const outcome = await this.assets.settleAuctionListing(row.id);
      if (outcome !== null) {
        settled.push(outcome);
      }
    }
    return settled;
  }
}
