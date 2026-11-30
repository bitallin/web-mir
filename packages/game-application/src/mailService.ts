import {
  MAIL_PAGE_LIMIT,
  type ContentBundle,
  type MailMessageView,
  type MailSnapshot,
} from '@web-legend/contracts';
import {
  itemInstances,
  mailAttachments,
  mailMessages,
  type Database,
  type ItemInstance,
  type MailMessage,
} from '@web-legend/persistence';
import { and, asc, count, desc, eq, inArray, isNull } from 'drizzle-orm';

import { AuctionSettlementService } from './auctionSettlement';
import { SocialError } from './errors';
import { itemViewFromSnapshot } from './itemView';

export type MailServiceOptions = {
  database: Database;
  content: ContentBundle;
  now?: () => Date;
  /** Shared with the auction panel and the background sweep (ADR-064). */
  settlement?: Pick<AuctionSettlementService, 'settleDue'>;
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
  private readonly settlement: Pick<AuctionSettlementService, 'settleDue'>;

  constructor(options: MailServiceOptions) {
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

  async list(characterId: string): Promise<MailSnapshot> {
    const now = this.now();
    // Settle this player's own due listings (seller returns, winning bids) so
    // opening the mailbox always shows the current outcome (ADR-064).
    await this.settlement.settleDue({ sellerCharacterId: characterId, limit: MAIL_PAGE_LIMIT });
    await this.settlement.settleDue({ bidderCharacterId: characterId, limit: MAIL_PAGE_LIMIT });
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
