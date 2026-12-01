import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

const ARTIFACT_DIR = join(process.cwd(), 'docs', 'phase-reports', 'alpha-02', 'equipment');
const PASSWORD = 'alpha-two-equipment-password';

test.describe.configure({ mode: 'serial', timeout: 180_000 });

const opened: { context: BrowserContext; page: Page }[] = [];

function token(): string {
  return randomUUID().replace(/-/gu, '').slice(0, 6);
}

async function openPage(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  const entry = { context, page };
  opened.push(entry);
  return entry;
}

async function registerWorld(
  browser: Browser,
  classId: 'warrior' | 'mage' | 'taoist' = 'warrior',
): Promise<{ page: Page; characterName: string }> {
  const { page } = await openPage(browser);
  const username = `gear_${token()}`;
  const characterName = `Gear${token()}`;

  await page.goto('/?fresh=1');
  await page.getByRole('tab', { name: '注册' }).click();
  await page.getByTestId('auth-username').fill(username);
  await page.getByTestId('auth-password').fill(PASSWORD);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('account-name')).toHaveText(username, { timeout: 20_000 });

  await page.getByTestId(`class-${classId}`).click();
  await page.getByTestId('character-name').fill(characterName);
  await page.getByTestId('character-create').click();
  await page
    .locator(`[data-testid="character-card"][data-character-name="${characterName}"]`)
    .getByTestId('enter-world')
    .click();
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected', {
    timeout: 20_000,
  });
  return { page, characterName };
}

async function moveTo(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate((tile) => window.__webLegendDebug?.moveToTile(tile.x, tile.y), { x, y });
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

test('bag shows quality and stat comparison, sorts gear first, and equips it', async ({
  browser,
}) => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const v4Dir = join(process.cwd(), 'docs', 'phase-reports', 'alpha-06', 'warrior-v4');
  mkdirSync(v4Dir, { recursive: true });
  const { page } = await registerWorld(browser);

  await expect
    .poll(async () => page.getByTestId('gold').innerText(), { timeout: 15_000 })
    .toBe('金币 50');

  await page.getByTestId('inventory-toggle').click();
  await expect(page.getByTestId('inventory-panel')).toBeVisible();

  // The starter weapon sits in the bag, so the panel compares it with the
  // empty weapon slot instead of showing a delta against another item.
  const sword = page.locator('[data-testid="inventory-item"][data-template-id="warrior_sword"]');
  await expect(sword).toHaveCount(1);
  await expect(sword).toHaveAttribute('data-quality', 'common');
  await expect(sword.getByTestId('equipment-comparison')).toHaveAttribute(
    'data-comparison',
    '装备后 攻击 +6',
  );

  await page.getByTestId('inventory-toggle').click();
  await expect(page.getByTestId('inventory-panel')).toBeHidden();

  await moveTo(page, 12, 9);
  await expect(page.getByTestId('shop-toggle')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('shop-toggle').click();
  await expect(page.getByTestId('shop-panel')).toBeVisible();

  const armorOffer = page.locator('[data-testid="shop-offer"][data-template-id="cloth_armor"]');
  await expect(armorOffer).toBeVisible();
  // Every bonus the content defines is shown, including secondary stats.
  await expect(
    page.locator('[data-testid="shop-offer"][data-template-id="leather_armor"]'),
  ).toContainText('防御 +5 · 生命 +15');
  await armorOffer.getByTestId('shop-buy').click();
  await expect(page.getByTestId('shop-gold')).toHaveText('金币 10', { timeout: 10_000 });

  // The docked merchant panel leaves the top HUD toggles reachable: opening
  // the bag replaces the shop without closing it first (TD-CLI-14).
  await page.getByTestId('inventory-toggle').click();
  await expect(page.getByTestId('inventory-panel')).toBeVisible();
  await expect(page.getByTestId('shop-panel')).toBeHidden();

  const armor = page.locator('[data-testid="inventory-item"][data-template-id="cloth_armor"]');
  await expect(armor).toHaveCount(1);
  await expect(armor).toHaveAttribute('data-quality', 'common');
  await expect(armor.locator('.bag-item-meta')).toHaveText('防御 +2');
  await expect(armor.getByTestId('equipment-comparison')).toHaveAttribute(
    'data-comparison',
    '装备后 防御 +2',
  );
  await page.screenshot({ path: join(ARTIFACT_DIR, 'bag-comparison.png') });

  // Sorting is a display-only view: equipment first, consumables last.
  await page.getByTestId('bag-sort').click();
  await expect(page.getByTestId('bag-sort')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('inventory-item').last()).toHaveAttribute(
    'data-kind',
    'consumable',
  );
  await expect(page.getByTestId('inventory-item').first()).toHaveAttribute(
    'data-kind',
    /weapon|armor/u,
  );
  await page.screenshot({ path: join(ARTIFACT_DIR, 'bag-sorted.png') });

  await armor.getByTestId('equip-item').click();
  await expect(page.getByTestId('equipment-armor')).toHaveAttribute(
    'data-template-id',
    'cloth_armor',
    { timeout: 10_000 },
  );
  await expect(page.getByTestId('equipment-armor')).toContainText('防御 +2');
  await expect(
    page.locator('[data-testid="inventory-item"][data-template-id="cloth_armor"]'),
  ).toHaveCount(0);
  await expect(page.getByTestId('bag-stats')).toContainText('防御 10');
  await page.screenshot({ path: join(ARTIFACT_DIR, 'armor-equipped.png') });

  // The server projected the committed armour into the public appearance;
  // the scene composes the azure set without reloading the page (ADR-072).
  await expect
    .poll(
      async () =>
        page.evaluate(() => window.__webLegendDebug?.selfAppearance().appearanceSet ?? ''),
      { timeout: 10_000 },
    )
    .toBe('warrior_azure');
  const appearance = await page.evaluate(() => window.__webLegendDebug?.selfAppearance());
  const layers = appearance?.layers ?? [];
  expect(layers.map((layer) => layer.slot)).toContain('armor');
  expect(layers.find((layer) => layer.slot === 'armor')?.textureKey).toContain('armor_azure');
  expect(layers.find((layer) => layer.slot === 'helm')?.textureKey).toContain('helm_azure');
  expect(layers.find((layer) => layer.slot === 'shield')?.textureKey).toContain('shield_azure');
  // Only armour was committed here; the base body must not grow a weapon.
  expect(layers.find((layer) => layer.slot === 'weapon')).toBeUndefined();
  await page.screenshot({ path: join(v4Dir, 'equipment-1280.png') });
  await page.evaluate(() => {
    const id = 'audit-hide-hud';
    if (document.getElementById(id)) return;
    const style = document.createElement('style');
    style.id = id;
    style.textContent = '.shell > *:not(.canvas-layer) { visibility: hidden !important; }';
    document.head.appendChild(style);
  });
  await page.screenshot({ path: join(v4Dir, 'equipment-canvas-1280.png') });
  await page.evaluate(() => document.getElementById('audit-hide-hud')?.remove());
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(v4Dir, 'equipment-1600.png') });
  await page.setViewportSize({ width: 1280, height: 720 });
});

