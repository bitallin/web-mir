import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

const ARTIFACT_DIR = join(process.cwd(), 'docs', 'phase-reports', 'alpha-03', 'player-mail');
const PASSWORD = 'alpha-three-player-mail-password';

test.describe.configure({ mode: 'serial', timeout: 240_000 });

const opened: { context: BrowserContext; page: Page }[] = [];

function token(): string {
  return randomUUID().replace(/-/gu, '').slice(0, 6);
}

async function registerWorld(
  browser: Browser,
  query: string,
): Promise<{ page: Page; name: string }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  opened.push({ context, page });
  const username = `pmail_${token()}`;
  const characterName = `PMail${token()}`;

  await page.goto(`/${query}`);
  await page.getByRole('tab', { name: '注册' }).click();
  await page.getByTestId('auth-username').fill(username);
  await page.getByTestId('auth-password').fill(PASSWORD);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('account-name')).toHaveText(username, { timeout: 20_000 });

  await page.getByTestId('character-name').fill(characterName);
  await page.getByTestId('character-create').click();
  const card = page.locator(
    `[data-testid="character-card"][data-character-name="${characterName}"]`,
  );
  await expect(card).toHaveCount(1, { timeout: 20_000 });
  await card.getByTestId('enter-world').click();
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected', {
    timeout: 20_000,
  });
  return { page, name: characterName };
}

async function reenterWorld(page: Page, name: string): Promise<void> {
  const card = page.locator(`[data-testid="character-card"][data-character-name="${name}"]`);
  await expect(card).toHaveCount(1, { timeout: 20_000 });
  await card.getByTestId('enter-world').click();
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected', {
    timeout: 20_000,
  });
}

async function bagQuantity(page: Page, templateId: string): Promise<string> {
  await page.getByTestId('inventory-toggle').click();
  const row = page.locator(`[data-testid="inventory-item"][data-template-id="${templateId}"]`);
  await expect(row).toHaveCount(1, { timeout: 10_000 });
  const quantity = (await row.getAttribute('data-quantity')) ?? '0';
  await page.getByTestId('inventory-toggle').click();
  return quantity;
}

test.afterEach(async () => {
  for (const entry of opened.splice(0)) {
    try {
      await entry.page.evaluate(() => window.__webLegendDebug?.leaveWorld());
    } catch {
      // The page may already be closed.
    }
    await entry.context.close();
  }
});

test('a player mails a potion and gold to an offline character', async ({ browser }) => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const alice = await registerWorld(browser, '?fresh=1');
  const roomId = (await alice.page.getByTestId('room-id').textContent())?.trim() ?? '';
  expect(roomId).not.toBe('');
  expect(roomId).not.toBe('—');
  const bob = await registerWorld(browser, `?join=${roomId}`);

  const bobPotionBefore = Number(await bagQuantity(bob.page, 'small_hp_potion'));
  expect(bobPotionBefore).toBeGreaterThan(0);

  // Bob leaves the world so the letter proves offline delivery.
  await bob.page.getByTestId('exit-world').click();
  const bobCard = bob.page.locator(
    `[data-testid="character-card"][data-character-name="${bob.name}"]`,
  );
  await expect(bobCard).toHaveCount(1, { timeout: 20_000 });

  // Alice writes the letter from the town mailbox.
  await alice.page.getByTestId('mail-toggle').click();
  await expect(alice.page.getByTestId('mail-panel')).toHaveCount(1, { timeout: 15_000 });
  await alice.page.getByTestId('mail-tab-compose').click();
  await alice.page.getByTestId('mail-recipient').fill(bob.name);
  await alice.page.getByTestId('mail-subject').fill('留给你明天用');
  await alice.page.getByTestId('mail-body').fill('先拿着，明天一起下副本。');
  await alice.page.getByTestId('mail-gold-input').fill('15');
  await alice.page
    .locator('[data-testid="mail-attach-item"][data-template-id="small_hp_potion"]')
    .click();
  await expect(alice.page.getByTestId('mail-attach-count')).toHaveText('已选 1');
  await expect(alice.page.getByTestId('mail-send-summary')).toContainText('15 金币');
  await alice.page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-mail-compose.png') });
  await alice.page.getByTestId('mail-send').click();

  // The committed snapshot clears the form and debits the wallet.
  await expect(alice.page.getByTestId('mail-recipient')).toHaveValue('', { timeout: 15_000 });
  await expect(alice.page.getByTestId('gold')).toHaveText('金币 35', { timeout: 10_000 });
  await alice.page.getByTestId('mail-close').click();
  await expect(
    alice.page.locator('[data-testid="inventory-item"][data-template-id="small_hp_potion"]'),
  ).toHaveCount(0);

  // Bob logs back in and finds the letter waiting.
  await reenterWorld(bob.page, bob.name);
  await bob.page.getByTestId('mail-toggle').click();
  await expect(bob.page.getByTestId('mail-panel')).toHaveCount(1, { timeout: 15_000 });
  const letter = bob.page.getByTestId('mail-item');
  await expect(letter).toHaveCount(1, { timeout: 15_000 });
  await expect(letter).toHaveAttribute('data-sender', 'player');
  await expect(letter).toHaveAttribute('data-unread', 'true');
  await expect(letter).toContainText('留给你明天用');
  await expect(letter).toContainText(alice.name);
  await bob.page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-mail-inbox.png') });

  await letter.click();
  await expect(bob.page.getByTestId('mail-detail')).toContainText('明天一起下副本');
  await expect(bob.page.getByTestId('mail-attachment')).toHaveAttribute(
    'data-template-id',
    'small_hp_potion',
  );
  await expect(bob.page.getByTestId('mail-gold')).toHaveText('金币 15');
  await bob.page.getByTestId('mail-claim').click();

  await expect(bob.page.getByTestId('mail-claim')).toHaveCount(0, { timeout: 15_000 });
  await expect(bob.page.getByTestId('gold')).toHaveText('金币 65', { timeout: 10_000 });

  // A player letter offers a one-click reply to its sender.
  await bob.page.getByTestId('mail-reply').click();
  await expect(bob.page.getByTestId('mail-recipient')).toHaveValue(alice.name);
  await expect(bob.page.getByTestId('mail-subject')).toHaveValue('回复：留给你明天用');
  await bob.page.getByTestId('mail-tab-inbox').click();
  await bob.page.getByTestId('mail-close').click();
  await bob.page.getByTestId('inventory-toggle').click();
  await expect(
    bob.page.locator('[data-testid="inventory-item"][data-template-id="small_hp_potion"]'),
  ).toHaveAttribute('data-quantity', String(bobPotionBefore + 3), { timeout: 10_000 });
  await bob.page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-mail-claimed.png') });
  await bob.page.getByTestId('inventory-toggle').click();

  // An online recipient gets a private notice without a mailbox snapshot.
  await alice.page.getByTestId('mail-toggle').click();
  await alice.page.getByTestId('mail-tab-compose').click();
  await alice.page.getByTestId('mail-recipient').fill(bob.name);
  await alice.page.getByTestId('mail-gold-input').fill('1');
  await alice.page.getByTestId('mail-send').click();
  await expect(bob.page.getByTestId('last-notice')).toContainText('你收到一封新邮件', {
    timeout: 15_000,
  });
});
