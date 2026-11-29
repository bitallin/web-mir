import {
  MAIL_PAGE_LIMIT,
  type ContentBundle,
  type MailMessageView,
  type MailSnapshot,
} from '@web-legend/contracts';
import {
  auctionListings,
  itemInstances,
  mailAttachments,
  mailMessages,
  type Database,
  type ItemInstance,
  type MailMessage,
} from '@web-legend/persistence';
import { and, asc, count, desc, eq, inArray, isNull, lte, sql } from 'drizzle-orm';

import { SocialError } from './errors';
import { itemViewFromSnapshot } from './itemView';

export type MailServiceOptions = {
  database: Database;
  content: ContentBundle;
  now?: () => Date;
};

/**
 * Read side of the town mailbox and the bridge from expired auction listings
 * to mail (ADR-062). The claim that moves gold and items into a bag lives in
 * `AssetService`; this service only converts escrow, marks read and hides
 * empty messages. It never runs inside a tick.
 */
export class MailService {
  private readonly db: Database;
  private readonly content: ContentBundle;
  private readonly now: () => Date;

  constructor(options: MailServiceOptions) {
    this.db = options.database;
    this.content = options.content;
    this.now = options.now ?? (() => new Date());
  }

  async list(characterId: string): Promise<MailSnapshot> {
    const now = this.now();
    await this.returnExpiredAuctions(characterId, now);
    const messages = await this.db
      .select()
      .from(mailMessages)
      .where(
        and(eq(mailMessages.recipientCharacterId, characterId), isNull(mailMessages.deletedAt)),
      )
      .orderBy(desc(mailMessages.createdAt))
      .limit(MAIL_PAGE_LIMIT);

    const attachmentsByMail = await this.loadAttachments(messages.map((message) => message.id));
    const views = messages
      .map((message) => this.messageView(message, attachmentsByMail.get(message.id) ?? []))
      .filter((view): view is MailMessageView => view !== null);
    return {
      messages: views,
      unreadCount: messages.filter((message) => message.readAt === null).length,
      serverTime: now.getTime(),
    };
  }

  /** Opening a message clears its unread dot; repeated calls are harmless. */
  async markRead(characterId: string, mailId: string): Promise<MailSnapshot> {
    const now = this.now();
    await this.db
      .update(mailMessages)
      .set({ readAt: now, updatedAt: now })
      .where(
        and(
          eq(mailMessages.id, mailId),
          eq(mailMessages.recipientCharacterId, characterId),
          isNull(mailMessages.deletedAt),
          isNull(mailMessages.readAt),
        ),
      );
    return this.list(characterId);
  }

