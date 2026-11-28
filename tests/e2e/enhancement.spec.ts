import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { prepareEnhancement } from './characterFixture';

const ARTIFACT_DIR = join(process.cwd(), 'docs', 'phase-reports', 'alpha-03', 'enhancement');
const PASSWORD = 'alpha-three-enhancement-password';

test.describe.configure({ mode: 'serial', timeout: 180_000 });

const opened: { context: BrowserContext; page: Page }[] = [];

function token(): string {
  return randomUUID().replace(/-/gu, '').slice(0, 6);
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

async function createCharacter(browser: Browser): Promise<{ page: Page; characterName: string }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  opened.push({ context, page });
  const username = `enh_${token()}`;
  const characterName = `Enh${token()}`;

  await page.goto('/?fresh=1');
  await page.getByRole('tab', { name: '注册' }).click();
  await page.getByTestId('auth-username').fill(username);
  await page.getByTestId('auth-password').fill(PASSWORD);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('account-name')).toHaveText(username, { timeout: 20_000 });

  await page.getByTestId('character-name').fill(characterName);
  await page.getByTestId('character-create').click();
  await expect(
    page.locator(`[data-testid="character-card"][data-character-name="${characterName}"]`),
  ).toBeVisible({ timeout: 20_000 });
  return { page, characterName };
}

async function enterWorld(page: Page, characterName: string): Promise<void> {
  await page
    .locator(`[data-testid="character-card"][data-character-name="${characterName}"]`)
    .getByTestId('enter-world')
    .click();
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected', {
    timeout: 20_000,
  });
}

test('upgrades a starter weapon with gold and stones and keeps the level after rejoin', async ({
  browser,
}) => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const { page, characterName } = await createCharacter(browser);
  const fixture = await prepareEnhancement(characterName);
  await enterWorld(page, characterName);

  await expect
    .poll(async () => page.getByTestId('gold').innerText(), { timeout: 15_000 })
    .toBe('金币 500');

  await page.getByTestId('inventory-toggle').click();
  await expect(page.getByTestId('inventory-panel')).toBeVisible();
  await expect(page.getByTestId('enhancement-hint')).toContainText('强化石（持有 2）');

  const row = page.locator(`[data-testid="inventory-item"][data-item-id="${fixture.itemId}"]`);
  const enhanceButton = row.getByTestId('enhance-item');
  await expect(enhanceButton).toHaveAttribute('data-level', '0');
  await expect(enhanceButton).toHaveAttribute('data-next-level', '1');
  await expect(enhanceButton).toHaveAttribute('data-affordable', 'true');
  await expect(enhanceButton).toHaveText('强化 +1');

  await enhanceButton.click();
  await expect(enhanceButton).toHaveAttribute('data-level', '1', { timeout: 10_000 });
  await expect(enhanceButton).toHaveAttribute('data-next-level', '2');
  await expect(page.getByTestId('gold')).toHaveText('金币 420');
  await expect(page.getByTestId('enhancement-hint')).toContainText('强化石（持有 1）');
  await expect(page.getByTestId('last-notice')).toContainText('强化成功', { timeout: 5_000 });
  // The committed stat is the enhanced one; the client never adds it itself.
  await expect(row.locator('.bag-item-meta')).toHaveText('攻击 +7');

  await row.getByTestId('equip-item').click();
  await expect(page.getByTestId('equipment-weapon')).toHaveAttribute(
    'data-item-id',
    fixture.itemId,
    { timeout: 10_000 },
  );
  await expect(page.getByTestId('equipped-enhancement-level')).toHaveText('+1');
  await expect(page.getByTestId('bag-stats')).toContainText('攻击 19');
  await page.screenshot({ path: join(ARTIFACT_DIR, 'enhanced-weapon.png') });

  // A fresh join reads the committed level and stats back from PostgreSQL.
  await page.evaluate(() => window.__webLegendDebug?.leaveWorld());
  await page.getByTestId('exit-world').click();
  const card = page.locator(
    `[data-testid="character-card"][data-character-name="${characterName}"]`,
  );
  await expect(card).toHaveCount(1, { timeout: 20_000 });
  await enterWorld(page, characterName);
  await page.getByTestId('inventory-toggle').click();
  await expect(page.getByTestId('equipped-enhancement-level')).toHaveText('+1', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('bag-stats')).toContainText('攻击 19');
  await page.screenshot({ path: join(ARTIFACT_DIR, 'enhanced-after-rejoin.png') });
});

test('disables upgrades when the next step costs more than the bag holds', async ({ browser }) => {
  const { page, characterName } = await createCharacter(browser);
  await prepareEnhancement(characterName, { gold: 100, stones: 1 });
  await enterWorld(page, characterName);
  await page.getByTestId('inventory-toggle').click();

  const row = page.locator('[data-testid="inventory-item"][data-template-id="warrior_sword"]');
  const enhanceButton = row.getByTestId('enhance-item');
  await expect(enhanceButton).toHaveAttribute('data-level', '0');
  await expect(enhanceButton).toBeEnabled();

  await enhanceButton.click();
  await expect(enhanceButton).toHaveAttribute('data-level', '1', { timeout: 10_000 });
  // +2 costs 200 gold and 2 stones: the button is visible but not clickable.
  await expect(enhanceButton).toHaveAttribute('data-next-level', '2');
  await expect(enhanceButton).toHaveAttribute('data-affordable', 'false');
  await expect(enhanceButton).toBeDisabled();
  await expect(page.getByTestId('gold')).toHaveText('金币 20');
});
