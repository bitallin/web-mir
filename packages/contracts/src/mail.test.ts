import { describe, expect, it } from 'vitest';

import type { ItemView } from './economy';
import {
  MAIL_MAX_ATTACHMENTS,
  mailClaimCommandSchema,
  mailDeleteCommandSchema,
  mailListCommandSchema,
  mailReadCommandSchema,
  mailSendCommandSchema,
  mailSnapshotSchema,
  type MailMessageView,
  type MailSnapshot,
} from './mail';

const commandBase = {
  protocolVersion: 1,
  commandId: '018f1a6e-7a3c-7c8b-9d4e-6f2a1b3c4d5e',
  clientSequence: 4,
  npcId: 'town_mailbox',
};

function itemView(): ItemView {
  return {
    itemId: '018f1a6e-7a3c-7c8b-9d4e-6f2a1b3c4d61',
    templateId: 'small_hp_potion',
    name: '金创药',
    kind: 'consumable',
    quantity: 3,
    levelRequirement: 1,
    attackBonus: 0,
    defenseBonus: 0,
    maxHpBonus: 0,
    maxMpBonus: 0,
    healHp: 40,
    healMp: 0,
    tradeable: true,
  };
}

function messageView(): MailMessageView {
  return {
    mailId: '018f1a6e-7a3c-7c8b-9d4e-6f2a1b3c4d60',
    sender: 'auction',
    senderName: '拍卖行',
    subject: '上架物品到期：金创药 ×3',
    body: '你上架的物品未在期限内售出，已由拍卖行寄回。',
    gold: 0,
    attachments: [{ itemId: itemView().itemId, item: itemView() }],
    createdAt: 1_800_000_000_000,
  };
}

function snapshot(): MailSnapshot {
  return {
    messages: [messageView()],
    unreadCount: 1,
    serverTime: 1_800_000_000_000,
  };
}

describe('mail snapshot contract', () => {
  it('accepts a system auction return with one attachment', () => {
    expect(mailSnapshotSchema.parse(snapshot())).toMatchObject({ unreadCount: 1 });
  });

  it('accepts a player letter with an empty body', () => {
    const payload = {
      ...snapshot(),
      messages: [{ ...messageView(), sender: 'player', senderName: '老兵', body: '' }],
    };
    expect(mailSnapshotSchema.safeParse(payload).success).toBe(true);
  });

  it('rejects an unknown sender', () => {
    const payload = {
      ...snapshot(),
      messages: [{ ...messageView(), sender: 'trade' }],
    };
    expect(mailSnapshotSchema.safeParse(payload).success).toBe(false);
  });

  it('rejects an attachment count above the wire bound', () => {
    const attachments = Array.from({ length: 9 }, (_, index) => ({
      itemId: `018f1a6e-7a3c-7c8b-9d4e-6f2a1b3c4d6${String(index)}`,
      item: itemView(),
    }));
    const payload = {
      ...snapshot(),
      messages: [{ ...messageView(), attachments }],
    };
    expect(mailSnapshotSchema.safeParse(payload).success).toBe(false);
  });
});

describe('mail commands', () => {
  const mailId = '018f1a6e-7a3c-7c8b-9d4e-6f2a1b3c4d60';

  it('accepts list, read, claim and delete intents', () => {
    expect(mailListCommandSchema.safeParse(commandBase).success).toBe(true);
    expect(mailReadCommandSchema.safeParse({ ...commandBase, mailId }).success).toBe(true);
    expect(mailClaimCommandSchema.safeParse({ ...commandBase, mailId }).success).toBe(true);
    expect(mailDeleteCommandSchema.safeParse({ ...commandBase, mailId }).success).toBe(true);
  });

  it('rejects client-supplied rewards or unknown fields', () => {
    expect(mailClaimCommandSchema.safeParse({ ...commandBase, mailId, gold: 999 }).success).toBe(
      false,
    );
    expect(mailListCommandSchema.safeParse({ ...commandBase, npcId: 'Bad NPC' }).success).toBe(
      false,
    );
  });

  it('accepts a player letter and defaults gold and attachments', () => {
    const parsed = mailSendCommandSchema.parse({
      ...commandBase,
      recipientName: '  老兵  ',
    });
    expect(parsed.recipientName).toBe('老兵');
    expect(parsed.gold).toBe(0);
    expect(parsed.itemIds).toEqual([]);

    const full = mailSendCommandSchema.parse({
      ...commandBase,
      recipientName: '老兵',
      subject: '还你的剑',
      body: '',
      gold: 25,
      itemIds: [itemView().itemId],
    });
    expect(full.gold).toBe(25);
    expect(full.itemIds).toHaveLength(1);
  });

  it('rejects duplicate, too many, or malformed attachments', () => {
    const itemId = itemView().itemId;
    expect(
      mailSendCommandSchema.safeParse({
        ...commandBase,
        recipientName: '老兵',
        itemIds: [itemId, itemId],
      }).success,
    ).toBe(false);

    const tooMany = Array.from({ length: MAIL_MAX_ATTACHMENTS + 1 }, (_, index) => ({
      ...itemView(),
      itemId: `018f1a6e-7a3c-7c8b-9d4e-6f2a1b3c4d${String(index).padStart(2, '0')}`,
    })).map((item) => item.itemId);
    expect(
      mailSendCommandSchema.safeParse({
        ...commandBase,
        recipientName: '老兵',
        itemIds: tooMany,
      }).success,
    ).toBe(false);
    expect(
      mailSendCommandSchema.safeParse({
        ...commandBase,
        recipientName: '老兵',
        itemIds: ['not-a-uuid'],
      }).success,
    ).toBe(false);
  });

  it('rejects negative gold, over-limit gold and client-added fields', () => {
    expect(
      mailSendCommandSchema.safeParse({ ...commandBase, recipientName: '老兵', gold: -1 }).success,
    ).toBe(false);
    expect(
      mailSendCommandSchema.safeParse({
        ...commandBase,
        recipientName: '老兵',
        gold: 1_000_001,
      }).success,
    ).toBe(false);
    expect(
      mailSendCommandSchema.safeParse({
        ...commandBase,
        recipientName: '老兵',
        sender: 'gm',
      }).success,
    ).toBe(false);
  });
});
