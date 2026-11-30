import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { expireActiveAuctionListings } from './characterFixture';

const ARTIFACT_DIR = join(process.cwd(), 'docs', 'phase-reports', 'alpha-03', 'auction');
const PASSWORD = 'alpha-three-auction-password';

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
  const username = `auction_${token()}`;
  const characterName = `Auct${token()}`;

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

function playerRow(page: Page, name: string) {
  return page.locator(`[data-testid="player-row"][data-name="${name}"]`);
}

async function moveTo(page: Page, tileX: number, tileY: number): Promise<void> {
  // The transfer snapshot may land a tick late; repeat the intent until the
  // authoritative row reaches the destination (same pattern as trade.spec).
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await page.evaluate(([x, y]) => window.__webLegendDebug?.moveToTile(x ?? 0, y ?? 0), [
      tileX,
      tileY,
    ] as const);
    await page.waitForTimeout(250);
  }
}

async function openAuction(page: Page): Promise<void> {
  await page.getByTestId('auction-toggle').click();
  await expect(page.getByTestId('auction-panel')).toHaveAttribute('data-enabled', 'true', {
    timeout: 15_000,
  });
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

test('a seller lists a stack and another player buys it at the town auction', async ({
  browser,
}) => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const seller = await registerWorld(browser, '?fresh=1');
  const roomId = (await seller.page.getByTestId('room-id').textContent())?.trim() ?? '';
  expect(roomId).not.toBe('');
  expect(roomId).not.toBe('—');
  const buyer = await registerWorld(browser, `?join=${roomId}`);

  await expect(playerRow(seller.page, buyer.name)).toHaveCount(1, { timeout: 20_000 });
  await moveTo(seller.page, 17, 9);
  await moveTo(buyer.page, 18, 9);
  await expect(playerRow(seller.page, seller.name)).toHaveAttribute('data-tile-x', '17', {
    timeout: 15_000,
  });
  await expect(playerRow(seller.page, seller.name)).toHaveAttribute('data-tile-y', '9', {
    timeout: 15_000,
  });
  await expect(playerRow(buyer.page, buyer.name)).toHaveAttribute('data-tile-x', '18', {
    timeout: 15_000,
  });
  await expect(playerRow(buyer.page, buyer.name)).toHaveAttribute('data-tile-y', '9', {
    timeout: 15_000,
  });

  // The auctioneer stands at (17,7); both players are within range.
  await openAuction(seller.page);
  await expect(seller.page.getByTestId('auction-gold')).toContainText('50');
  await seller.page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-auction-open.png') });

  await seller.page.getByTestId('auction-tab-sell').click();
  const hpRow = seller.page.locator(
    '[data-testid="auction-sell-item"][data-template-id="small_hp_potion"]',
  );
  await expect(hpRow).toHaveCount(1, { timeout: 10_000 });
  await hpRow.getByTestId('auction-price').fill('20');
  await expect(hpRow.getByTestId('auction-fee')).toContainText('手续费 1 金币');
  await hpRow.getByTestId('auction-sell').click();

  await expect(seller.page.getByTestId('gold')).toContainText('49', { timeout: 15_000 });
  await seller.page.getByTestId('auction-tab-mine').click();
  const mineRow = seller.page.locator('[data-testid="auction-mine-listing"]');
  await expect(mineRow).toHaveCount(1, { timeout: 15_000 });
  await expect(mineRow).toHaveAttribute('data-status', 'active');
  await seller.page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-auction-listed.png') });

  await openAuction(buyer.page);
  const listing = buyer.page.locator('[data-testid="auction-listing"]');
  await expect(listing).toHaveCount(1, { timeout: 15_000 });
  await expect(listing).toHaveAttribute('data-template-id', 'small_hp_potion');
  await expect(listing).toHaveAttribute('data-price', '20');
  await expect(buyer.page.getByTestId('auction-total')).toContainText('件在售');
  await expect(buyer.page.getByTestId('auction-page')).toContainText('第 1 / 1 页');
  await buyer.page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-auction-browse.png') });

  // The realm market is shared by every E2E spec, so filtered assertions check
  // the filter effect (all rows match, unique searches empty out) rather than
  // an exact global row count.
  const browseTotal = async (page: Page): Promise<number> =>
    Number((await page.getByTestId('auction-panel').getAttribute('data-browse-total')) ?? '0');

  await buyer.page.getByTestId('auction-search-input').fill('金创药');
  await buyer.page.getByTestId('auction-search-submit').click();
  await expect.poll(() => browseTotal(buyer.page), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await expect(listing.first()).toHaveAttribute('data-template-id', 'small_hp_potion');
  await expect(buyer.page.getByTestId('auction-listings')).not.toContainText('没有匹配的物品');

  await buyer.page.getByTestId('auction-search-input').fill('不存在的物品');
  await buyer.page.getByTestId('auction-search-submit').click();
  await expect.poll(() => browseTotal(buyer.page), { timeout: 15_000 }).toBe(0);
  await expect(buyer.page.getByTestId('auction-listings')).toContainText('没有匹配的物品');

  await buyer.page.getByTestId('auction-search-clear').click();
  await expect.poll(() => browseTotal(buyer.page), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);

  await buyer.page.locator('[data-testid="auction-category"][data-category="material"]').click();
  await expect(buyer.page.getByTestId('auction-panel')).toHaveAttribute(
    'data-browse-category',
    'material',
    { timeout: 15_000 },
  );
  await expect.poll(() => browseTotal(buyer.page), { timeout: 15_000 }).toBe(0);
  await expect(buyer.page.getByTestId('auction-listings')).toContainText('没有匹配的物品');

  await buyer.page.locator('[data-testid="auction-category"][data-category="all"]').click();
  await expect.poll(() => browseTotal(buyer.page), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);

  await buyer.page.getByTestId('auction-sort').selectOption('price_asc');
  await expect(buyer.page.getByTestId('auction-panel')).toHaveAttribute(
    'data-browse-sort',
    'price_asc',
    { timeout: 15_000 },
  );
  await expect(listing.first()).toBeVisible();
  await buyer.page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-auction-filtered.png') });

  // A bid below the buyout escrows gold at once; the seller sees the amount
  // in their open panel, and the bidder can see the escrow in "我的竞价".
  await listing.getByTestId('auction-bid-amount').fill('5');
  await listing.getByTestId('auction-bid').click();
  await expect(buyer.page.getByTestId('gold')).toContainText('45', { timeout: 20_000 });
  await expect(listing).toHaveAttribute('data-bid-amount', '5', { timeout: 15_000 });
  await expect(seller.page.getByTestId('auction-mine-listing')).toContainText('最高出价 5', {
    timeout: 20_000,
  });
  await buyer.page.getByTestId('auction-tab-mine').click();
  await expect(buyer.page.getByTestId('auction-bidding')).toHaveCount(1, { timeout: 15_000 });
  await buyer.page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-auction-bidding.png') });
  await buyer.page.getByTestId('auction-tab-browse').click();
  await expect(listing).toHaveAttribute('data-bid-amount', '5', { timeout: 15_000 });

  await listing.getByTestId('auction-buy').click();

  // Buyer pays 20, seller receives 19 after the 5% tax; the listing turns sold.
  await expect(buyer.page.getByTestId('gold')).toContainText('30', { timeout: 20_000 });
  await expect(seller.page.getByTestId('gold')).toContainText('68', { timeout: 20_000 });
  await expect(mineRow).toHaveAttribute('data-status', 'sold', { timeout: 20_000 });
  await seller.page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-auction-sold.png') });

  // The buyer's three bought potions merged with the three starter potions.
  await buyer.page.getByTestId('auction-close').click();
  await buyer.page.getByTestId('inventory-toggle').click();
  await expect(
    buyer.page.locator('[data-testid="inventory-item"][data-template-id="small_hp_potion"]'),
  ).toHaveAttribute('data-quantity', '6', { timeout: 15_000 });
  await buyer.page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-auction-bought.png') });
});

test('an expired auction with a bid settles into mail for winner and seller', async ({
  browser,
}) => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const seller = await registerWorld(browser, '?fresh=1');
  const roomId = (await seller.page.getByTestId('room-id').textContent())?.trim() ?? '';
  const winner = await registerWorld(browser, `?join=${roomId}`);

  await moveTo(seller.page, 17, 9);
  await moveTo(winner.page, 18, 9);
  await expect(playerRow(winner.page, winner.name)).toHaveAttribute('data-tile-x', '18', {
    timeout: 15_000,
  });

  await openAuction(seller.page);
  await seller.page.getByTestId('auction-tab-sell').click();
  const hpRow = seller.page.locator(
    '[data-testid="auction-sell-item"][data-template-id="small_hp_potion"]',
  );
  await expect(hpRow).toHaveCount(1, { timeout: 10_000 });
  await hpRow.getByTestId('auction-price').fill('20');
  await hpRow.getByTestId('auction-sell').click();
  await expect(seller.page.getByTestId('gold')).toContainText('49', { timeout: 15_000 });
  await seller.page.getByTestId('auction-close').click();

  await openAuction(winner.page);
  const listing = winner.page.locator('[data-testid="auction-listing"]');
  await expect(listing).toHaveCount(1, { timeout: 15_000 });
  await listing.getByTestId('auction-bid-amount').fill('5');
  await listing.getByTestId('auction-bid').click();
  await expect(winner.page.getByTestId('gold')).toContainText('45', { timeout: 20_000 });
  await expect(listing).toHaveAttribute('data-bid-amount', '5', { timeout: 15_000 });
  await winner.page.getByTestId('auction-close').click();

  // Expiry is backfilled; opening the winner's mailbox settles the auction:
  // the item is mailed to the winner and the tax-free proceeds to the seller.
  expect(await expireActiveAuctionListings(seller.name)).toBe(1);
  await winner.page.getByTestId('mail-toggle').click();
  const wonMail = winner.page.getByTestId('mail-item').filter({ hasText: '你拍得' });
  await expect(wonMail).toHaveCount(1, { timeout: 15_000 });
  await wonMail.click();
  await expect(winner.page.getByTestId('mail-attachment')).toHaveAttribute(
    'data-template-id',
    'small_hp_potion',
  );
  await winner.page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-auction-won-mail.png') });
  await winner.page.getByTestId('mail-claim').click();
  await expect(winner.page.getByTestId('mail-claim')).toHaveCount(0, { timeout: 15_000 });

  await seller.page.getByTestId('mail-toggle').click();
  const proceedsMail = seller.page.getByTestId('mail-item').filter({ hasText: '拍卖成交' });
  await expect(proceedsMail).toHaveCount(1, { timeout: 15_000 });
  await proceedsMail.click();
  await expect(seller.page.getByTestId('mail-gold')).toContainText('5');
  await seller.page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-auction-seller-mail.png') });
  await seller.page.getByTestId('mail-claim').click();
  await expect(seller.page.getByTestId('gold')).toContainText('54', { timeout: 20_000 });
});
