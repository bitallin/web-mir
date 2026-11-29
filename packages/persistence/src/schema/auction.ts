import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { characters } from './characters';
import { itemInstances } from './items';
import { realms } from './realms';

export const AUCTION_LISTING_STATUSES = ['active', 'sold', 'cancelled', 'expired'] as const;
export type AuctionListingStatus = (typeof AUCTION_LISTING_STATUSES)[number];

/**
 * One item offered at the realm auction house (ADR-062). While a listing is
 * active its item instance lives in the `auction` container and belongs to the
 * seller; escrow means no code path can equip, use, sell or trade it. The item
 * snapshot columns keep history readable even after a stack was merged into a
 * buyer's bag and the instance row was deleted.
 */
export const auctionListings = pgTable(
  'auction_listings',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    realmId: uuid('realm_id')
      .notNull()
      .references(() => realms.id, { onDelete: 'cascade' }),
    sellerCharacterId: uuid('seller_character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    itemInstanceId: uuid('item_instance_id').references(() => itemInstances.id, {
      onDelete: 'set null',
    }),
    itemTemplateId: text('item_template_id').notNull(),
    itemQuantity: integer('item_quantity').notNull(),
    itemEnhancementLevel: integer('item_enhancement_level').notNull().default(0),
    price: integer('price').notNull(),
    status: text('status', { enum: AUCTION_LISTING_STATUSES }).notNull().default('active'),
    buyerCharacterId: uuid('buyer_character_id').references(() => characters.id, {
      onDelete: 'set null',
    }),
    tax: integer('tax').notNull().default(0),
    proceeds: integer('proceeds').notNull().default(0),
    soldAt: timestamp('sold_at', { withTimezone: true }),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // One active listing per physical item; sold history may share the instance
    // with a later listing by the buyer.
    uniqueIndex('auction_listings_active_item_unique')
      .on(table.itemInstanceId)
      .where(sql`${table.status} = 'active'`),
    index('auction_listings_realm_status_idx').on(table.realmId, table.status, table.createdAt),
    index('auction_listings_seller_idx').on(table.sellerCharacterId, table.createdAt),
    check('auction_listings_price_check', sql`${table.price} > 0`),
    check('auction_listings_quantity_check', sql`${table.itemQuantity} > 0`),
    check(
      'auction_listings_enhancement_check',
      sql`${table.itemEnhancementLevel} >= 0 AND ${table.itemEnhancementLevel} <= 10`,
    ),
    check(
      'auction_listings_status_check',
      sql`${table.status} IN ('active', 'sold', 'cancelled', 'expired')`,
    ),
    check('auction_listings_tax_check', sql`${table.tax} >= 0 AND ${table.proceeds} >= 0`),
  ],
);

export type AuctionListing = typeof auctionListings.$inferSelect;
export type NewAuctionListing = typeof auctionListings.$inferInsert;
