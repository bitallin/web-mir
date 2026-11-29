import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { setCharacterLevel } from './characterFixture';

const ARTIFACT_DIR = join(process.cwd(), 'docs', 'phase-reports', 'alpha-03', 'dungeon-reconnect');
const PASSWORD = 'alpha-three-reconnect-password';
const INSIDE_TILE = { x: 16, y: 10 };

test.describe.configure({ mode: 'serial', timeout: 300_000 });

const opened: { context: BrowserContext; page: Page }[] = [];

function token(): string {
  return randomUUID().replace(/-/gu, '').slice(0, 6);
}

async function openPage(
  browser: Browser,
  query = '',
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  opened.push({ context, page });
  await page.goto(`/${query}`);
  return { context, page };
}

async function registerWorld(
  browser: Browser,
  query: string,
): Promise<{ page: Page; username: string; name: string }> {
  const { page } = await openPage(browser, query);
  const username = `reconnect_${token()}`;
  const characterName = `Seat${token()}`;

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
  return { page, username, name: characterName };
}

/** A fresh login (no Colyseus reconnection token) for an existing character. */
async function loginWorld(
  browser: Browser,
  username: string,
  characterName: string,
): Promise<Page> {
  const { page } = await openPage(browser);
  await page.getByTestId('auth-username').fill(username);
  await page.getByTestId('auth-password').fill(PASSWORD);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('account-name')).toHaveText(username, { timeout: 20_000 });
  const card = page.locator(
    `[data-testid="character-card"][data-character-name="${characterName}"]`,
  );
  await expect(card).toHaveCount(1, { timeout: 20_000 });
  await card.getByTestId('enter-world').click();
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected', {
    timeout: 30_000,
  });
  return page;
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

test('a member who dropped inside the instance logs back into it', async ({ browser }) => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const alice = await registerWorld(browser, '?fresh=1');
  const roomId = (await alice.page.getByTestId('room-id').textContent())?.trim() ?? '';
  expect(roomId).not.toBe('');
  expect(roomId).not.toBe('—');
  const bob = await registerWorld(browser, `?join=${roomId}`);

  await expect(playerRow(alice.page, bob.name)).toHaveCount(1, { timeout: 20_000 });
  await formParty(alice.page, bob.page, bob.name);

  await moveTo(alice.page, 22, 8);
  await moveTo(bob.page, 23, 9);
  await expect(playerRow(alice.page, alice.name)).toHaveAttribute('data-tile-x', '22', {
    timeout: 15_000,
  });
  await expect(playerRow(bob.page, bob.name)).toHaveAttribute('data-tile-y', '9', {
    timeout: 15_000,
  });

  await alice.page.evaluate(() => window.__webLegendDebug?.interactNpc('trial_envoy'));
  const panel = alice.page.getByTestId('dungeon-panel');
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await expect(panel.getByTestId('dungeon-enter')).toBeEnabled();
  await panel.getByTestId('dungeon-enter').click();
  for (const page of [alice.page, bob.page]) {
    await expect(page.getByTestId('map-name')).toHaveAttribute('data-map-id', 'ashen_altar', {
      timeout: 30_000,
    });
    await expect(page.getByTestId('dungeon-badge')).toBeVisible({ timeout: 10_000 });
    // The transfer message arrives before the instance join finishes; a move
    // sent while the client is still connecting is dropped locally.
    await expect(page.getByTestId('connection-status')).toHaveAttribute(
      'data-status',
      'connected',
      { timeout: 30_000 },
    );
  }
  await expect(playerRow(alice.page, alice.name)).toHaveCount(1, { timeout: 20_000 });

  // Walk the leader into the hall; the member holds the entrance where the
  // nearest monster spawn is out of aggro range.
  await moveTo(alice.page, INSIDE_TILE.x, INSIDE_TILE.y);
  await expect(playerRow(alice.page, alice.name)).toHaveAttribute(
    'data-tile-x',
    String(INSIDE_TILE.x),
    { timeout: 20_000 },
  );
  await expect(playerRow(alice.page, alice.name)).toHaveAttribute(
    'data-tile-y',
    String(INSIDE_TILE.y),
    { timeout: 20_000 },
  );

  // Crash the leader's browser: the socket drops without consent and never
  // comes back, so the server only keeps her seat after the grace window.
  await alice.page.context().close();
  await expect(playerRow(bob.page, alice.name)).toHaveCount(0, { timeout: 35_000 });

  // The party did not shrink: the seat keeps the member on the roster, offline.
  const offlineMember = bob.page.locator(`[data-testid="party-member"][data-name="${alice.name}"]`);
  await expect(bob.page.getByTestId('party-member')).toHaveCount(2, { timeout: 10_000 });
  await expect(offlineMember).toHaveAttribute('data-connected', 'false', { timeout: 10_000 });

  // A fresh login must be routed straight back into the running instance.
  const aliceAgain = await loginWorld(browser, alice.username, alice.name);
  await expect(aliceAgain.getByTestId('map-name')).toHaveAttribute('data-map-id', 'ashen_altar', {
    timeout: 30_000,
  });
  await expect(aliceAgain.getByTestId('dungeon-badge')).toBeVisible({ timeout: 10_000 });
  await expect(playerRow(aliceAgain, alice.name)).toHaveAttribute(
    'data-tile-x',
    String(INSIDE_TILE.x),
    { timeout: 20_000 },
  );
  await expect(playerRow(aliceAgain, alice.name)).toHaveAttribute(
    'data-tile-y',
    String(INSIDE_TILE.y),
    { timeout: 20_000 },
  );
  await expect(aliceAgain.getByTestId('party-member')).toHaveCount(2, { timeout: 15_000 });
  await expect(
    bob.page.locator(`[data-testid="party-member"][data-name="${alice.name}"]`),
  ).toHaveAttribute('data-connected', 'true', { timeout: 15_000 });

  await aliceAgain.screenshot({ path: join(ARTIFACT_DIR, 'rejoined.png') });
});
