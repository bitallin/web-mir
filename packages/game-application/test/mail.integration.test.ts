import { randomUUID } from 'node:crypto';

import { INVENTORY_CAPACITY, MAIL_MAX_MESSAGES } from '@web-legend/contracts';
import { DEFAULT_CONTENT_BUNDLE, STARTER_KIT, combatStatsFor } from '@web-legend/game-domain';
import {
  auctionListings,
  createDatabase,
  currencyLedger,
  insertAccount,
  insertCharacterWithItems,
  itemInstances,
  mailAttachments,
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

import { AssetService, MailService, SocialError, type AssetError } from '../src/index';

const databaseUrl = process.env.DATABASE_URL;
const PASSWORD_HASH = 'mail-test-hash';
const REALM_CODE = 'classic-01';

function requireDatabaseUrl(): string {
  if (databaseUrl === undefined || databaseUrl.length === 0) {
    throw new Error('DATABASE_URL is required for mail application integration tests');
  }
  return databaseUrl;
}

let sequence = 0;

function suffix(): string {
  sequence += 1;
  return `${randomUUID().replace(/-/gu, '').slice(0, 6)}${sequence.toString(36)}`;
}

function command(): string {
  return randomUUID();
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
    username: `mail_${token}`.slice(0, 24),
    usernameNormalized: `mail_${token}`.slice(0, 24),
    passwordHash: PASSWORD_HASH,
  });
  const stats = combatStatsFor(classId, 1);
  return insertCharacterWithItems(
    db,
    {
      accountId: account.id,
      realmId: realm.id,
      name: `M${token}`.slice(0, 12),
      nameNormalized: `m${token}`.slice(0, 12).toLowerCase(),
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

async function insertMail(
  db: Database,
  recipientCharacterId: string,
  options: {
    gold?: number;
    attachment?: { templateId: string; quantity: number };
    subject?: string;
  } = {},
): Promise<{ mailId: string; itemId: string | null }> {
  const now = new Date();
  const [mail] = await db
    .insert(mailMessages)
    .values({
      recipientCharacterId,
      sender: 'system',
      senderName: '系统',
      subject: options.subject ?? '测试邮件',
      body: '测试邮件正文。',
      gold: options.gold ?? 0,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: mailMessages.id });
  if (mail === undefined) {
    throw new Error('failed to insert mail');
  }
  let itemId: string | null = null;
  if (options.attachment !== undefined) {
    const [item] = await db
      .insert(itemInstances)
      .values({
        templateId: options.attachment.templateId,
        characterId: recipientCharacterId,
        container: 'mail',
        quantity: options.attachment.quantity,
      })
      .returning({ id: itemInstances.id });
    if (item === undefined) {
      throw new Error('failed to insert mail attachment');
    }
    await db.insert(mailAttachments).values({
      mailMessageId: mail.id,
      itemInstanceId: item.id,
      position: 0,
    });
    itemId = item.id;
  }
  return { mailId: mail.id, itemId };
}

describe.runIf(databaseUrl !== undefined)('mailbox with PostgreSQL', () => {
  let handle: DatabaseHandle;
  let db: Database;
  let assets: AssetService;
  let mail: MailService;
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
    mail = new MailService({
      database: db,
      content: DEFAULT_CONTENT_BUNDLE,
      now: () => clock,
    });
  });

  afterAll(async () => {
    await handle.close();
  });

  it('returns an expired listing by mail and claims it back exactly once', async () => {
    const character = await createCharacter(db, 'warrior', { gold: 100 });
    const [realm] = await db.select().from(realms).where(eq(realms.code, REALM_CODE)).limit(1);
    if (realm === undefined) {
      throw new Error('test realm is missing');
    }
    const stack = await inventoryStack(db, character.id, 'small_hp_potion');
    const listed = await assets.createAuctionListing({
      characterId: character.id,
      commandId: command(),
      realmId: realm.id,
      itemId: stack.id,
      price: 20,
    });
    expect(listed.fee).toBe(1);
    expect(await balance(db, character.id)).toBe(99);

    clock = new Date(clock.getTime() + 73 * 60 * 60 * 1_000);
    const snapshot = await mail.list(character.id);
    expect(snapshot.unreadCount).toBe(1);
    expect(snapshot.messages).toHaveLength(1);
    expect(snapshot.messages[0]?.sender).toBe('auction');
    expect(snapshot.messages[0]?.attachments[0]?.item.templateId).toBe('small_hp_potion');

    const [item] = await db.select().from(itemInstances).where(eq(itemInstances.id, stack.id));
    expect(item?.container).toBe('mail');
    const [listing] = await db
      .select()
      .from(auctionListings)
      .where(eq(auctionListings.id, listed.listingId ?? ''));
    expect(listing?.status).toBe('expired');
    expect(listing?.claimedAt).not.toBeNull();

    // A second open must not mail the same listing again.
    const again = await mail.list(character.id);
    expect(again.messages).toHaveLength(1);

    const read = await mail.markRead(character.id, again.messages[0]?.mailId ?? '');
    expect(read.unreadCount).toBe(0);
    expect(read.messages[0]?.readAt).toBeDefined();

    const outcome = await assets.claimMail({
      characterId: character.id,
      commandId: command(),
      mailId: again.messages[0]?.mailId ?? '',
    });
    expect(outcome.gold).toBe(0);
    expect(outcome.items).toEqual([
      { templateId: 'small_hp_potion', name: '金创药', quantity: stack.quantity },
    ]);
    const restored = outcome.snapshot.items.find((entry) => entry.templateId === 'small_hp_potion');
    expect(restored?.quantity).toBe(stack.quantity);
    expect(await balance(db, character.id)).toBe(99);

    const ledger = await db
      .select()
      .from(currencyLedger)
      .where(eq(currencyLedger.characterId, character.id));
    expect(ledger.map((row) => row.reason)).toContain('auction_fee');
    expect(ledger.some((row) => row.reason === 'mail_claim')).toBe(false);

    const claimed = await mail.list(character.id);
    expect(claimed.messages[0]?.claimedAt).toBeDefined();
    expect(claimed.messages[0]?.attachments).toHaveLength(0);

    const replay = await assets.claimMail({
      characterId: character.id,
      commandId: command(),
      mailId: again.messages[0]?.mailId ?? '',
    });
    expect(replay.deduplicated).toBe(true);
    expect(replay.items).toEqual([]);
  });

  it('credits gold held by mail once and records a ledger row', async () => {
    const character = await createCharacter(db, 'mage');
    const { mailId } = await insertMail(db, character.id, { gold: 75, subject: '拍卖所得' });

    const outcome = await assets.claimMail({
      characterId: character.id,
      commandId: command(),
      mailId,
    });
    expect(outcome.gold).toBe(75);
    expect(await balance(db, character.id)).toBe(75);

    const ledger = await db
      .select()
      .from(currencyLedger)
      .where(eq(currencyLedger.characterId, character.id));
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({
      reason: 'mail_claim',
      delta: 75,
      balanceAfter: 75,
      referenceId: mailId,
    });

    const replay = await assets.claimMail({
      characterId: character.id,
      commandId: command(),
      mailId,
    });
    expect(replay.deduplicated).toBe(true);
    expect(await balance(db, character.id)).toBe(75);
  });

  it('rolls the whole claim back when the bag is full', async () => {
    const character = await createCharacter(db, 'taoist');
    await db
      .delete(itemInstances)
      .where(
        and(eq(itemInstances.characterId, character.id), eq(itemInstances.container, 'inventory')),
      );
    for (let slot = 0; slot < INVENTORY_CAPACITY; slot += 1) {
      await db.insert(itemInstances).values({
        templateId: 'warrior_sword',
        characterId: character.id,
        container: 'inventory',
        slotIndex: slot,
        quantity: 1,
      });
    }
    const { mailId, itemId } = await insertMail(db, character.id, {
      attachment: { templateId: 'small_hp_potion', quantity: 3 },
    });

    await expect(
      assets.claimMail({ characterId: character.id, commandId: command(), mailId }),
    ).rejects.toMatchObject({ code: 'INVENTORY_FULL' } satisfies Partial<AssetError>);

    const [message] = await db.select().from(mailMessages).where(eq(mailMessages.id, mailId));
    expect(message?.claimedAt).toBeNull();
    const [item] = await db
      .select()
      .from(itemInstances)
      .where(eq(itemInstances.id, itemId ?? ''));
    expect(item?.container).toBe('mail');
  });

  it('refuses to delete unclaimed mail and hides it after a claim', async () => {
    const character = await createCharacter(db, 'warrior');
    const { mailId } = await insertMail(db, character.id, {
      attachment: { templateId: 'small_hp_potion', quantity: 1 },
    });

    await expect(mail.delete(character.id, mailId)).rejects.toBeInstanceOf(SocialError);

    await assets.claimMail({ characterId: character.id, commandId: command(), mailId });
    const after = await mail.delete(character.id, mailId);
    expect(after.messages).toHaveLength(0);

    await expect(mail.delete(character.id, mailId)).rejects.toMatchObject({
      code: 'MAIL_NOT_FOUND',
    } satisfies Partial<SocialError>);
  });

  it('allows deleting an empty message without a claim', async () => {
    const character = await createCharacter(db, 'mage');
    const { mailId } = await insertMail(db, character.id, { subject: '仅通知' });
    const after = await mail.delete(character.id, mailId);
    expect(after.messages).toHaveLength(0);
  });

  it('mails items and gold to an offline character, who claims them once', async () => {
    const sender = await createCharacter(db, 'warrior', { gold: 100 });
    const recipient = await createCharacter(db, 'mage');
    const [realm] = await db.select().from(realms).where(eq(realms.code, REALM_CODE)).limit(1);
    if (realm === undefined) {
      throw new Error('test realm is missing');
    }
    const stack = await inventoryStack(db, sender.id, 'small_hp_potion');
    const receivedPotion = await inventoryStack(db, recipient.id, 'small_hp_potion');

    const sent = await assets.sendMail({
      characterId: sender.id,
      realmId: realm.id,
      commandId: command(),
      recipientName: `  ${recipient.name}  `,
      subject: '补给',
      body: '',
      gold: 25,
      itemIds: [stack.id],
    });
    expect(sent.deduplicated).toBe(false);
    expect(sent.recipientId).toBe(recipient.id);
    expect(sent.recipientName).toBe(recipient.name);
    expect(sent.gold).toBe(25);
    expect(sent.items).toEqual([
      { templateId: 'small_hp_potion', name: '金创药', quantity: stack.quantity },
    ]);
    expect(await balance(db, sender.id)).toBe(75);
    expect(sent.snapshot.items.some((item) => item.templateId === 'small_hp_potion')).toBe(false);

    const [moved] = await db.select().from(itemInstances).where(eq(itemInstances.id, stack.id));
    expect(moved).toMatchObject({
      characterId: recipient.id,
      container: 'mail',
      slotIndex: null,
    });
    const [message] = await db
      .select()
      .from(mailMessages)
      .where(eq(mailMessages.id, sent.mailId ?? ''));
    expect(message).toMatchObject({
      recipientCharacterId: recipient.id,
      sender: 'player',
      senderCharacterId: sender.id,
      senderName: sender.name,
      subject: '补给',
      body: '',
      gold: 25,
    });
    const sentLedger = await db
      .select()
      .from(currencyLedger)
      .where(
        and(eq(currencyLedger.characterId, sender.id), eq(currencyLedger.reason, 'mail_send')),
      );
    expect(sentLedger).toHaveLength(1);
    expect(sentLedger[0]).toMatchObject({
      delta: -25,
      balanceAfter: 75,
      referenceId: sent.mailId,
    });

    const inbox = await mail.list(recipient.id);
    expect(inbox.unreadCount).toBe(1);
    expect(inbox.messages[0]).toMatchObject({
      sender: 'player',
      senderName: sender.name,
      subject: '补给',
      gold: 25,
    });
    expect(inbox.messages[0]?.attachments[0]?.item.templateId).toBe('small_hp_potion');

    const claimed = await assets.claimMail({
      characterId: recipient.id,
      commandId: command(),
      mailId: sent.mailId ?? '',
    });
    expect(claimed.gold).toBe(25);
    expect(await balance(db, recipient.id)).toBe(25);
    expect(claimed.snapshot.items).toContainEqual(
      expect.objectContaining({
        templateId: 'small_hp_potion',
        quantity: receivedPotion.quantity + stack.quantity,
      }),
    );
    const claimLedger = await db
      .select()
      .from(currencyLedger)
      .where(
        and(eq(currencyLedger.characterId, recipient.id), eq(currencyLedger.reason, 'mail_claim')),
      );
    expect(claimLedger).toHaveLength(1);
    expect(claimLedger[0]).toMatchObject({ delta: 25, balanceAfter: 25 });

    const replay = await assets.claimMail({
      characterId: recipient.id,
      commandId: command(),
      mailId: sent.mailId ?? '',
    });
    expect(replay.deduplicated).toBe(true);
    expect(await balance(db, recipient.id)).toBe(25);
  });

  it('applies one send command once even when the client retries', async () => {
    const sender = await createCharacter(db, 'warrior', { gold: 40 });
    const recipient = await createCharacter(db, 'taoist');
    const [realm] = await db.select().from(realms).where(eq(realms.code, REALM_CODE)).limit(1);
    if (realm === undefined) {
      throw new Error('test realm is missing');
    }
    const commandId = command();
    const input = {
      characterId: sender.id,
      realmId: realm.id,
      commandId,
      recipientName: recipient.name,
      subject: '路费',
      gold: 15,
      itemIds: [] as string[],
    };
    const first = await assets.sendMail(input);
    const replay = await assets.sendMail(input);

    expect(first.deduplicated).toBe(false);
    expect(replay.deduplicated).toBe(true);
    expect(replay.mailId).toBeNull();
    expect(await balance(db, sender.id)).toBe(25);
    const messages = await db
      .select()
      .from(mailMessages)
      .where(eq(mailMessages.recipientCharacterId, recipient.id));
    expect(messages).toHaveLength(1);
    const ledger = await db
      .select()
      .from(currencyLedger)
      .where(eq(currencyLedger.characterId, sender.id));
    expect(ledger.filter((row) => row.reason === 'mail_send')).toHaveLength(1);
  });

  it('refuses empty, self, unknown, untradeable, overdrawn and full-mailbox sends', async () => {
    const sender = await createCharacter(db, 'warrior', { gold: 10 });
    const [realm] = await db.select().from(realms).where(eq(realms.code, REALM_CODE)).limit(1);
    if (realm === undefined) {
      throw new Error('test realm is missing');
    }
    const base = {
      characterId: sender.id,
      realmId: realm.id,
      commandId: command(),
      recipientName: 'Nobody',
      gold: 0,
      itemIds: [] as string[],
    };

    await expect(assets.sendMail(base)).rejects.toMatchObject({
      code: 'MAIL_EMPTY',
    } satisfies Partial<AssetError>);
    await expect(
      assets.sendMail({ ...base, recipientName: sender.name, gold: 1 }),
    ).rejects.toMatchObject({ code: 'MAIL_RECIPIENT_SELF' } satisfies Partial<AssetError>);
    await expect(
      assets.sendMail({ ...base, recipientName: 'Nobody', gold: 1 }),
    ).rejects.toMatchObject({
      code: 'MAIL_RECIPIENT_NOT_FOUND',
    } satisfies Partial<AssetError>);

    const sword = await inventoryStack(db, sender.id, 'warrior_sword');
    const recipient = await createCharacter(db, 'mage');
    await expect(
      assets.sendMail({
        ...base,
        recipientName: recipient.name,
        itemIds: [sword.id],
      }),
    ).rejects.toMatchObject({ code: 'MAIL_ITEM_UNAVAILABLE' } satisfies Partial<AssetError>);

    await expect(
      assets.sendMail({ ...base, recipientName: recipient.name, gold: 11 }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_GOLD' } satisfies Partial<AssetError>);
    expect(await balance(db, sender.id)).toBe(10);
    const [swordAfter] = await db
      .select()
      .from(itemInstances)
      .where(eq(itemInstances.id, sword.id));
    expect(swordAfter?.container).toBe('inventory');
    const noMail = await db
      .select()
      .from(mailMessages)
      .where(eq(mailMessages.recipientCharacterId, recipient.id));
    expect(noMail).toHaveLength(0);

    for (let index = 0; index < MAIL_MAX_MESSAGES; index += 1) {
      await insertMail(db, recipient.id, { subject: `旧邮件 ${String(index)}` });
    }
    await expect(
      assets.sendMail({ ...base, recipientName: recipient.name, gold: 1 }),
    ).rejects.toMatchObject({ code: 'MAIL_RECIPIENT_FULL' } satisfies Partial<AssetError>);
  });
});
