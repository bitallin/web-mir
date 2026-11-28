import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { setCharacterHp } from './characterFixture';

const ARTIFACT_DIR = join(process.cwd(), 'docs', 'phase-reports', 'alpha-03', 'auto-potion');
const PASSWORD = 'alpha-three-auto-potion';
// Dedicated spawns so parallel specs cannot pull or kill the same monster
// (TD-QA-11).
const ON_SLIME = { id: 'wilds_slime_7', tile: { x: 13, y: 1 } };
const OFF_SLIME = { id: 'wilds_slime_13', tile: { x: 26, y: 7 } };

test.describe.configure({ mode: 'serial', timeout: 180_000 });

type WorldPage = { context: BrowserContext; page: Page };

const opened: WorldPage[] = [];

function token(): string {
  return randomUUID().replace(/-/gu, '').slice(0, 6);
}

async function registerWorld(
  browser: Browser,
  prefix: string,
  beforeEnter: (characterName: string) => Promise<void>,
): Promise<WorldPage> {
  const context = await browser.newContext();
  const page = await context.newPage();
  opened.push({ context, page });
  const username = `${prefix.toLowerCase()}_${token()}`;
  const characterName = `${prefix}${token()}`;

  await page.goto('/?fresh=1');
  await page.getByRole('tab', { name: '注册' }).click();
  await page.getByTestId('auth-username').fill(username);
  await page.getByTestId('auth-password').fill(PASSWORD);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('account-name')).toHaveText(username, { timeout: 20_000 });

  await page.getByTestId('class-warrior').click();
  await page.getByTestId('character-name').fill(characterName);
  await page.getByTestId('character-create').click();
  await expect(
    page.locator(`[data-testid="character-card"][data-character-name="${characterName}"]`),
  ).toHaveCount(1, { timeout: 10_000 });
  await beforeEnter(characterName);

  await page
    .locator(`[data-testid="character-card"][data-character-name="${characterName}"]`)
    .getByTestId('enter-world')
    .click();
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected', {
    timeout: 20_000,
  });
  return { context, page };
}

async function moveTo(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate((tile) => window.__webLegendDebug?.moveToTile(tile.x, tile.y), { x, y });
}

async function transferToWilds(page: Page): Promise<void> {
  await moveTo(page, 38, 15);
  await expect(page.getByTestId('map-name')).toHaveAttribute('data-map-id', 'starter_wilds', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected', {
    timeout: 20_000,
  });
}

async function approach(page: Page, tile: { x: number; y: number }): Promise<void> {
  await moveTo(page, tile.x - 1, tile.y);
  const self = page.locator('[data-testid="player-row"][data-self="true"]');
  await expect(self).toHaveAttribute('data-tile-x', String(tile.x - 1), { timeout: 30_000 });
  await expect(self).toHaveAttribute('data-tile-y', String(tile.y));
}

function monsterRow(page: Page, monsterId: string) {
  return page.locator(`[data-testid="monster-row"][data-monster-id="${monsterId}"]`);
}

function selfHp(page: Page): Promise<number> {
  return page
    .getByTestId('vitals')
    .innerText()
    .then((text) => {
      const match = /HP\s+(\d+)/u.exec(text);
      if (match?.[1] === undefined) {
        throw new Error(`cannot read HP from "${text}"`);
      }
      return Number(match[1]);
    });
}

function potionRow(page: Page) {
  return page.locator('[data-testid="inventory-item"][data-template-id="small_hp_potion"]');
}

test.beforeAll(() => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
});

test.afterEach(async () => {
  for (const entry of opened.splice(0)) {
    try {
      await entry.page.evaluate(() => window.__webLegendDebug?.leaveWorld());
    } catch {
      // Page may already be closed or outside the world.
    }
    await entry.context.close();
  }
});

test('auto-hunt drinks an owned potion when HP falls below the threshold', async ({ browser }) => {
  // 47/120 HP is below the baseline 40% threshold before the fight starts.
  const { page } = await registerWorld(browser, 'APot', (name) => setCharacterHp(name, 47));
  await transferToWilds(page);

  const toggle = page.getByTestId('auto-potion-toggle');
  await expect(toggle).toBeVisible({ timeout: 10_000 });
  await expect(toggle).toHaveAttribute('data-enabled', 'true');
  await expect(toggle).toHaveAttribute('title', /40%/);
  await expect(toggle).toHaveAttribute('title', /25%/);

  await approach(page, ON_SLIME.tile);
  const row = monsterRow(page, ON_SLIME.id);
  await expect(row).toBeVisible({ timeout: 15_000 });
  const hpBefore = await selfHp(page);

  await row.click();
  await expect(page.getByTestId('auto-potion-flash')).toContainText('金创药', {
    timeout: 15_000,
  });
  await expect.poll(() => selfHp(page), { timeout: 10_000 }).toBeGreaterThan(hpBefore);

  await page.getByTestId('inventory-toggle').click();
  await expect(potionRow(page)).toHaveAttribute('data-quantity', '2', { timeout: 10_000 });
  await page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-auto-potion-on.png') });
});

test('turning auto potion off keeps the bag intact while fighting', async ({ browser }) => {
  const { page } = await registerWorld(browser, 'AOff', (name) => setCharacterHp(name, 47));
  await transferToWilds(page);

  const toggle = page.getByTestId('auto-potion-toggle');
  await expect(toggle).toHaveAttribute('data-enabled', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('data-enabled', 'false');

  await approach(page, OFF_SLIME.tile);
  const row = monsterRow(page, OFF_SLIME.id);
  await expect(row).toBeVisible({ timeout: 15_000 });
  const startHp = Number(await row.getAttribute('data-hp'));

  await row.click();
  await expect
    .poll(async () => Number(await row.getAttribute('data-hp')), { timeout: 15_000 })
    .toBeLessThan(startHp);
  // A landed swing proves the auto loop ran with potions disabled.
  await expect(page.getByTestId('auto-potion-flash')).toHaveCount(0);

  await page.getByTestId('inventory-toggle').click();
  await expect(potionRow(page)).toHaveAttribute('data-quantity', '3');
  await page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-auto-potion-off.png') });
});
