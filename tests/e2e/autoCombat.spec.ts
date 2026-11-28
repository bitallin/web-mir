import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { setCharacterLevel } from './characterFixture';

const ARTIFACT_DIR = join(process.cwd(), 'docs', 'phase-reports', 'alpha-03', 'auto-combat');
const PASSWORD = 'alpha-three-auto-combat';
// Dedicated spawns so parallel specs cannot pull or kill the same monster
// (TD-QA-11). Both are away from the town portal and quest paths.
const MAGE_SLIME = { id: 'wilds_slime_4', tile: { x: 42, y: 1 } };
const TAOIST_SLIME = { id: 'wilds_slime_6', tile: { x: 29, y: 1 } };

test.describe.configure({ mode: 'serial', timeout: 180_000 });

type WorldPage = { context: BrowserContext; page: Page };

const opened: WorldPage[] = [];

function token(): string {
  return randomUUID().replace(/-/gu, '').slice(0, 6);
}

async function registerWorld(
  browser: Browser,
  prefix: string,
  classId: 'mage' | 'taoist',
  level?: number,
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

  await page.getByTestId(`class-${classId}`).click();
  await page.getByTestId('character-name').fill(characterName);
  await page.getByTestId('character-create').click();
  await expect(
    page.locator(`[data-testid="character-card"][data-character-name="${characterName}"]`),
  ).toHaveCount(1, { timeout: 10_000 });
  if (level !== undefined) {
    await setCharacterLevel(characterName, level);
  }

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

test('a mage auto-casts fireball instead of swinging a staff', async ({ browser }) => {
  const { page } = await registerWorld(browser, 'AMage', 'mage');
  await transferToWilds(page);
  await approach(page, MAGE_SLIME.tile);

  await expect(page.getByTestId('auto-combat-badge')).toBeVisible({ timeout: 10_000 });
  const row = monsterRow(page, MAGE_SLIME.id);
  await expect(row).toBeVisible({ timeout: 15_000 });
  const startHp = Number(await row.getAttribute('data-hp'));
  expect(startHp).toBeGreaterThan(0);

  // The same single click the player uses for auto attack; every cast after
  // this is decided by the server loop.
  await row.click();
  await expect(page.getByTestId('combat-log')).toContainText('火球术', { timeout: 15_000 });
  await expect
    .poll(async () => Number(await row.getAttribute('data-hp').catch(() => String(startHp))), {
      timeout: 20_000,
    })
    .toBeLessThan(startHp);
  // Kill time depends on crits and mana; the behaviour under test is the
  // server-chosen cast, and a monster leashing home must not fail the slice.
  await page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-mage-fireball.png') });
});

test('a taoist auto-casts poison and the server ticks the damage over time', async ({
  browser,
}) => {
  const { page } = await registerWorld(browser, 'ATao', 'taoist', 5);
  await transferToWilds(page);
  await approach(page, TAOIST_SLIME.tile);

  await expect(page.getByTestId('auto-combat-badge')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('skill-2')).toHaveAttribute('data-skill-id', 'taoist_poison');
  const row = monsterRow(page, TAOIST_SLIME.id);
  await expect(row).toBeVisible({ timeout: 15_000 });

  await row.click();
  await expect(page.getByTestId('combat-log')).toContainText('施毒术', { timeout: 15_000 });
  await expect(page.getByTestId('combat-log')).toContainText('持续伤害', { timeout: 10_000 });
  await expect
    .poll(async () => Number(await row.getAttribute('data-hp').catch(() => '50')), {
      timeout: 10_000,
    })
    .toBeLessThan(50);
  await page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-taoist-poison.png') });
});
