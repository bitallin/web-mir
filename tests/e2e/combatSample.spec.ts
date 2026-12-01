import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

const ARTIFACT_DIR = join(process.cwd(), 'docs', 'phase-reports', 'alpha-03', 'combat-sample');
const PASSWORD = 'alpha-three-combat';
const WOLF_ID = 'wilds_wolf_1';
/** Far from the slimes the auto-attack and class specs use. */
const SLIME_ID = 'wilds_slime_2';

test.describe.configure({ mode: 'serial', timeout: 180_000 });

const opened: { context: BrowserContext; page: Page }[] = [];

function token(): string {
  return randomUUID().replace(/-/gu, '').slice(0, 6);
}

async function registerWorld(
  browser: Browser,
  classId: 'warrior' | 'mage' | 'taoist' = 'warrior',
): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  opened.push({ context, page });
  const username = `combat_${token()}`;
  const characterName = `Cmbt${token()}`;

  await page.goto('/?fresh=1&freshTransfer=1');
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

  await page
    .locator(`[data-testid="character-card"][data-character-name="${characterName}"]`)
    .getByTestId('enter-world')
    .click();
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected', {
    timeout: 20_000,
  });
  return page;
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

async function appearance(page: Page) {
  return page.evaluate(() => window.__webLegendDebug?.selfAppearance() ?? null);
}

async function monsterAppearance(page: Page, monsterId: string) {
  return page.evaluate((id) => window.__webLegendDebug?.monsterAppearance(id) ?? null, monsterId);
}

/** Hides the DOM HUD so a crop shows the Phaser canvas, not panels. */
async function hideHud(page: Page): Promise<void> {
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.id = 'combat-sample-hide-hud';
    style.textContent = '.shell > *:not(.canvas-layer) { visibility: hidden !important; }';
    document.head.appendChild(style);
  });
}

async function hideHudUndo(page: Page): Promise<void> {
  await page.evaluate(() => {
    const style = document.getElementById('combat-sample-hide-hud');
    style?.remove();
  });
}

/** Crops the page around the local player to keep sprite evidence readable. */
async function combatClip(
  page: Page,
): Promise<{ x: number; y: number; width: number; height: number }> {
  const selfId = await page.evaluate(() => window.__webLegendDebug?.selfId() ?? '');
  const point = await page.evaluate(
    (id) => window.__webLegendDebug?.playerScreenPoint(id) ?? null,
    selfId,
  );
  const x = point?.x ?? 640;
  const y = point?.y ?? 360;
  return {
    x: Math.max(0, Math.round(x - 210)),
    y: Math.max(0, Math.round(y - 200)),
    width: 420,
    height: 260,
  };
}

/** Waits for a local impact burst at the wolf, proving the hit layer ran. */
async function waitForWolfImpact(page: Page, monsterId: string): Promise<void> {
  await page.waitForFunction(
    (id) => {
      const debug = window.__webLegendDebug;
      const wolf = debug?.monsterWorldPoint(id);
      if (!debug || !wolf) {
        return false;
      }
      return debug
        .activeImpacts()
        .some((impact) => Math.hypot(impact.x - wolf.x, impact.y - wolf.y) < 60);
    },
    monsterId,
    { timeout: 15_000 },
  );
}

test.beforeAll(() => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
});

test.afterEach(async () => {
  for (const entry of opened.splice(0)) {
    await entry.page.evaluate(() => window.__webLegendDebug?.leaveWorld()).catch(() => undefined);
    await entry.context.close();
  }
});

