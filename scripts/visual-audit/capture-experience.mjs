/**
 * Captures real browser evidence for the experience audit against the shared
 * dev stack. It never writes game state: it registers a throwaway account and
 * walks to the starter wilds so the shots match what a player actually sees.
 *
 * Usage: node scripts/visual-audit/capture-experience.mjs [outDir]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { chromium } from '@playwright/test';

process.loadEnvFile('.env');

const BASE = `http://127.0.0.1:${process.env.GAME_WEB_PORT ?? '84'}`;
const OUT = process.argv[2] ?? 'docs/phase-reports/alpha-04/experience-baseline';
const PASSWORD = 'experience-audit';
const token = () => Math.random().toString(36).slice(2, 8);

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});

async function enter(classId, name) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/?fresh=1&freshTransfer=1`);
  await page.getByRole('tab', { name: '注册' }).click();
  await page.getByTestId('auth-username').fill(`audit_${token()}`);
  await page.getByTestId('auth-password').fill(PASSWORD);
  await page.getByTestId('auth-submit').click();
  await page.getByTestId(`class-${classId}`).click();
  await page.getByTestId('character-name').fill(name);
  await page.getByTestId('character-create').click();
  await page
    .locator(`[data-testid="character-card"][data-character-name="${name}"]`)
    .getByTestId('enter-world')
    .click();
  await page
    .locator('[data-testid="connection-status"][data-status="connected"]')
    .waitFor({ timeout: 30_000 });
  return { context, page };
}

async function moveTo(page, x, y) {
  await page.evaluate((tile) => window.__webLegendDebug?.moveToTile(tile.x, tile.y), { x, y });
}

async function hideHud(page, hide) {
  await page.evaluate((on) => {
    const id = 'audit-hide-hud';
    const existing = document.getElementById(id);
    if (!on) {
      existing?.remove();
      return;
    }
    if (existing) return;
    const style = document.createElement('style');
    style.id = id;
    style.textContent = '.shell > *:not(.canvas-layer) { visibility: hidden !important; }';
    document.head.appendChild(style);
  }, hide);
}

const { context, page } = await enter('warrior', `Audit${token()}`);

// Town: the first thing a new player sees.
await page.waitForTimeout(1_200);
await page.screenshot({ path: join(OUT, '01-town-1280.png') });
await hideHud(page, true);
await page.screenshot({ path: join(OUT, '02-town-canvas-1280.png') });
await hideHud(page, false);

// Wilds: walk the same route a player takes through the town gate.
await moveTo(page, 38, 15);
await page.locator('[data-testid="map-name"][data-map-id="starter_wilds"]').waitFor({
  timeout: 40_000,
});
await moveTo(page, 33, 21);
await page.waitForTimeout(2_500);

console.log('map:', await page.getByTestId('map-name').getAttribute('data-map-id'));
console.log(
  'monsters:',
  await page.locator('[data-testid="monster-row"]').evaluateAll((rows) =>
    rows.map((row) => ({
      id: row.getAttribute('data-monster-id'),
      state: row.getAttribute('data-state'),
    })),
  ),
);

await page.screenshot({ path: join(OUT, '03-wilds-1280.png') });

const wolfId = await page
  .locator('[data-testid="monster-row"]')
  .evaluateAll(
    (rows) =>
      rows.map((row) => row.getAttribute('data-monster-id') ?? '').find((id) => id.includes('wolf')) ??
      '',
  );
if (wolfId === '') {
  throw new Error('no wolf spawned in the wilds');
}
console.log('engaging', wolfId);
await page.evaluate((id) => window.__webLegendDebug?.attackMonster(id), wolfId);
await page.getByTestId('auto-attack-bar').waitFor({ timeout: 15_000 });
await page.waitForFunction(
  () => (window.__webLegendDebug?.activeImpacts() ?? []).length > 0,
  undefined,
  { timeout: 20_000 },
);
await page.screenshot({ path: join(OUT, '04-combat-1280.png') });
await hideHud(page, true);
await page.screenshot({ path: join(OUT, '05-combat-canvas-1280.png') });
await hideHud(page, false);
await page.evaluate(() => window.__webLegendDebug?.stopAutoAttack());

// Acceptance size from the brief.
await page.setViewportSize({ width: 1600, height: 1000 });
await page.waitForTimeout(1_200);
await page.screenshot({ path: join(OUT, '06-wilds-1600.png') });

// Character sheet contact sheet for art review.
const sheet = await browser.newPage({ viewport: { width: 1060, height: 840 } });
await sheet.goto(`${BASE}/`);
await sheet.setContent(`<body style="margin:0;background:#14171c">
  <img src="${BASE}/assets/generated/hero_warrior.png" style="width:100%">
</body>`);
await sheet.waitForTimeout(600);
await sheet.screenshot({ path: join(OUT, '07-hero-warrior-sheet.png') });

await context.close();
await browser.close();
console.log(`captured -> ${OUT}`);
