import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { setCharacterLevel } from './characterFixture';

const ARTIFACT_DIR = join(process.cwd(), 'docs', 'phase-reports', 'alpha-03', 'dungeon');
const PASSWORD = 'alpha-three-dungeon-password';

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
  const username = `dungeon_${token()}`;
  const characterName = `Altar${token()}`;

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
  await setCharacterLevel(characterName, 10);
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
  await page.evaluate(([x, y]) => window.__webLegendDebug?.moveToTile(x ?? 0, y ?? 0), [
    tileX,
    tileY,
  ] as const);
}

async function formParty(alice: Page, bob: Page, bobName: string): Promise<void> {
  const row = playerRow(alice, bobName);
  await expect(row).toHaveCount(1, { timeout: 20_000 });
  await row.getByTestId('player-invite').click();
  const prompt = bob.getByTestId('party-invite');
  await expect(prompt).toBeVisible({ timeout: 15_000 });
  await prompt.getByTestId('party-invite-accept').click();
  await expect(alice.getByTestId('party-member')).toHaveCount(2, { timeout: 15_000 });
  await expect(bob.getByTestId('party-member')).toHaveCount(2, { timeout: 15_000 });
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

test('a party opens the ashen altar instance and returns to town on exit', async ({ browser }) => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const alice = await registerWorld(browser, '?fresh=1');
  const roomId = (await alice.page.getByTestId('room-id').textContent())?.trim() ?? '';
  expect(roomId).not.toBe('');
  expect(roomId).not.toBe('—');
  const bob = await registerWorld(browser, `?join=${roomId}`);

  await expect(playerRow(alice.page, bob.name)).toHaveCount(1, { timeout: 20_000 });
  await formParty(alice.page, bob.page, bob.name);

  // Gather at the trial envoy in the town square (ADR-051 entry range is 3).
  await moveTo(alice.page, 22, 8);
  await moveTo(bob.page, 23, 9);
  await expect(playerRow(alice.page, alice.name)).toHaveAttribute('data-tile-x', '22', {
    timeout: 15_000,
  });
  await expect(playerRow(bob.page, bob.name)).toHaveAttribute('data-tile-y', '9', {
    timeout: 15_000,
  });
  await expect(playerRow(alice.page, bob.name)).toHaveAttribute('data-tile-x', '23', {
    timeout: 15_000,
  });

  await alice.page.evaluate(() => window.__webLegendDebug?.interactNpc('trial_envoy'));
  const panel = alice.page.getByTestId('dungeon-panel');
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await expect(panel.getByTestId('dungeon-requirements')).toContainText('等级 ≥ 8');
  await expect(panel.getByTestId('dungeon-requirements')).toContainText('队伍 2–3 人');
  await expect(panel.getByTestId('dungeon-daily')).toContainText('今日剩余 3 次', {
    timeout: 10_000,
  });
  await expect(panel.getByTestId('dungeon-daily')).toHaveAttribute('data-remaining', '3');
  await expect(panel.getByTestId('dungeon-member')).toHaveCount(2);
  for (const row of await panel.getByTestId('dungeon-member').all()) {
    await expect(row).toHaveAttribute('data-ready', 'true');
  }
  await expect(panel.getByTestId('dungeon-party-size')).toHaveAttribute('data-ok', 'true');
  const enter = panel.getByTestId('dungeon-enter');
  await expect(enter).toBeEnabled();
  await alice.page.screenshot({ path: join(ARTIFACT_DIR, 'dev-e2e-dungeon-panel.png') });

  // A non-leader sees why the button is not theirs.
  await bob.page.evaluate(() => window.__webLegendDebug?.interactNpc('trial_envoy'));
  await expect(bob.page.getByTestId('dungeon-panel')).toBeVisible({ timeout: 10_000 });
  await expect(bob.page.getByTestId('dungeon-not-leader')).toBeVisible();
  await expect(bob.page.getByTestId('dungeon-enter')).toBeDisabled();
  await bob.page.getByTestId('dungeon-close').click();

  await enter.click();
  for (const page of [alice.page, bob.page]) {
    await expect(page.getByTestId('map-name')).toHaveAttribute('data-map-id', 'ashen_altar', {
      timeout: 30_000,
    });
    await expect(page.getByTestId('dungeon-badge')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('dungeon-leave')).toBeVisible();
  }
  await expect(playerRow(alice.page, bob.name)).toHaveCount(1, { timeout: 20_000 });
  await expect(playerRow(bob.page, alice.name)).toHaveCount(1, { timeout: 20_000 });
  await expect(playerRow(alice.page, alice.name)).toHaveAttribute('data-tile-y', '20', {
    timeout: 15_000,
  });
  await alice.page.screenshot({ path: join(ARTIFACT_DIR, 'dev-e2e-dungeon-inside.png') });

  await alice.page.getByTestId('dungeon-leave').click();
  await bob.page.getByTestId('dungeon-leave').click();
  for (const page of [alice.page, bob.page]) {
    await expect(page.getByTestId('map-name')).toHaveAttribute('data-map-id', 'starter_town', {
      timeout: 30_000,
    });
    await expect(page.getByTestId('dungeon-badge')).toHaveCount(0);
  }
  await expect(alice.page.getByTestId('party-panel')).toBeVisible({ timeout: 15_000 });
  await expect(alice.page.getByTestId('party-member')).toHaveCount(2);

  // The spent entry is visible on the next look at the gate (ADR-052).
  await alice.page.evaluate(() => window.__webLegendDebug?.interactNpc('trial_envoy'));
  const reopened = alice.page.getByTestId('dungeon-panel');
  await expect(reopened).toBeVisible({ timeout: 10_000 });
  await expect(reopened.getByTestId('dungeon-daily')).toContainText('今日剩余 2 次', {
    timeout: 10_000,
  });
  await expect(reopened.getByTestId('dungeon-daily')).toHaveAttribute('data-remaining', '2');
  await alice.page.screenshot({ path: join(ARTIFACT_DIR, 'dev-e2e-dungeon-returned.png') });
});
