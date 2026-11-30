/**
 * Captures real browser evidence for the Classic Mir · Modern Quality rework
 * (ADR-067). Registers a throwaway warrior against the shared dev stack and
 * photographs what a player actually sees, plus a canvas-only crop so the
 * character reads apart from the HUD.
 *
 * Usage: node scripts/visual-audit/capture-art-rework.mjs [outDir] [tag]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { chromium } from '@playwright/test';

process.loadEnvFile('.env');

const BASE = `http://127.0.0.1:${process.env.GAME_WEB_PORT ?? '84'}`;
const OUT = process.argv[2] ?? 'docs/phase-reports/alpha-05/art-rework';
const TAG = process.argv[3] ?? 'crimson';
const PASSWORD = 'art-rework';
const token = () => Math.random().toString(36).slice(2, 8);

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});

const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await context.newPage();
const name = `Warr${token()}`;

await page.goto(`${BASE}/?fresh=1&freshTransfer=1`);
await page.getByRole('tab', { name: '注册' }).click();
await page.getByTestId('auth-username').fill(`art_${token()}`);
await page.getByTestId('auth-password').fill(PASSWORD);
await page.getByTestId('auth-submit').click();
await page.getByTestId('class-warrior').click();
await page.getByTestId('character-name').fill(name);
await page.getByTestId('character-create').click();
await page
  .locator(`[data-testid="character-card"][data-character-name="${name}"]`)
  .getByTestId('enter-world')
  .click();
await page
  .locator('[data-testid="connection-status"][data-status="connected"]')
  .waitFor({ timeout: 30_000 });

// Town.
await page.waitForTimeout(1_400);
await page.screenshot({ path: join(OUT, `${TAG}-01-town-1280.png`) });

// Wilds: the same route a new player takes through the gate.
await page.evaluate(() => window.__webLegendDebug?.moveToTile(38, 15));
await page.locator('[data-testid="map-name"][data-map-id="starter_wilds"]').waitFor({ timeout: 40_000 });
await page.evaluate(() => window.__webLegendDebug?.moveToTile(33, 21));
await page.waitForTimeout(2_600);

await page.screenshot({ path: join(OUT, `${TAG}-02-wilds-1280.png`) });
await page.evaluate(() => {
  const id = 'audit-hide-hud';
  if (document.getElementById(id)) return;
  const style = document.createElement('style');
  style.id = id;
  style.textContent = '.shell > *:not(.canvas-layer) { visibility: hidden !important; }';
  document.head.appendChild(style);
});
await page.screenshot({ path: join(OUT, `${TAG}-03-wilds-canvas-1280.png`) });
await page.evaluate(() => document.getElementById('audit-hide-hud')?.remove());

// Lock a wolf and shoot the swing.
const wolfId = await page
  .locator('[data-testid="monster-row"]')
  .evaluateAll(
    (rows) =>
      rows.map((row) => row.getAttribute('data-monster-id') ?? '').find((id) => id.includes('wolf')) ??
      '',
  );
if (wolfId !== '') {
  await page.evaluate((id) => window.__webLegendDebug?.attackMonster(id), wolfId);
  await page.getByTestId('auto-attack-bar').waitFor({ timeout: 15_000 });
  await page.waitForFunction(
    () => (window.__webLegendDebug?.activeImpacts() ?? []).length > 0,
    undefined,
    { timeout: 20_000 },
  );
  await page.screenshot({ path: join(OUT, `${TAG}-04-combat-1280.png`) });
  await page.evaluate(() => window.__webLegendDebug?.stopAutoAttack());
} else {
  console.log('no wolf spawned; skipped combat shot');
}

// Acceptance size from the brief.
await page.setViewportSize({ width: 1600, height: 1000 });
await page.waitForTimeout(1_200);
await page.screenshot({ path: join(OUT, `${TAG}-05-wilds-1600.png`) });

await context.close();
await browser.close();
console.log(`captured ${TAG} -> ${OUT}`);
