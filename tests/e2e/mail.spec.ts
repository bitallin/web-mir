import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { expireActiveAuctionListings } from './characterFixture';

const ARTIFACT_DIR = join(process.cwd(), 'docs', 'phase-reports', 'alpha-03', 'mail');
const PASSWORD = 'alpha-three-mail-password';

test.describe.configure({ mode: 'serial', timeout: 180_000 });

const opened: { context: BrowserContext; page: Page }[] = [];

function token(): string {
  return randomUUID().replace(/-/gu, '').slice(0, 6);
}

async function registerWorld(browser: Browser): Promise<{ page: Page; name: string }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  opened.push({ context, page });
  const username = `mail_${token()}`;
  const characterName = `Mail${token()}`;

  await page.goto('/?fresh=1');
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

test('an expired auction listing arrives by mail and can be claimed once', async ({ browser }) => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const seller = await registerWorld(browser);
  const page = seller.page;

  // The town spawn is within reach of both the auctioneer (17,7) and the
  // mailbox (19,8), so no walking is needed for either panel.
  await page.getByTestId('auction-toggle').click();
  await expect(page.getByTestId('auction-panel')).toHaveAttribute('data-enabled', 'true', {
    timeout: 15_000,
  });
  await page.getByTestId('auction-tab-sell').click();
  const hpRow = page.locator(
    '[data-testid="auction-sell-item"][data-template-id="small_hp_potion"]',
  );
  await expect(hpRow).toHaveCount(1, { timeout: 10_000 });
  await hpRow.getByTestId('auction-price').fill('20');
  await hpRow.getByTestId('auction-sell').click();
  await expect(page.getByTestId('auction-gold')).toContainText('49', { timeout: 10_000 });
  await page.getByTestId('auction-close').click();
  await expect(page.getByTestId('auction-panel')).toHaveCount(0);

  expect(await expireActiveAuctionListings(seller.name)).toBe(1);

  await expect(page.getByTestId('mail-toggle')).toHaveCount(1, { timeout: 15_000 });
  await page.getByTestId('mail-toggle').click();
  await expect(page.getByTestId('mail-panel')).toHaveCount(1, { timeout: 15_000 });

  const message = page.getByTestId('mail-item');
  await expect(message).toHaveCount(1, { timeout: 15_000 });
  await expect(message).toHaveAttribute('data-unread', 'true');
  await expect(message).toContainText('上架物品到期');
  await page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-mail-inbox.png') });

  await message.click();
  await expect(page.getByTestId('mail-detail')).toContainText('上架物品到期');
  await expect(page.getByTestId('mail-unread-count')).toHaveText('未读 0');
  await expect(page.getByTestId('mail-attachment')).toHaveAttribute(
    'data-template-id',
    'small_hp_potion',
  );
  await page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-mail-detail.png') });

  await page.getByTestId('mail-claim').click();
  await expect(page.getByTestId('mail-claim')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('mail-delete')).toHaveCount(1);
  await expect(message).toHaveAttribute('data-unread', 'false');

  // The potion stack is back in the bag at its original quantity.
  await page.getByTestId('inventory-toggle').click();
  const bagRow = page.locator('.bag-item[data-template-id="small_hp_potion"]');
  await expect(bagRow).toHaveCount(1, { timeout: 10_000 });
  await expect(bagRow.locator('.bag-item-qty')).toHaveText('×3');
  await page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-mail-claimed-bag.png') });

  // Deleting the claimed message empties the mailbox.
  await page.getByTestId('mail-toggle').click();
  await page.getByTestId('mail-item').click();
  await page.getByTestId('mail-delete').click();
  await expect(page.getByTestId('mail-empty')).toHaveCount(1, { timeout: 15_000 });
});