  /**
   * Hides a message. Anything still carrying gold or an attachment must be
   * claimed first, so a player cannot delete an item by accident.
   */
  async delete(characterId: string, mailId: string): Promise<MailSnapshot> {
    const now = this.now();
    await this.db.transaction(async (tx) => {
      const [message] = await tx
        .select()
        .from(mailMessages)
        .where(
          and(
            eq(mailMessages.id, mailId),
            eq(mailMessages.recipientCharacterId, characterId),
            isNull(mailMessages.deletedAt),
          ),
        )
        .for('update');
      if (message === undefined) {
        throw new SocialError('MAIL_NOT_FOUND');
      }
      if (message.claimedAt === null) {
        const [attachments] = await tx
          .select({ value: count() })
          .from(mailAttachments)
          .where(eq(mailAttachments.mailMessageId, mailId));
        if (message.gold > 0 || (attachments?.value ?? 0) > 0) {
          throw new SocialError('MAIL_NOT_CLAIMED');
        }
      }
      await tx
        .update(mailMessages)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(mailMessages.id, mailId));
    });
    return this.list(characterId);
  }

  /**
   * Expired auction listings become mail instead of staying in escrow until
   * the seller happens to browse the auction house (TD-ECO-17). Conversion is
   * lazy but idempotent: the listing row is locked, and the unique
   * `source_listing_id` index is the database-level backstop.
   */
  private async returnExpiredAuctions(characterId: string, now: Date): Promise<void> {
    const expired = await this.db
      .select({ id: auctionListings.id })
      .from(auctionListings)
      .where(
        and(
          eq(auctionListings.sellerCharacterId, characterId),
          eq(auctionListings.status, 'active'),
          lte(auctionListings.expiresAt, now),
          isNull(auctionListings.claimedAt),
        ),
      )
      .limit(MAIL_PAGE_LIMIT);
    for (const listing of expired) {
      await this.db.transaction(async (tx) => {
        const [locked] = await tx
          .select()
          .from(auctionListings)
          .where(eq(auctionListings.id, listing.id))
          .for('update');
        if (
          locked === undefined ||
          locked.status !== 'active' ||
          locked.claimedAt !== null ||
          locked.expiresAt.getTime() > now.getTime()
        ) {
          return;
        }
        const [alreadySent] = await tx
          .select({ id: mailMessages.id })
          .from(mailMessages)
          .where(eq(mailMessages.sourceListingId, locked.id))
          .limit(1);
        if (alreadySent !== undefined) {
          await tx
            .update(auctionListings)
            .set({ status: 'expired', claimedAt: now, updatedAt: now })
            .where(eq(auctionListings.id, locked.id));
          return;
        }
        const itemInstanceId = locked.itemInstanceId;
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
          item.characterId !== characterId ||
          item.container !== 'auction'
        ) {
          // The item is gone; leave the listing expired and unclaimed so a
          // future repair can see it instead of silently dropping the row.
          await tx
            .update(auctionListings)
            .set({ status: 'expired', updatedAt: now })
            .where(eq(auctionListings.id, locked.id));
          return;
        }
        const definition = this.content.items[item.templateId];
        const itemName = definition?.name ?? item.templateId;
        const [mail] = await tx
          .insert(mailMessages)
          .values({
            recipientCharacterId: characterId,
            sender: 'auction',
            senderName: '拍卖行',
            subject: `上架物品到期：${itemName} ×${String(item.quantity)}`,
            body: '你上架的物品未在期限内售出，已由拍卖行寄回。请到主城邮箱领取。',
            gold: 0,
            sourceListingId: locked.id,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: mailMessages.id });
        if (mail === undefined) {
          throw new SocialError('SERVICE_UNAVAILABLE');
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
        await tx
          .update(auctionListings)
          .set({ status: 'expired', claimedAt: now, updatedAt: now })
          .where(eq(auctionListings.id, locked.id));
      });
    }
  }

  private async loadAttachments(
    mailIds: string[],
  ): Promise<Map<string, { item: ItemInstance; position: number }[]>> {
    const byMail = new Map<string, { item: ItemInstance; position: number }[]>();
    if (mailIds.length === 0) {
      return byMail;
    }
    const rows = await this.db
      .select({ attachment: mailAttachments, item: itemInstances })
      .from(mailAttachments)
      .innerJoin(itemInstances, eq(itemInstances.id, mailAttachments.itemInstanceId))
      .where(inArray(mailAttachments.mailMessageId, mailIds))
      .orderBy(asc(mailAttachments.position));
    for (const row of rows) {
      const list = byMail.get(row.attachment.mailMessageId) ?? [];
      list.push({ item: row.item, position: row.attachment.position });
      byMail.set(row.attachment.mailMessageId, list);
    }
    return byMail;
  }

  private messageView(
    message: MailMessage,
    attachments: readonly { item: ItemInstance; position: number }[],
  ): MailMessageView | null {
    const enhancementRule = this.content.rules?.enhancement;
    const mapped = attachments
      .slice()
      .sort((left, right) => left.position - right.position)
      .map(({ item }) => {
        const definition = this.content.items[item.templateId];
        if (definition === undefined) {
          return null;
        }
        return {
          itemId: item.id,
          item: itemViewFromSnapshot(
            {
              itemId: item.id,
              templateId: item.templateId,
              quantity: item.quantity,
              enhancementLevel: item.enhancementLevel,
            },
            this.content.items,
            enhancementRule,
          ),
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
    return {
      mailId: message.id,
      sender: message.sender,
      senderName: message.senderName,
      subject: message.subject,
      body: message.body,
      gold: message.gold,
      attachments: mapped,
      createdAt: message.createdAt.getTime(),
      ...(message.readAt === null ? {} : { readAt: message.readAt.getTime() }),
      ...(message.claimedAt === null ? {} : { claimedAt: message.claimedAt.getTime() }),
    };
  }
}
