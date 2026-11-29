import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { auctionListings } from './auction';
import { characters } from './characters';
import { itemInstances } from './items';

export const MAIL_SENDER_KINDS = ['system', 'auction', 'player'] as const;
export type MailSenderKind = (typeof MAIL_SENDER_KINDS)[number];

/**
 * One mailbox message (ADR-062). Gold is held by the message until the owner
 * claims it, so an offline player can be paid without a wallet write at send
 * time. Attachments are item instances parked in the `mail` container; the
 * claim transaction is the only path that moves them into a bag.
 */
export const mailMessages = pgTable(
  'mail_messages',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    recipientCharacterId: uuid('recipient_character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    sender: text('sender', { enum: MAIL_SENDER_KINDS }).notNull().default('system'),
    senderName: text('sender_name').notNull(),
    /**
     * Set for player letters only; the display name above is the snapshot, so
     * deleting the sender's character leaves the letter readable (ADR-063).
     */
    senderCharacterId: uuid('sender_character_id').references(() => characters.id, {
      onDelete: 'set null',
    }),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    gold: integer('gold').notNull().default(0),
    /**
     * The auction listing this mail returns. The unique partial index makes
     * "one expired listing, one mail" a database invariant, so a retried
     * conversion cannot duplicate the attachment.
     */
    sourceListingId: uuid('source_listing_id').references(() => auctionListings.id, {
      onDelete: 'set null',
    }),
    readAt: timestamp('read_at', { withTimezone: true }),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('mail_messages_source_listing_unique')
      .on(table.sourceListingId)
      .where(sql`${table.sourceListingId} IS NOT NULL`),
    index('mail_messages_recipient_idx').on(
      table.recipientCharacterId,
      table.deletedAt,
      table.createdAt,
    ),
    check('mail_messages_gold_check', sql`${table.gold} >= 0 AND ${table.gold} <= 1000000`),
    check('mail_messages_sender_check', sql`${table.sender} IN ('system', 'auction', 'player')`),
    index('mail_messages_sender_character_idx')
      .on(table.senderCharacterId)
      .where(sql`${table.senderCharacterId} IS NOT NULL`),
  ],
);

export type MailMessage = typeof mailMessages.$inferSelect;
export type NewMailMessage = typeof mailMessages.$inferInsert;

/**
 * Attachment rows give the message a stable order and prove an item in the
 * `mail` container belongs to a message. The item instance remains the single
 * asset row; this table only points at it (ADR-062).
 */
export const mailAttachments = pgTable(
  'mail_attachments',
  {
    mailMessageId: uuid('mail_message_id')
      .notNull()
      .references(() => mailMessages.id, { onDelete: 'cascade' }),
    itemInstanceId: uuid('item_instance_id')
      .notNull()
      .references(() => itemInstances.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.mailMessageId, table.position] }),
    uniqueIndex('mail_attachments_item_unique').on(table.itemInstanceId),
    check(
      'mail_attachments_position_check',
      sql`${table.position} >= 0 AND ${table.position} <= 7`,
    ),
  ],
);

export type MailAttachment = typeof mailAttachments.$inferSelect;
export type NewMailAttachment = typeof mailAttachments.$inferInsert;
