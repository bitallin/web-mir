import { describe, expect, it } from 'vitest';

import {
  AUCTION_MAX_PRICE,
  auctionBidCommandSchema,
  auctionBrowseCommandSchema,
  auctionBuyCommandSchema,
  auctionListingFee,
  auctionListingViewSchema,
  auctionMinimumBid,
  auctionSellCommandSchema,
  auctionSnapshotSchema,
  auctionTax,
} from './auction';

const UUID_A = '018f0000-0000-7000-8000-000000000001';
const UUID_B = '018f0000-0000-7000-8000-000000000002';
const UUID_C = '018f0000-0000-7000-8000-000000000003';
const UUID_D = '018f0000-0000-7000-8000-000000000004';

const commandBase = {
  protocolVersion: 1,
  commandId: UUID_A,
  clientSequence: 0,
  npcId: 'town_auctioneer',
};

const item = {
  itemId: UUID_B,
  templateId: 'small_hp_potion',
  name: '金创药',
  kind: 'consumable',
  quantity: 2,
  levelRequirement: 1,
  attackBonus: 0,
  defenseBonus: 0,
  maxHpBonus: 0,
  maxMpBonus: 0,
  healHp: 30,
  healMp: 0,
  tradeable: true,
};

describe('auction contract', () => {
  it('accepts browse, sell and buy commands with bounded prices', () => {
    expect(auctionBrowseCommandSchema.safeParse(commandBase).success).toBe(true);
    expect(
      auctionSellCommandSchema.safeParse({ ...commandBase, itemId: UUID_B, price: 20 }).success,
    ).toBe(true);
    expect(auctionBuyCommandSchema.safeParse({ ...commandBase, listingId: UUID_C }).success).toBe(
      true,
    );
  });

  it('rejects prices outside the wire range and non-uuid ids', () => {
    expect(
      auctionSellCommandSchema.safeParse({ ...commandBase, itemId: UUID_B, price: 0 }).success,
    ).toBe(false);
    expect(
      auctionSellCommandSchema.safeParse({
        ...commandBase,
        itemId: UUID_B,
        price: AUCTION_MAX_PRICE + 1,
      }).success,
    ).toBe(false);
    expect(
      auctionBuyCommandSchema.safeParse({ ...commandBase, listingId: 'not-a-uuid' }).success,
    ).toBe(false);
  });

  it('rejects unknown NPC ids and extra client fields', () => {
    expect(auctionBrowseCommandSchema.safeParse({ ...commandBase, npcId: 'Bad-NPC' }).success).toBe(
      false,
    );
    expect(auctionBrowseCommandSchema.safeParse({ ...commandBase, sellerId: UUID_D }).success).toBe(
      false,
    );
  });

  it('accepts browse filters and rejects out-of-range paging or unknown categories', () => {
    expect(
      auctionBrowseCommandSchema.safeParse({
        ...commandBase,
        search: '金创药',
        category: 'consumable',
        sort: 'price_asc',
        page: 2,
      }).success,
    ).toBe(true);
    expect(
      auctionBrowseCommandSchema.safeParse({ ...commandBase, category: 'potion' }).success,
    ).toBe(false);
    expect(auctionBrowseCommandSchema.safeParse({ ...commandBase, sort: 'cheapest' }).success).toBe(
      false,
    );
    expect(auctionBrowseCommandSchema.safeParse({ ...commandBase, page: 0 }).success).toBe(false);
    expect(auctionBrowseCommandSchema.safeParse({ ...commandBase, page: 101 }).success).toBe(false);
    expect(auctionBrowseCommandSchema.safeParse({ ...commandBase, search: '   ' }).success).toBe(
      false,
    );
  });

  it('accepts a browse echo and rejects extra echo fields', () => {
    const echo = {
      search: '金创药',
      category: 'consumable',
      sort: 'price_asc',
      page: 2,
      pageSize: 20,
      total: 41,
      hasMore: true,
    };
    const snapshot = auctionSnapshotSchema.safeParse({
      enabled: true,
      browse: echo,
      listings: [],
      mine: [],
      serverTime: 1,
    });
    expect(snapshot.success).toBe(true);
    expect(
      auctionSnapshotSchema.safeParse({
        enabled: true,
        browse: { ...echo, extra: true },
        listings: [],
        mine: [],
        serverTime: 1,
      }).success,
    ).toBe(false);
  });

  it('parses a private snapshot with active and sold rows', () => {
    const listing = {
      listingId: UUID_C,
      sellerId: UUID_D,
      sellerName: 'Alice',
      item,
      price: 20,
      status: 'active',
      createdAt: 1_000,
      expiresAt: 2_000,
    };
    const parsed = auctionSnapshotSchema.safeParse({
      enabled: true,
      rule: {
        taxPermille: 50,
        listingFeePermille: 20,
        minListingFee: 1,
        maxListings: 8,
        durationHours: 72,
        rangeTiles: 3,
      },
      listings: [listing],
      mine: [{ ...listing, status: 'sold', tax: 1, proceeds: 19, soldAt: 1_500 }],
      serverTime: 1_200,
    });
    expect(parsed.success).toBe(true);
    expect(auctionListingViewSchema.safeParse({ ...listing, tax: -1 }).success).toBe(false);
  });

  it('accepts a bid below the buyout and rejects out-of-range amounts', () => {
    expect(
      auctionBidCommandSchema.safeParse({ ...commandBase, listingId: UUID_C, amount: 5 }).success,
    ).toBe(true);
    expect(
      auctionBidCommandSchema.safeParse({ ...commandBase, listingId: UUID_C, amount: 0 }).success,
    ).toBe(false);
    expect(
      auctionBidCommandSchema.safeParse({
        ...commandBase,
        listingId: UUID_C,
        amount: AUCTION_MAX_PRICE + 1,
      }).success,
    ).toBe(false);
    expect(
      auctionBidCommandSchema.safeParse({ ...commandBase, listingId: UUID_C, amount: 1.5 }).success,
    ).toBe(false);
    expect(
      auctionBidCommandSchema.safeParse({ ...commandBase, listingId: 'not-a-uuid', amount: 5 })
        .success,
    ).toBe(false);
  });

  it('derives the smallest acceptable bid from the standing bid', () => {
    expect(auctionMinimumBid(undefined)).toBe(1);
    expect(auctionMinimumBid(10)).toBe(11);
  });

  it('echoes a bid only to the bidder in the private snapshot', () => {
    const listing = {
      listingId: UUID_C,
      sellerId: UUID_D,
      sellerName: 'Alice',
      item,
      price: 20,
      status: 'active',
      createdAt: 1_000,
      expiresAt: 2_000,
      bidAmount: 7,
      highestBidderId: UUID_B,
    };
    expect(auctionListingViewSchema.safeParse(listing).success).toBe(true);
    expect(auctionListingViewSchema.safeParse({ ...listing, bidAmount: 0 }).success).toBe(false);
    const parsed = auctionSnapshotSchema.safeParse({
      enabled: true,
      listings: [listing],
      mine: [],
      biddings: [listing],
      serverTime: 1_200,
    });
    expect(parsed.success).toBe(true);
  });

  it('computes the fee and tax with the same integer rules as the server', () => {
    expect(auctionListingFee(20, 20, 1)).toBe(1);
    expect(auctionListingFee(1_000, 20, 1)).toBe(20);
    expect(auctionTax(20, 50)).toBe(1);
    expect(auctionTax(999, 50)).toBe(49);
  });
});
