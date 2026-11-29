import { z } from 'zod';

import { npcIdSchema } from './auction';
import { characterNameSchema } from './character';
import { itemViewSchema } from './economy';

/**
 * Town mailbox wire contract (ADR-062, ADR-063). Mail is the offline delivery
 * path for items and gold: expired auction listings are returned by mail, and
 * players can send letters with attachments to anyone in the same realm.
 */

/** Messages returned by one mailbox open, newest first; also the mailbox cap. */
export const MAIL_PAGE_LIMIT = 50;
/** A full mailbox refuses new player mail until the recipient makes room. */
export const MAIL_MAX_MESSAGES = MAIL_PAGE_LIMIT;
/** Hard wire bound for one message's attachments. */
export const MAIL_MAX_ATTACHMENTS = 8;
/** Client-side hint for the town NPC; the server enforces the same radius. */
export const MAIL_DEFAULT_RANGE_TILES = 3;
export const MAIL_SUBJECT_MAX_LENGTH = 60;
export const MAIL_BODY_MAX_LENGTH = 500;
/** Defensive bound; system mail never carries more than this. */
export const MAIL_MAX_GOLD = 1_000_000;

export const MAIL_SENDERS = ['system', 'auction', 'player'] as const;
export const mailSenderSchema = z.enum(MAIL_SENDERS);
export type MailSender = z.infer<typeof mailSenderSchema>;

export const mailAttachmentViewSchema = z
  .object({
    itemId: z.uuid(),
    item: itemViewSchema,
  })
  .strict();

export type MailAttachmentView = z.infer<typeof mailAttachmentViewSchema>;

/**
 * One message as the panel renders it. `claimedAt` is set when the whole
 * message (gold and every attachment) has been taken; only then may it be
 * deleted, so an unread attachment can never be destroyed by accident.
 */
export const mailMessageViewSchema = z
  .object({
    mailId: z.uuid(),
    sender: mailSenderSchema,
    senderName: z.string().min(1).max(32),
    subject: z.string().min(1).max(MAIL_SUBJECT_MAX_LENGTH),
    /** Player letters may be attachment-only; system mail always has text. */
    body: z.string().max(MAIL_BODY_MAX_LENGTH),
    gold: z.number().int().min(0).max(MAIL_MAX_GOLD),
    attachments: z.array(mailAttachmentViewSchema).max(MAIL_MAX_ATTACHMENTS),
    createdAt: z.number().nonnegative(),
    readAt: z.number().nonnegative().optional(),
    claimedAt: z.number().nonnegative().optional(),
  })
  .strict();

export type MailMessageView = z.infer<typeof mailMessageViewSchema>;

export const mailSnapshotSchema = z
  .object({
    messages: z.array(mailMessageViewSchema).max(MAIL_PAGE_LIMIT),
    unreadCount: z.number().int().min(0).max(MAIL_PAGE_LIMIT),
    serverTime: z.number().nonnegative(),
  })
  .strict();

export type MailSnapshot = z.infer<typeof mailSnapshotSchema>;

const mailCommandBase = {
  protocolVersion: z.number().int().positive(),
  commandId: z.uuid(),
  clientSequence: z.number().int().min(0).max(2_147_483_647),
  npcId: npcIdSchema,
};

export const mailListCommandSchema = z.object({ ...mailCommandBase }).strict();

export type MailListCommand = z.infer<typeof mailListCommandSchema>;

export const mailReadCommandSchema = z
  .object({
    ...mailCommandBase,
    mailId: z.uuid(),
  })
  .strict();

export type MailReadCommand = z.infer<typeof mailReadCommandSchema>;

/** Takes every attachment and the gold in one transaction (or rolls back). */
export const mailClaimCommandSchema = z
  .object({
    ...mailCommandBase,
    mailId: z.uuid(),
  })
  .strict();

export type MailClaimCommand = z.infer<typeof mailClaimCommandSchema>;

/** Only claimed or empty messages can be deleted. */
export const mailDeleteCommandSchema = z
  .object({
    ...mailCommandBase,
    mailId: z.uuid(),
  })
  .strict();

export type MailDeleteCommand = z.infer<typeof mailDeleteCommandSchema>;

/**
 * Player-to-player letter (ADR-063). The recipient is resolved by normalized
 * character name inside the sender's realm, so an offline teammate is a valid
 * recipient. Items are whole inventory stacks; the server recomputes whether
 * each template is tradeable and whether the sender owns it.
 */
export const mailSendCommandSchema = z
  .object({
    ...mailCommandBase,
    recipientName: characterNameSchema,
    subject: z.string().trim().max(MAIL_SUBJECT_MAX_LENGTH).optional(),
    body: z.string().trim().max(MAIL_BODY_MAX_LENGTH).optional(),
    gold: z.number().int().min(0).max(MAIL_MAX_GOLD).default(0),
    itemIds: z
      .array(z.uuid())
      .max(MAIL_MAX_ATTACHMENTS)
      .refine((ids) => new Set(ids).size === ids.length, 'Duplicate attachment')
      .default([]),
  })
  .strict();

export type MailSendCommand = z.infer<typeof mailSendCommandSchema>;
