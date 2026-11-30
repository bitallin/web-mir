import { randomUUID } from 'node:crypto';

import { INVENTORY_CAPACITY, type ContentBundle } from '@web-legend/contracts';
import { DEFAULT_CONTENT_BUNDLE, STARTER_KIT, combatStatsFor } from '@web-legend/game-domain';
import {
  auctionBids,
  auctionListings,
  createDatabase,
  currencyLedger,
  insertAccount,
  insertCharacterWithItems,
  itemInstances,
  mailMessages,
  realms,
  wallets,
  type Character,
  type CharacterClassId,
  type Database,
  type DatabaseHandle,
} from '@web-legend/persistence';
import { and, asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AssetService, AuctionService, AuctionSettlementService, MailService } from '../src/index';

const databaseUrl = process.env.DATABASE_URL;
const PASSWORD_HASH = 'auction-test-hash';
const REALM_CODE = 'classic-01';

function requireDatabaseUrl(): string {
  if (databaseUrl === undefined || databaseUrl.length === 0) {
    throw new Error('DATABASE_URL is required for auction application integration tests');
  }
  return databaseUrl;
}

let sequence = 0;

function suffix(): string {
  sequence += 1;
  return `${randomUUID().replace(/-/gu, '').slice(0, 6)}${sequence.toString(36)}`;
}

async function createCharacter(
  db: Database,
  classId: CharacterClassId,
  options: { gold?: number } = {},
): Promise<Character> {
  const [realm] = await db.select().from(realms).where(eq(realms.code, REALM_CODE)).limit(1);
  if (realm === undefined) {
    throw new Error('test realm is missing');
  }
  const token = suffix();
  const account = await insertAccount(db, {
    username: `auction_${token}`.slice(0, 24),
    usernameNormalized: `auction_${token}`.slice(0, 24),
    passwordHash: PASSWORD_HASH,
  });
  const stats = combatStatsFor(classId, 1);
  return insertCharacterWithItems(
    db,
    {
      accountId: account.id,
      realmId: realm.id,
      name: `U${token}`.slice(0, 12),
      nameNormalized: `u${token}`.slice(0, 12).toLowerCase(),
      classId,
      level: 1,
      exp: 0,
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      mp: stats.maxMp,
      maxMp: stats.maxMp,
      mapId: 'starter_town',
      x: 17 * 32 + 16,
      y: 10 * 32 + 16,
      facing: 2,
    },
    STARTER_KIT[classId],
    options.gold ?? 0,
  );
}

async function inventoryStack(
  db: Database,
  characterId: string,
  templateId: string,
): Promise<{ id: string; quantity: number }> {
  const rows = await db
    .select()
    .from(itemInstances)
    .where(
      and(eq(itemInstances.characterId, characterId), eq(itemInstances.container, 'inventory')),
    )
    .orderBy(asc(itemInstances.slotIndex));
  const row = rows.find((entry) => entry.templateId === templateId);
  if (row === undefined) {
    throw new Error(`no inventory item "${templateId}"`);
  }
  return { id: row.id, quantity: row.quantity };
}

async function balance(db: Database, characterId: string): Promise<number> {
  const [row] = await db.select().from(wallets).where(eq(wallets.characterId, characterId));
  return row?.balance ?? 0;
}

async function ledgerRows(db: Database, characterId: string) {
  return db
    .select()
    .from(currencyLedger)
    .where(eq(currencyLedger.characterId, characterId))
    .orderBy(asc(currencyLedger.createdAt));
}

function command(): string {
  return randomUUID();
}

/**
 * Seeds active rows directly: browse is a read path, and the shared test
 * database already holds other files' listings, so assertions are written as
 * invariants over the filtered set rather than "only my rows exist".
 */
async function insertActiveListings(
  db: Database,
  seller: Character,
  count: number,
  options: { templateId: string; priceStart: number; now: Date },
): Promise<number[]> {
  const prices = Array.from({ length: count }, (_, index) => options.priceStart + index);
  await db.insert(auctionListings).values(
    prices.map((price, index) => ({
      realmId: seller.realmId,
      sellerCharacterId: seller.id,
      itemTemplateId: options.templateId,
      itemQuantity: 1,
      price,
      status: 'active' as const,
      // Future expiry so the fixed test clock keeps them active, but past
      // creation times so a real listing created later still sorts newest.
      expiresAt: new Date(options.now.getTime() + 3_600_000),
      createdAt: new Date(Date.now() - (60 + count - index) * 1_000),
    })),
  );
  return prices;
}