test('the hero and the wolf render matching eight-direction sheets', async ({ browser }) => {
  const page = await registerWorld(browser);
  await transferToWilds(page);
  await moveTo(page, 33, 21);

  const selfRow = page.locator('[data-testid="player-row"][data-self="true"]');
  await expect(selfRow).toHaveAttribute('data-tile-x', '33', { timeout: 30_000 });
  await expect(selfRow).toHaveAttribute('data-tile-y', '21');

  const wolfRow = page.locator(`[data-testid="monster-row"][data-monster-id="${WOLF_ID}"]`);
  await expect(wolfRow).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(async () => (await monsterAppearance(page, WOLF_ID))?.textureKey, { timeout: 20_000 })
    .toBe('monster-forest_wolf');

  const wolf = await monsterAppearance(page, WOLF_ID);
  const self = await appearance(page);
  expect(wolf?.row).toBe(wolf?.facing);
  expect(wolf?.frame.split(':')[0]).toBe(String(wolf?.row));
  expect(self?.textureKey).toBe('appearance-hero_warrior_v5_body');
  expect(self?.row).toBe(self?.facing);

  // One basic swing: the client must play the hero attack clip, the wolf hurt
  // clip and a local impact burst, all driven by the server's combat events.
  // Screenshots wait until after the swing so the level-1 character is not
  // standing in the level-3 wolf's aggro while the test sets up shots.
  const selfHistory = (await appearance(page))?.history.length ?? 0;
  const wolfHistory = (await monsterAppearance(page, WOLF_ID))?.history.length ?? 0;
  // Engage through the same row click a player uses: the server walks the
  // character into range and keeps swinging, so the capture does not depend
  // on one manually aimed packet landing from a drifting spawn.
  await wolfRow.click();
  await expect(page.getByTestId('auto-attack-bar')).toBeVisible({ timeout: 10_000 });

  await hideHud(page);
  // Resolve the crop before the first hit: screenshot latency is part of the
  // burst window, so no extra round trips between the wait and the capture.
  const clip = await combatClip(page);
  await waitForWolfImpact(page, WOLF_ID);
  await page.screenshot({ path: join(ARTIFACT_DIR, 'hit-feedback-canvas.png'), clip });
  await page.screenshot({ path: join(ARTIFACT_DIR, 'encounter-canvas.png'), clip });
  await page.evaluate(() => window.__webLegendDebug?.stopAutoAttack());
  await hideHudUndo(page);
  await page.screenshot({ path: join(ARTIFACT_DIR, 'encounter-full.png') });

  // The wide capture checks the same scene at the larger acceptance size.
  await page.setViewportSize({ width: 1600, height: 1000 });
  await expect
    .poll(
      async () =>
        Math.round((await page.locator('.canvas-layer canvas').boundingBox())?.width ?? 0),
      {
        timeout: 10_000,
      },
    )
    .toBeGreaterThanOrEqual(1600);
  await page.screenshot({ path: join(ARTIFACT_DIR, 'encounter-wide.png') });

  await expect
    .poll(
      async () => {
        const played = (await appearance(page))?.history.slice(selfHistory) ?? [];
        return played.includes('attack') || played.includes('cast');
      },
      { timeout: 10_000, intervals: [50, 100, 200] },
    )
    .toBe(true);
  await expect
    .poll(
      async () =>
        (await monsterAppearance(page, WOLF_ID))?.history.slice(wolfHistory).includes('hurt') ??
        false,
      { timeout: 10_000, intervals: [50, 100, 200] },
    )
    .toBe(true);
});

for (const classId of ['mage', 'taoist'] as const) {
  test(`the ${classId} wears its reviewed master without a client import`, async ({ browser }) => {
    const page = await registerWorld(browser, classId);
    await expect
      .poll(async () => (await appearance(page))?.textureKey, { timeout: 20_000 })
      .toBe(`character-${classId}`);
    await expect.poll(async () => (await appearance(page))?.clip, { timeout: 10_000 }).toBe('idle');

    await hideHud(page);
    await page.screenshot({ path: join(ARTIFACT_DIR, `${classId}-hero-full.png`) });

    await page.evaluate(() => window.__webLegendDebug?.moveToTile(22, 10));
    await expect
      .poll(async () => (await appearance(page))?.clip, {
        timeout: 10_000,
        intervals: [50, 100, 200],
      })
      .toBe('walk');
  });
}

test('a kill drops loot and the pickup is confirmed by the server', async ({ browser }) => {
  const page = await registerWorld(browser);
  await transferToWilds(page);
  await moveTo(page, 8, 14);

  const slime = page.locator(`[data-testid="monster-row"][data-monster-id="${SLIME_ID}"]`);
  await expect(slime).toBeVisible({ timeout: 30_000 });
  await page.evaluate((id) => window.__webLegendDebug?.attackMonster(id), SLIME_ID);

  await expect(slime).toHaveAttribute('data-state', 'dead', { timeout: 60_000 });
  await page.screenshot({ path: join(ARTIFACT_DIR, 'death-full.png') });
  await hideHud(page);
  await page.screenshot({
    path: join(ARTIFACT_DIR, 'death-canvas.png'),
    clip: await combatClip(page),
  });

  // The combat log keeps the confirmation, so a burst of exp/gold notices
  // cannot hide it the way a transient toast could.
  await expect(page.getByTestId('combat-log')).toContainText('拾取', { timeout: 20_000 });
  await page.screenshot({ path: join(ARTIFACT_DIR, 'pickup-full.png') });
});