test('a mage mounts its staff on the base body, then wears the class robe', async ({ browser }) => {
  const artifactDir = join(process.cwd(), 'docs', 'phase-reports', 'alpha-06', 'mage-gear');
  mkdirSync(artifactDir, { recursive: true });
  const { page } = await registerWorld(browser, 'mage');

  await expect
    .poll(async () => page.getByTestId('gold').innerText(), { timeout: 15_000 })
    .toBe('金币 50');

  await page.getByTestId('inventory-toggle').click();
  const staff = page.locator('[data-testid="inventory-item"][data-template-id="mage_staff"]');
  await expect(staff).toHaveCount(1);
  await staff.getByTestId('equip-item').click();
  await expect(page.getByTestId('equipment-weapon')).toHaveAttribute(
    'data-template-id',
    'mage_staff',
    { timeout: 10_000 },
  );

  // A lone weapon needs the base set so the staff mounts on the bare body.
  await expect
    .poll(
      async () =>
        page.evaluate(() => window.__webLegendDebug?.selfAppearance().appearanceSet ?? ''),
      { timeout: 10_000 },
    )
    .toBe('base_underwear');
  await expect
    .poll(
      async () =>
        page.evaluate(() => window.__webLegendDebug?.selfAppearance().weaponAppearance ?? ''),
      { timeout: 10_000 },
    )
    .toBe('mage_staff');
  const staffLayers =
    (await page.evaluate(() => window.__webLegendDebug?.selfAppearance()))?.layers ?? [];
  expect(staffLayers.find((layer) => layer.slot === 'weapon')?.textureKey).toContain(
    'weapon_staff',
  );

  // Cloth armour is a shared template, so the class set — not cloth_armor's
  // azure warrior set — decides the robe.
  await moveTo(page, 12, 9);
  await expect(page.getByTestId('shop-toggle')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('shop-toggle').click();
  const armorOffer = page.locator('[data-testid="shop-offer"][data-template-id="cloth_armor"]');
  await expect(armorOffer).toBeVisible();
  await armorOffer.getByTestId('shop-buy').click();
  await expect(page.getByTestId('shop-gold')).toHaveText('金币 10', { timeout: 10_000 });

  await page.getByTestId('inventory-toggle').click();
  const armor = page.locator('[data-testid="inventory-item"][data-template-id="cloth_armor"]');
  await expect(armor).toHaveCount(1);
  await armor.getByTestId('equip-item').click();
  await expect(page.getByTestId('equipment-armor')).toHaveAttribute(
    'data-template-id',
    'cloth_armor',
    { timeout: 10_000 },
  );
  await expect
    .poll(
      async () =>
        page.evaluate(() => window.__webLegendDebug?.selfAppearance().appearanceSet ?? ''),
      { timeout: 10_000 },
    )
    .toBe('mage_robe');

  const layers =
    (await page.evaluate(() => window.__webLegendDebug?.selfAppearance()))?.layers ?? [];
  expect(layers.map((layer) => layer.slot)).toEqual(
    expect.arrayContaining(['body', 'armor', 'helm', 'weapon']),
  );
  expect(layers.find((layer) => layer.slot === 'body')?.textureKey).toContain('base_v1_body');
  expect(layers.find((layer) => layer.slot === 'armor')?.textureKey).toContain('armor_robe');
  expect(layers.find((layer) => layer.slot === 'helm')?.textureKey).toContain('helm_hat');
  expect(layers.find((layer) => layer.slot === 'weapon')?.textureKey).toContain('weapon_staff');

  await page.getByTestId('inventory-toggle').click();
  await expect(page.getByTestId('inventory-panel')).toBeHidden();
  await page.screenshot({ path: join(artifactDir, 'mage-armored-1280.png') });
  await page.evaluate(() => {
    const id = 'audit-hide-hud';
    if (document.getElementById(id)) return;
    const style = document.createElement('style');
    style.id = id;
    style.textContent = '.shell > *:not(.canvas-layer) { visibility: hidden !important; }';
    document.head.appendChild(style);
  });
  await page.screenshot({ path: join(artifactDir, 'mage-armored-canvas-1280.png') });
  await page.evaluate(() => document.getElementById('audit-hide-hud')?.remove());
});
