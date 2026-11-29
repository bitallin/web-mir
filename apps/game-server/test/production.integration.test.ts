import { request } from 'node:http';
import { createServer as createNetServer } from 'node:net';

import { Client } from '@colyseus/sdk';
import { PROTOCOL_VERSION, STARTER_TOWN_MAP_ID, worldRoomNameFor } from '@web-legend/contracts';
import { createLogger } from '@web-legend/observability';
import { createDatabase, type DatabaseHandle } from '@web-legend/persistence';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { GameServerEnv } from '../src/env';
import { createGameServer, type GameServerRuntime } from '../src/server';
import { ensureTestRealm } from './worldTestHelpers';

async function reservePort(): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const probe = createNetServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      if (address === null || typeof address === 'string') {
        probe.close();
        reject(new Error('Failed to reserve a TCP port'));
        return;
      }
      const { port } = address;
      probe.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(port);
      });
    });
  });
}

function upgradeStatus(port: number, origin: string): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const req = request({
      host: '127.0.0.1',
      port,
      path: '/',
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
        Origin: origin,
      },
    });
    req.on('response', (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    });
    req.on('upgrade', (response) => {
      response.socket?.destroy();
      resolve(response.statusCode ?? 101);
    });
    req.on('error', reject);
    req.end();
  });
}

/**
 * Colyseus room handlers are process-global, so the production server is
 * exercised in its own test file (and therefore its own worker process) to
 * prove that development-only rooms and identity never leak into production.
 */
describe('production game server', () => {
  let runtime: GameServerRuntime;
  let database: DatabaseHandle;
  let baseUrl: string;

  beforeAll(async () => {
    const port = await reservePort();
    const databaseUrl = process.env.DATABASE_URL;
    if (databaseUrl === undefined) {
      throw new Error('DATABASE_URL is required for production gate integration tests');
    }
    database = createDatabase(databaseUrl, { max: 2 });
    // Production mode requires the bound realm at start; the shared one-off
    // test database does not seed it, so this file must not depend on another
    // test file winning the race to create it.
    await ensureTestRealm(database.db);
    const env: GameServerEnv = {
      NODE_ENV: 'production',
      LOG_LEVEL: 'silent',
      GAME_SERVER_HOST: '127.0.0.1',
      GAME_SERVER_PORT: port,
      DATABASE_URL: databaseUrl,
      GAME_SERVER_ID: 'game-server-production-test',
      GAME_SERVER_REALM: 'classic-01',
      GAME_SERVER_ALLOWED_ORIGINS: ['http://localhost:8584'],
      INTERNAL_ADMIN_TOKEN: 'test-internal-admin-token-123',
    };
    runtime = createGameServer({
      env,
      logger: createLogger({
        service: 'game-server',
        level: 'silent',
        destination: { write: () => undefined },
      }),
      database: database.db,
    });
    await runtime.listen();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await runtime?.shutdown();
    await database?.close();
  });

  it('refuses a forged ticket even in production', async () => {
    const client = new Client(baseUrl, { headers: { Origin: 'http://localhost:8584' } });

    await expect(
      client.create(worldRoomNameFor(STARTER_TOWN_MAP_ID), {
        protocolVersion: PROTOCOL_VERSION,
        ticket: 'A'.repeat(43),
      }),
    ).rejects.toMatchObject({ code: 525 });
  });

  it('refuses self-reported identity fields instead of a ticket', async () => {
    const client = new Client(baseUrl, { headers: { Origin: 'http://localhost:8584' } });

    await expect(
      client.create(worldRoomNameFor(STARTER_TOWN_MAP_ID), {
        protocolVersion: PROTOCOL_VERSION,
        ticket: 'A'.repeat(43),
        accountId: 'admin',
        characterId: 'admin',
      }),
    ).rejects.toMatchObject({ code: 525 });
  });

  it('rejects a WebSocket upgrade from an unlisted origin', async () => {
    const port = Number(new URL(baseUrl).port);
    await expect(upgradeStatus(port, 'http://evil.example')).resolves.toBe(403);
  });

  it('lets a listed origin reach the matchmaker', async () => {
    const port = Number(new URL(baseUrl).port);
    await expect(upgradeStatus(port, 'http://localhost:8584')).resolves.not.toBe(403);
  });

  it('does not register the diagnostics room', async () => {
    const client = new Client(baseUrl, { headers: { Origin: 'http://localhost:8584' } });

    await expect(client.create('diagnostics')).rejects.toMatchObject({ code: 520 });
  });
});