describe.runIf(databaseUrl !== undefined)('auction house with PostgreSQL', () => {
  let handle: DatabaseHandle;
  let db: Database;
  let assets: AssetService;
  let auctions: AuctionService;
  let settlement: AuctionSettlementService;
  let mailService: MailService;
  let clock: Date;

  beforeAll(async () => {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Refusing to run database-mutating tests with NODE_ENV=production');
    }
    handle = createDatabase(requireDatabaseUrl(), { max: 10 });
    db = handle.db;
    await db
      .insert(realms)
      .values({ code: REALM_CODE, name: '经典一区', status: 'active' })
      .onConflictDoNothing({ target: realms.code });
    clock = new Date(Date.now() + 24 * 60 * 60 * 1_000);
    assets = new AssetService(db, { now: () => clock, rng: () => 0 });
    auctions = new AuctionService({
      database: db,
      content: DEFAULT_CONTENT_BUNDLE,
      now: () => clock,
    });
    settlement = new AuctionSettlementService({
      database: db,
      content: DEFAULT_CONTENT_BUNDLE,
      now: () => clock,
    });
    mailService = new MailService({
      database: db,
      content: DEFAULT_CONTENT_BUNDLE,
      now: () => clock,
    });
  });

  afterAll(async () => {
    await handle?.close();
  });

  it('escrows the whole stack, charges the listing fee once and hides it from the bag', async () => {
    const seller = await createCharacter(db, 'warrior', { gold: 100 });
    const potion = await inventoryStack(db, seller.id, 'small_hp_potion');
    const commandId = command();
    const outcome = await assets.createAuctionListing({
      characterId: seller.id,
      commandId,
      realmId: seller.realmId,
      itemId: potion.id,
      price: 20,
    });

    expect(outcome.deduplicated).toBe(false);
    expect(outcome.fee).toBe(1);
    expect(outcome.listingId).not.toBeNull();
    expect(outcome.snapshot.items.some((item) => item.templateId === 'small_hp_potion')).toBe(
      false,
    );
    expect(await balance(db, seller.id)).toBe(99);

    const [escrowed] = await db.select().from(itemInstances).where(eq(itemInstances.id, potion.id));
    expect(escrowed?.container).toBe('auction');
    expect(escrowed?.characterId).toBe(seller.id);
    expect(escrowed?.slotIndex).toBeNull();

    const [listing] = await db
      .select()
      .from(auctionListings)
      .where(eq(auctionListings.sellerCharacterId, seller.id));
    expect(listing?.status).toBe('active');
    expect(listing?.price).toBe(20);

    const replays = await Promise.all([
      assets.createAuctionListing({
        characterId: seller.id,
        commandId,
        realmId: seller.realmId,
        itemId: potion.id,
        price: 20,
      }),
    ]);
    expect(replays[0]?.deduplicated).toBe(true);
    expect(replays[0]?.listingId).toBeNull();
    const rows = await db
      .select()
      .from(auctionListings)
      .where(eq(auctionListings.sellerCharacterId, seller.id));
    expect(rows).toHaveLength(1);
    expect(await balance(db, seller.id)).toBe(99);

    const snapshot = await auctions.browse(seller.realmId, seller.id);
    expect(snapshot.enabled).toBe(true);
    const own = snapshot.listings.filter((entry) => entry.sellerId === seller.id);
    expect(own).toHaveLength(1);
    expect(own[0]?.sellerName).toBe(seller.name);
    expect(snapshot.mine).toHaveLength(1);
  });

  it('sells atomically: buyer pays the price, seller receives net of tax, the stack merges', async () => {
    const seller = await createCharacter(db, 'warrior', { gold: 100 });
    const buyer = await createCharacter(db, 'mage', { gold: 100 });
    const potion = await inventoryStack(db, seller.id, 'small_hp_potion');
    const listed = await assets.createAuctionListing({
      characterId: seller.id,
      commandId: command(),
      realmId: seller.realmId,
      itemId: potion.id,
      price: 20,
    });
    if (listed.listingId === null) {
      throw new Error('listing was not created');
    }

    const commandId = command();
    const outcome = await assets.buyAuctionListing({
      characterId: buyer.id,
      commandId,
      realmId: buyer.realmId,
      listingId: listed.listingId,
    });
    expect(outcome.deduplicated).toBe(false);
    expect(outcome.sale).toMatchObject({
      sellerId: seller.id,
      price: 20,
      tax: 1,
      proceeds: 19,
    });
    expect(await balance(db, buyer.id)).toBe(80);
    expect(await balance(db, seller.id)).toBe(118);
    expect(
      outcome.snapshot.items.find((item) => item.templateId === 'small_hp_potion')?.quantity,
    ).toBe(5);

    const [sold] = await db
      .select()
      .from(auctionListings)
      .where(eq(auctionListings.id, listed.listingId));
    expect(sold?.status).toBe('sold');
    expect(sold?.buyerCharacterId).toBe(buyer.id);
    expect(sold?.proceeds).toBe(19);

    const buyerLedger = (await ledgerRows(db, buyer.id)).find(
      (row) => row.reason === 'auction_purchase',
    );
    expect(buyerLedger).toMatchObject({ delta: -20, balanceAfter: 80 });
    const sellerLedger = (await ledgerRows(db, seller.id)).find(
      (row) => row.reason === 'auction_sale',
    );
    expect(sellerLedger).toMatchObject({ delta: 19, balanceAfter: 118 });

    const replay = await assets.buyAuctionListing({
      characterId: buyer.id,
      commandId,
      realmId: buyer.realmId,
      listingId: listed.listingId,
    });
    expect(replay.deduplicated).toBe(true);
    expect(replay.sale).toBeNull();
    expect(await balance(db, buyer.id)).toBe(80);

    await expect(
      assets.buyAuctionListing({
        characterId: buyer.id,
        commandId: command(),
        realmId: buyer.realmId,
        listingId: listed.listingId,
      }),
    ).rejects.toMatchObject({ code: 'AUCTION_LISTING_UNAVAILABLE' });
  });

  it('escrows a bid and refunds the previous high bidder exactly once', async () => {
    const seller = await createCharacter(db, 'warrior', { gold: 100 });
    const first = await createCharacter(db, 'mage', { gold: 50 });
    const second = await createCharacter(db, 'taoist', { gold: 60 });
    const potion = await inventoryStack(db, seller.id, 'small_hp_potion');
    const listed = await assets.createAuctionListing({
      characterId: seller.id,
      commandId: command(),
      realmId: seller.realmId,
      itemId: potion.id,
      price: 30,
    });
    if (listed.listingId === null) {
      throw new Error('listing was not created');
    }

    const firstBid = await assets.bidAuctionListing({
      characterId: first.id,
      commandId: command(),
      realmId: first.realmId,
      listingId: listed.listingId,
      amount: 10,
    });
    expect(firstBid.bid).toEqual({ listingId: listed.listingId, amount: 10 });
    expect(firstBid.refund).toBeNull();
    expect(await balance(db, first.id)).toBe(40);
    expect((await ledgerRows(db, first.id)).at(-1)).toMatchObject({
      reason: 'auction_bid',
      delta: -10,
      balanceAfter: 40,
    });

    const secondCommand = command();
    const secondBid = await assets.bidAuctionListing({
      characterId: second.id,
      commandId: secondCommand,
      realmId: second.realmId,
      listingId: listed.listingId,
      amount: 12,
    });
    expect(secondBid.refund).toMatchObject({
      characterId: first.id,
      amount: 10,
      listingId: listed.listingId,
    });
    expect(await balance(db, second.id)).toBe(48);
    expect(await balance(db, first.id)).toBe(50);
    expect((await ledgerRows(db, first.id)).at(-1)).toMatchObject({
      reason: 'auction_bid_refund',
      delta: 10,
      balanceAfter: 50,
    });

    const bids = await db
      .select()
      .from(auctionBids)
      .where(eq(auctionBids.listingId, listed.listingId));
    expect(bids.filter((bid) => bid.status === 'active')).toHaveLength(1);
    expect(bids.find((bid) => bid.status === 'active')?.bidderCharacterId).toBe(second.id);
    expect(bids.filter((bid) => bid.status === 'outbid')).toHaveLength(1);

    // The seller sees the amount; only the leader learns the bid is theirs.
    const sellerView = await auctions.browse(seller.realmId, seller.id);
    const mineRow = sellerView.mine.find((entry) => entry.listingId === listed.listingId);
    expect(mineRow?.bidAmount).toBe(12);
    expect(mineRow?.highestBidderId).toBeUndefined();
    const leaderView = await auctions.browse(seller.realmId, second.id);
    const leading = leaderView.biddings?.find((entry) => entry.listingId === listed.listingId);
    expect(leading?.bidAmount).toBe(12);
    expect(leading?.highestBidderId).toBe(second.id);

    // Replaying the same command never charges the escrow twice.
    const replay = await assets.bidAuctionListing({
      characterId: second.id,
      commandId: secondCommand,
      realmId: second.realmId,
      listingId: listed.listingId,
      amount: 12,
    });
    expect(replay.deduplicated).toBe(true);
    expect(await balance(db, second.id)).toBe(48);
  });

  it('rejects invalid bids without moving gold', async () => {
    const seller = await createCharacter(db, 'warrior', { gold: 100 });
    const bidder = await createCharacter(db, 'mage', { gold: 50 });
    const poor = await createCharacter(db, 'taoist', { gold: 5 });
    const potion = await inventoryStack(db, seller.id, 'small_hp_potion');
    const listed = await assets.createAuctionListing({
      characterId: seller.id,
      commandId: command(),
      realmId: seller.realmId,
      itemId: potion.id,
      price: 30,
    });
    if (listed.listingId === null) {
      throw new Error('listing was not created');
    }
    const listingId = listed.listingId;
    const bid = (characterId: string, amount: number) =>
      assets.bidAuctionListing({
        characterId,
        commandId: command(),
        realmId: seller.realmId,
        listingId,
        amount,
      });

    await expect(bid(seller.id, 10)).rejects.toMatchObject({ code: 'AUCTION_BID_SELF' });
    await bid(bidder.id, 10);
    await expect(bid(bidder.id, 11)).rejects.toMatchObject({
      code: 'AUCTION_BID_ALREADY_HIGHEST',
    });
    await expect(bid(poor.id, 10)).rejects.toMatchObject({ code: 'AUCTION_BID_TOO_LOW' });
    await expect(bid(poor.id, 30)).rejects.toMatchObject({ code: 'AUCTION_BID_ABOVE_PRICE' });
    await expect(bid(poor.id, 11)).rejects.toMatchObject({ code: 'INSUFFICIENT_GOLD' });

    expect(await balance(db, bidder.id)).toBe(40);
    expect(await balance(db, poor.id)).toBe(5);

    // A due listing takes no more bids, even before the sweep settles it.
    await db
      .update(auctionListings)
      .set({ expiresAt: new Date(clock.getTime() - 1_000) })
      .where(eq(auctionListings.id, listed.listingId));
    await expect(bid(bidder.id, 13)).rejects.toMatchObject({
      code: 'AUCTION_LISTING_UNAVAILABLE',
    });
    await assets.settleAuctionListing(listed.listingId);
  });

  it('refunds the highest bid when someone buys out the listing', async () => {
    const seller = await createCharacter(db, 'warrior', { gold: 100 });
    const bidder = await createCharacter(db, 'mage', { gold: 50 });
    const buyer = await createCharacter(db, 'taoist', { gold: 100 });
    const potion = await inventoryStack(db, seller.id, 'small_hp_potion');
    const listed = await assets.createAuctionListing({
      characterId: seller.id,
      commandId: command(),
      realmId: seller.realmId,
      itemId: potion.id,
      price: 30,
    });
    if (listed.listingId === null) {
      throw new Error('listing was not created');
    }
    await assets.bidAuctionListing({
      characterId: bidder.id,
      commandId: command(),
      realmId: bidder.realmId,
      listingId: listed.listingId,
      amount: 10,
    });
    expect(await balance(db, bidder.id)).toBe(40);

    const purchase = await assets.buyAuctionListing({
      characterId: buyer.id,
      commandId: command(),
      realmId: buyer.realmId,
      listingId: listed.listingId,
    });
    expect(purchase.sale).toMatchObject({ price: 30, tax: 1, proceeds: 29 });
    expect(purchase.refund).toMatchObject({ characterId: bidder.id, amount: 10 });
    expect(await balance(db, bidder.id)).toBe(50);
    expect(await balance(db, buyer.id)).toBe(70);
    const bids = await db
      .select()
      .from(auctionBids)
      .where(eq(auctionBids.listingId, listed.listingId));
    expect(bids.map((bid) => bid.status)).toEqual(['outbid']);
  });

  it('refunds the highest bid when the seller cancels the listing', async () => {
    const seller = await createCharacter(db, 'warrior', { gold: 100 });
    const bidder = await createCharacter(db, 'mage', { gold: 50 });
    const potion = await inventoryStack(db, seller.id, 'small_hp_potion');
    const listed = await assets.createAuctionListing({
      characterId: seller.id,
      commandId: command(),
      realmId: seller.realmId,
      itemId: potion.id,
      price: 30,
    });
    if (listed.listingId === null) {
      throw new Error('listing was not created');
    }
    await assets.bidAuctionListing({
      characterId: bidder.id,
      commandId: command(),
      realmId: bidder.realmId,
      listingId: listed.listingId,
      amount: 10,
    });

    const cancelled = await assets.cancelAuctionListing({
      characterId: seller.id,
      commandId: command(),
      realmId: seller.realmId,
      listingId: listed.listingId,
    });
    expect(cancelled.returned?.listingId).toBe(listed.listingId);
    expect(cancelled.refund).toMatchObject({ characterId: bidder.id, amount: 10 });
    expect(await balance(db, bidder.id)).toBe(50);
    const bids = await db
      .select()
      .from(auctionBids)
      .where(eq(auctionBids.listingId, listed.listingId));
    expect(bids.map((bid) => bid.status)).toEqual(['cancelled']);
  });

  it('settles a due auction by mailing the item to the winner and gold to the seller', async () => {
    const seller = await createCharacter(db, 'warrior', { gold: 100 });
    const winner = await createCharacter(db, 'mage', { gold: 60 });
    const potion = await inventoryStack(db, seller.id, 'small_hp_potion');
    const listed = await assets.createAuctionListing({
      characterId: seller.id,
      commandId: command(),
      realmId: seller.realmId,
      itemId: potion.id,
      price: 100,
    });
    if (listed.listingId === null) {
      throw new Error('listing was not created');
    }
    await assets.bidAuctionListing({
      characterId: winner.id,
      commandId: command(),
      realmId: winner.realmId,
      listingId: listed.listingId,
      amount: 40,
    });
    await db
      .update(auctionListings)
      .set({ expiresAt: new Date(clock.getTime() - 1_000) })
      .where(eq(auctionListings.id, listed.listingId));

    // The seller cannot grab a listing that has a standing bid; settlement owns it.
    await expect(
      assets.claimAuctionListing({
        characterId: seller.id,
        commandId: command(),
        realmId: seller.realmId,
        listingId: listed.listingId,
      }),
    ).rejects.toMatchObject({ code: 'AUCTION_LISTING_UNAVAILABLE' });

    const outcomes = await settlement.settleDue({ realmId: seller.realmId, limit: 50 });
    const settled = outcomes.find((entry) => entry.listingId === listed.listingId);
    expect(settled).toMatchObject({
      kind: 'bid_won',
      sellerId: seller.id,
      winnerId: winner.id,
      amount: 40,
      tax: 2,
      proceeds: 38,
    });
    // A second pass finds nothing left to settle.
    const again = await settlement.settleDue({ realmId: seller.realmId, limit: 50 });
    expect(again.some((entry) => entry.listingId === listed.listingId)).toBe(false);

    const [row] = await db
      .select()
      .from(auctionListings)
      .where(eq(auctionListings.id, listed.listingId));
    expect(row).toMatchObject({
      status: 'sold',
      buyerCharacterId: winner.id,
      tax: 2,
      proceeds: 38,
    });
    const bids = await db
      .select()
      .from(auctionBids)
      .where(eq(auctionBids.listingId, listed.listingId));
    expect(bids.map((bid) => bid.status)).toEqual(['won']);

    const winnerMailbox = await mailService.list(winner.id);
    const wonMail = winnerMailbox.messages.find((entry) => entry.subject.includes('你拍得'));
    expect(wonMail?.attachments[0]?.item.templateId).toBe('small_hp_potion');
    if (wonMail === undefined) {
      throw new Error('winner mail is missing');
    }
    const claimed = await assets.claimMail({
      characterId: winner.id,
      commandId: command(),
      mailId: wonMail.mailId,
    });
    expect(claimed.items[0]).toMatchObject({ templateId: 'small_hp_potion', quantity: 3 });

    const sellerMailbox = await mailService.list(seller.id);
    const proceedsMail = sellerMailbox.messages.find((entry) => entry.subject.includes('拍卖成交'));
    expect(proceedsMail?.gold).toBe(38);
    if (proceedsMail === undefined) {
      throw new Error('seller proceeds mail is missing');
    }
    const goldClaim = await assets.claimMail({
      characterId: seller.id,
      commandId: command(),
      mailId: proceedsMail.mailId,
    });
    expect(goldClaim.gold).toBe(38);
    // Listing fee 2, then the tax-free proceeds arrive when the mail is claimed.
    expect(await balance(db, seller.id)).toBe(136);
    expect((await ledgerRows(db, seller.id)).at(-1)).toMatchObject({
      reason: 'mail_claim',
      delta: 38,
      balanceAfter: 136,
    });
    expect(await balance(db, winner.id)).toBe(20);
    const wonMails = await db
      .select()
      .from(mailMessages)
      .where(eq(mailMessages.sourceListingId, listed.listingId));
    expect(wonMails).toHaveLength(1);
  });

  it('rejects buying your own listing before touching gold or the item', async () => {
    const seller = await createCharacter(db, 'taoist', { gold: 100 });
    const potion = await inventoryStack(db, seller.id, 'small_mp_potion');
    const listed = await assets.createAuctionListing({
      characterId: seller.id,
      commandId: command(),
      realmId: seller.realmId,
      itemId: potion.id,
      price: 20,
    });
    if (listed.listingId === null) {
      throw new Error('listing was not created');
    }
    await expect(
      assets.buyAuctionListing({
        characterId: seller.id,
        commandId: command(),
        realmId: seller.realmId,
        listingId: listed.listingId,
      }),
    ).rejects.toMatchObject({ code: 'AUCTION_SELF_PURCHASE' });
    expect(await balance(db, seller.id)).toBe(99);
  });

  it('returns a cancelled listing to the bag without refunding the fee', async () => {
    const seller = await createCharacter(db, 'warrior', { gold: 100 });
    const potion = await inventoryStack(db, seller.id, 'small_hp_potion');
    const listed = await assets.createAuctionListing({
      characterId: seller.id,
      commandId: command(),
      realmId: seller.realmId,
      itemId: potion.id,
      price: 20,
    });
    if (listed.listingId === null) {
      throw new Error('listing was not created');
    }
    const cancel = await assets.cancelAuctionListing({
      characterId: seller.id,
      commandId: command(),
      realmId: seller.realmId,
      listingId: listed.listingId,
    });
    expect(cancel.returned?.listingId).toBe(listed.listingId);
    expect(
      cancel.snapshot.items.find((item) => item.templateId === 'small_hp_potion')?.quantity,
    ).toBe(3);
    expect(await balance(db, seller.id)).toBe(99);
    const [row] = await db
      .select()
      .from(auctionListings)
      .where(eq(auctionListings.id, listed.listingId));
    expect(row?.status).toBe('cancelled');
    expect(row?.claimedAt).not.toBeNull();
  });

  it('returns an expired listing to the seller by mail when nobody bid', async () => {
    const seller = await createCharacter(db, 'warrior', { gold: 100 });
    const buyer = await createCharacter(db, 'mage', { gold: 100 });
    const potion = await inventoryStack(db, seller.id, 'small_hp_potion');
    const listed = await assets.createAuctionListing({
      characterId: seller.id,
      commandId: command(),
      realmId: seller.realmId,
      itemId: potion.id,
      price: 20,
    });
    if (listed.listingId === null) {
      throw new Error('listing was not created');
    }

    clock = new Date(clock.getTime() + 73 * 60 * 60 * 1_000);
    // Browsing settles due listings instead of only marking them (ADR-064).
    const snapshot = await auctions.browse(seller.realmId, seller.id);
    expect(snapshot.listings.some((entry) => entry.listingId === listed.listingId)).toBe(false);
    expect(snapshot.mine.find((entry) => entry.listingId === listed.listingId)?.status).toBe(
      'expired',
    );

    await expect(
      assets.buyAuctionListing({
        characterId: buyer.id,
        commandId: command(),
        realmId: buyer.realmId,
        listingId: listed.listingId,
      }),
    ).rejects.toMatchObject({ code: 'AUCTION_LISTING_UNAVAILABLE' });

    // The item is already in the mailbox, so the manual claim has nothing left.
    await expect(
      assets.claimAuctionListing({
        characterId: seller.id,
        commandId: command(),
        realmId: seller.realmId,
        listingId: listed.listingId,
      }),
    ).rejects.toMatchObject({ code: 'AUCTION_LISTING_UNAVAILABLE' });

    const mail = await mailService.list(seller.id);
    const returned = mail.messages.find((entry) => entry.subject.includes('上架物品到期'));
    expect(returned?.attachments[0]?.item.templateId).toBe('small_hp_potion');
    expect(returned?.attachments[0]?.item.quantity).toBe(3);
    clock = new Date(Date.now() + 24 * 60 * 60 * 1_000);
  });

  it('enforces the content listing cap', async () => {
    const cappedContent: ContentBundle = {
      ...DEFAULT_CONTENT_BUNDLE,
      rules: {
        ...DEFAULT_CONTENT_BUNDLE.rules,
        auction: {
          ...(DEFAULT_CONTENT_BUNDLE.rules?.auction ?? {
            taxPermille: 50,
            listingFeePermille: 20,
            minListingFee: 1,
            durationHours: 72,
            rangeTiles: 3,
            maxListingsPerCharacter: 1,
          }),
          maxListingsPerCharacter: 1,
        },
      },
    };
    const cappedAssets = new AssetService(db, {
      now: () => clock,
      rng: () => 0,
      content: cappedContent,
    });
    const seller = await createCharacter(db, 'warrior', { gold: 100 });
    const hp = await inventoryStack(db, seller.id, 'small_hp_potion');
    const mp = await inventoryStack(db, seller.id, 'small_mp_potion');
    await cappedAssets.createAuctionListing({
      characterId: seller.id,
      commandId: command(),
      realmId: seller.realmId,
      itemId: hp.id,
      price: 20,
    });
    await expect(
      cappedAssets.createAuctionListing({
        characterId: seller.id,
        commandId: command(),
        realmId: seller.realmId,
        itemId: mp.id,
        price: 20,
      }),
    ).rejects.toMatchObject({ code: 'AUCTION_LIMIT_REACHED' });
  });

  it('rolls a cancel back when the bag has no slot for the returned stack', async () => {
    const seller = await createCharacter(db, 'warrior', { gold: 100 });
    const potion = await inventoryStack(db, seller.id, 'small_hp_potion');
    const listed = await assets.createAuctionListing({
      characterId: seller.id,
      commandId: command(),
      realmId: seller.realmId,
      itemId: potion.id,
      price: 20,
    });
    if (listed.listingId === null) {
      throw new Error('listing was not created');
    }
    const inventory = await db
      .select()
      .from(itemInstances)
      .where(
        and(eq(itemInstances.characterId, seller.id), eq(itemInstances.container, 'inventory')),
      );
    const used = new Set(inventory.map((row) => row.slotIndex));
    for (let slot = 0; slot < INVENTORY_CAPACITY; slot += 1) {
      if (used.has(slot)) {
        continue;
      }
      await db.insert(itemInstances).values({
        templateId: 'warrior_sword',
        characterId: seller.id,
        container: 'inventory',
        slotIndex: slot,
        quantity: 1,
      });
    }
    await expect(
      assets.cancelAuctionListing({
        characterId: seller.id,
        commandId: command(),
        realmId: seller.realmId,
        listingId: listed.listingId,
      }),
    ).rejects.toMatchObject({ code: 'INVENTORY_FULL' });
    const [row] = await db
      .select()
      .from(auctionListings)
      .where(eq(auctionListings.id, listed.listingId));
    expect(row?.status).toBe('active');
    const [item] = await db.select().from(itemInstances).where(eq(itemInstances.id, potion.id));
    expect(item?.container).toBe('auction');
  });

  it('does not let a character from another realm buy a listing', async () => {
    const seller = await createCharacter(db, 'warrior', { gold: 100 });
    const buyer = await createCharacter(db, 'mage', { gold: 100 });
    const potion = await inventoryStack(db, seller.id, 'small_hp_potion');
    const listed = await assets.createAuctionListing({
      characterId: seller.id,
      commandId: command(),
      realmId: seller.realmId,
      itemId: potion.id,
      price: 20,
    });
    if (listed.listingId === null) {
      throw new Error('listing was not created');
    }
    await expect(
      assets.buyAuctionListing({
        characterId: buyer.id,
        commandId: command(),
        realmId: randomUUID(),
        listingId: listed.listingId,
      }),
    ).rejects.toMatchObject({ code: 'AUCTION_LISTING_UNAVAILABLE' });
  });

  it('searches item names, filters by kind and pages the filtered market', async () => {
    const seller = await createCharacter(db, 'warrior');
    await insertActiveListings(db, seller, 25, {
      templateId: 'small_hp_potion',
      priceStart: 10,
      now: clock,
    });

    const first = await auctions.browse(seller.realmId, seller.id, {
      search: '金创药',
      sort: 'price_asc',
      page: 1,
    });
    expect(first.browse).toMatchObject({
      search: '金创药',
      category: 'all',
      sort: 'price_asc',
      page: 1,
      pageSize: 20,
    });
    expect(first.browse?.total).toBeGreaterThanOrEqual(25);
    expect(first.listings).toHaveLength(20);
    expect(first.listings.every((entry) => entry.item.name.includes('金创药'))).toBe(true);
    expect(first.listings.some((entry) => entry.sellerId === seller.id)).toBe(true);
    const prices = first.listings.map((entry) => entry.price);
    expect([...prices].sort((left, right) => left - right)).toEqual(prices);

    const second = await auctions.browse(seller.realmId, seller.id, {
      search: '金创药',
      sort: 'price_asc',
      page: 2,
    });
    // The realm market is shared by every test file, and a browse now settles
    // due listings, so the total can move by a row between two reads. The 25
    // rows this test seeded stay active, which is the property that matters.
    expect(second.browse?.total).toBeGreaterThanOrEqual(25);
    expect(second.listings.length).toBeGreaterThanOrEqual(5);
    expect(second.listings[0]?.price).toBeGreaterThanOrEqual(prices[prices.length - 1] ?? 0);
    expect(second.browse?.hasMore).toBe((second.browse?.total ?? 0) > 40);

    const deep = await auctions.browse(seller.realmId, seller.id, { page: 100 });
    expect(deep.listings).toEqual([]);
    expect(deep.browse).toMatchObject({ page: 100, hasMore: false });

    const miss = await auctions.browse(seller.realmId, seller.id, {
      search: 'zzz-no-such-item',
    });
    expect(miss.browse).toMatchObject({ total: 0, hasMore: false });
    expect(miss.listings).toEqual([]);
  });

  it('filters by item category and keeps the filter in the snapshot echo', async () => {
    const seller = await createCharacter(db, 'warrior');
    await insertActiveListings(db, seller, 1, {
      templateId: 'warrior_sword',
      priceStart: 30,
      now: clock,
    });

    const weapons = await auctions.browse(seller.realmId, seller.id, { category: 'weapon' });
    expect(weapons.browse).toMatchObject({ category: 'weapon', sort: 'newest', page: 1 });
    expect(weapons.browse?.total).toBeGreaterThanOrEqual(1);
    expect(weapons.listings.every((entry) => entry.item.kind === 'weapon')).toBe(true);
    expect(weapons.listings.some((entry) => entry.sellerId === seller.id)).toBe(true);

    const consumables = await auctions.browse(seller.realmId, seller.id, {
      category: 'consumable',
    });
    expect(consumables.listings.every((entry) => entry.item.kind === 'consumable')).toBe(true);
    expect(consumables.listings.some((entry) => entry.sellerId === seller.id)).toBe(false);
  });
});
