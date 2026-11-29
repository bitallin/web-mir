import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

const ARTIFACT_DIR = join(process.cwd(), 'docs', 'phase-reports', 'alpha-03', 'world-chat');
const PASSWORD = 'alpha-three-world-chat-password';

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
  const username = `worldchat_${token()}`;
  const characterName = `World${token()}`;

  await page.goto(`/${query}`);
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

async function transferToWilds(page: Page): Promise<void> {
  await page.evaluate(() => window.__webLegendDebug?.moveToTile(38, 15));
  await expect(page.getByTestId('map-name')).toHaveAttribute('data-map-id', 'starter_wilds', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected', {
    timeout: 20_000,
  });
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

test('world chat reaches another map while nearby chat stays local', async ({ browser }) => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const alice = await registerWorld(browser, '?fresh=1');
  const roomId = (await alice.page.getByTestId('room-id').textContent())?.trim() ?? '';
  expect(roomId).not.toBe('');
  expect(roomId).not.toBe('—');
  const bob = await registerWorld(browser, `?join=${roomId}`);
  await transferToWilds(bob.page);

  // The world tab is available without a party or guild.
  await expect(alice.page.getByTestId('chat-filter-world')).toBeEnabled();

  // Nearby chat is for the hosting room; the wilds player must not see it.
  await alice.page.getByTestId('chat-input').fill('town only');
  await alice.page.getByTestId('chat-send').click();
  await expect(alice.page.getByTestId('chat-message').filter({ hasText: 'town only' })).toHaveCount(
    1,
  );
  await expect(bob.page.getByTestId('chat-message').filter({ hasText: 'town only' })).toHaveCount(
    0,
  );

  // World chat crosses the map boundary through the process directory.
  await alice.page.getByTestId('chat-send-channel').selectOption('world');
  await alice.page.getByTestId('chat-input').fill('world hello across maps');
  await alice.page.getByTestId('chat-send').click();
  const delivered = bob.page
    .getByTestId('chat-message')
    .filter({ hasText: 'world hello across maps' });
  await expect(delivered).toHaveCount(1, { timeout: 15_000 });
  await expect(delivered).toHaveAttribute('data-channel', 'world');

  // The sender's echo starts the local countdown for the realm channel.
  const aliceSend = alice.page.getByTestId('chat-send');
  await expect(aliceSend).toBeDisabled({ timeout: 10_000 });
  await expect(aliceSend).toHaveText(/世界 \d+s/u);

  // A reply from the wilds reaches the town player through the same channel.
  await bob.page.getByTestId('chat-send-channel').selectOption('world');
  await bob.page.getByTestId('chat-input').fill('coming from the wilds');
  await bob.page.getByTestId('chat-send').click();
  await expect(
    alice.page.getByTestId('chat-message').filter({ hasText: 'coming from the wilds' }),
  ).toHaveCount(1, { timeout: 15_000 });

  await bob.page.screenshot({ path: join(ARTIFACT_DIR, 'e2e-world-chat.png') });
});
