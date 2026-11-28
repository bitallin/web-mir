import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

const ARTIFACT_DIR = join(process.cwd(), 'docs', 'phase-reports', 'alpha-03', 'ranking');
const PASSWORD = 'alpha-three-ranking-password';

test.describe.configure({ mode: 'serial', timeout: 180_000 });

const opened: { context: BrowserContext; page: Page }[] = [];

function token(): string {
  return randomUUID().replace(/-/gu, '').slice(0, 6);
}

async function registerWorld(browser: Browser): Promise<{ page: Page; name: string }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  opened.push({ context, page });
  const username = `ranking_${token()}`;
  const characterName = `Rank${token()}`;

  await page.goto('/?fresh=1');
  await page.getByRole('tab', { name: '注册' }).click();
  await page.getByTestId('auth-username').fill(username);
  await page.getByTestId('auth-password').fill(PASSWORD);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('account-name')).toHaveText(username, { timeout: 20_000 });

  await page.getByTestId('character-name').fill(characterName);
  await page.getByTestId('character-create').click();
  await page
    .locator(`[data-testid="character-card"][data-character-name="${characterName}"]`)
    .getByTestId('enter-world')
    .click();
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

test('opens the realm boards and shows the local placement', async ({ browser }) => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const { page } = await registerWorld(browser);

  await page.getByTestId('ranking-toggle').click();
  await expect(page.getByTestId('ranking-panel')).toBeVisible();
  await expect(page.getByTestId('ranking-tab-level')).toHaveAttribute('aria-selected', 'true');

  // The level board is realm-wide; the local row is always reported even when
  // it falls outside the top entries.
  await expect(page.getByTestId('ranking-self')).toContainText('我的排名：第', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('ranking-self')).toContainText('经验');
  await expect(page.getByTestId('ranking-row').first()).toBeVisible();

  await page.screenshot({
    path: join(ARTIFACT_DIR, 'e2e-ranking-level.png'),
    fullPage: false,
  });

  // New characters start with 50 gold, so the wealth board always ranks them.
  await page.getByTestId('ranking-tab-wealth').click();
  await expect(page.getByTestId('ranking-tab-wealth')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('ranking-self')).toContainText('我的财富：第', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('ranking-self')).toContainText('50 金');

  // A fresh character has no guild, which the guild board states explicitly.
  await page.getByTestId('ranking-tab-guild').click();
  await expect(page.getByTestId('ranking-tab-guild')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('ranking-self')).toContainText('尚未加入行会');

  // The board shares the right dock: opening the bag replaces it.
  await page.getByTestId('inventory-toggle').click();
  await expect(page.getByTestId('ranking-panel')).toHaveCount(0);
  await expect(page.getByTestId('inventory-panel')).toBeVisible();
});
