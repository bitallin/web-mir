/**
 * Alpha 0.3 economic gate: 1,000 face-to-face trade settlements against real
 * PostgreSQL. The workload runs disjoint pairs of characters concurrently and
 * injects duplicate submissions and rejected offers. After it finishes, the
 * report checks trade-level audit rows and the asset invariants that would
 * expose duplicated or lost gold and items.
 *
 * This exercises the authoritative settlement transaction (`AssetService`),
 * not the in-memory trade session; Room-level invites, offers and locks are
 * covered by the trade integration tests and the browser E2E.
 */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { AssetError, AssetService } from '../../packages/game-application/src/index';
import { isTradeableItem, requireItem, starterKitFor } from '../../packages/game-domain/src/index';
import { TRADE_MAX_GOLD } from '../../packages/contracts/src/index';
import {
  createDatabase,
  insertAccount,
  insertCharacterWithItems,
  itemInstances,
  realms,
  type Character,
  type CharacterClassId,
  type Database,
  type DatabaseHandle,
} from '../../packages/persistence/src/index';
import {
  createTestDatabase,
  dropTestDatabase,
  testDatabaseName,
  testDatabaseUrl,
} from '../../packages/persistence/test/testDatabase';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENV_FILE = join(ROOT, '.env');
if (existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
}

const REALM_CODE = 'classic-01';
const STARTER_GOLD = 1_000;
const TRADE_GOLD = 1;
const PASSWORD_HASH = 'trade-stress-only-hash';

type Options = {
  trades: number;
  pairs: number;
  duplicatesEvery: number;
  failuresEvery: number;
  output: string;
  keepDatabase: boolean;
};

type StackRow = { itemId: string; templateId: string; quantity: number };
type ItemRow = {
  id: string;
  characterId: string;
  templateId: string;
  quantity: number;
  container: string;
};
type WalletRow = { characterId: string; balance: number };
type TradeSideInput = {
  characterId: string;
  items: { itemId: string; quantity: number }[];
  gold: number;
};
type Pair = { index: number; a: Character; b: Character };
type PairResult = {
  index: number;
  settled: number;
  deduplicated: number;
  rejected: number;
  tradeIds: string[];
};
type Check = { name: string; value: number; expected: number; passed: boolean };

function readOptions(): Options {
  const trades = Number(process.env['TRADE_STRESS_TRADES'] ?? '1000');
  const pairs = Number(process.env['TRADE_STRESS_PAIRS'] ?? '25');
  const duplicatesEvery = Number(process.env['TRADE_STRESS_DUPLICATES_EVERY'] ?? '10');
  const failuresEvery = Number(process.env['TRADE_STRESS_FAILURES_EVERY'] ?? '25');
  if (!Number.isInteger(trades) || trades < 1) {
    throw new Error('TRADE_STRESS_TRADES must be a positive integer');
  }
  if (!Number.isInteger(pairs) || pairs < 1 || pairs > trades) {
    throw new Error('TRADE_STRESS_PAIRS must be between 1 and TRADE_STRESS_TRADES');
  }
  if (trades % pairs !== 0) {
    throw new Error('TRADE_STRESS_TRADES must be divisible by TRADE_STRESS_PAIRS');
  }
  if (!Number.isInteger(duplicatesEvery) || duplicatesEvery < 0) {
    throw new Error('TRADE_STRESS_DUPLICATES_EVERY must be a non-negative integer');
  }
  if (!Number.isInteger(failuresEvery) || failuresEvery < 0) {
    throw new Error('TRADE_STRESS_FAILURES_EVERY must be a non-negative integer');
  }
  const outputEnv =
    process.env['TRADE_STRESS_OUTPUT'] ??
    'docs/phase-reports/alpha-03/economic-gate/trade-stress.json';
  return {
    trades,
    pairs,
    duplicatesEvery,
    failuresEvery,
    output: isAbsolute(outputEnv) ? outputEnv : join(ROOT, outputEnv),
    keepDatabase: process.env['TRADE_STRESS_KEEP_DB'] === 'true',
  };
}

function suffix(): string {
  return randomUUID().replace(/-/gu, '').slice(0, 8);
}

async function createPair(db: Database, index: number): Promise<Pair> {
  const [realm] = (await db.select().from(realms)).filter((row) => row.code === REALM_CODE);
  if (realm === undefined) {
    throw new Error('stress realm is missing');
  }
  const classes: readonly CharacterClassId[] = ['warrior', 'mage'];
  const characters: Character[] = [];
  for (let side = 0; side < 2; side += 1) {
    const token = `${suffix()}${String(index)}${String(side)}`;
    const classId = classes[side] ?? 'warrior';
    const account = await insertAccount(db, {
      username: `eco_${token}`.slice(0, 24),
      usernameNormalized: `eco_${token}`.slice(0, 24),
      passwordHash: PASSWORD_HASH,
    });
    const character = await insertCharacterWithItems(
      db,
      {
        accountId: account.id,
        realmId: realm.id,
        name: `E${token}`.slice(0, 12),
        nameNormalized: `e${token}`.slice(0, 12).toLowerCase(),
        classId,
        level: 10,
        exp: 0,
        hp: 300,
        maxHp: 300,
        mp: 120,
        maxMp: 120,
        mapId: 'starter_town',
        x: 2_500,
        y: 16_500,
        facing: 2,
      },
      starterKitFor(classId),
      STARTER_GOLD,
    );
    await db.insert(itemInstances).values([
      {
        templateId: 'cloth_armor',
        characterId: character.id,
        container: 'inventory',
        slotIndex: 10,
        quantity: 1,
      },
      {
        templateId: 'slime_gel',
        characterId: character.id,
        container: 'inventory',
        slotIndex: 11,
        quantity: 10,
      },
    ]);
    characters.push(character);
  }
  const [a, b] = characters;
  if (a === undefined || b === undefined) {
    throw new Error('pair creation returned too few characters');
  }
  return { index, a, b };
}

async function loadTradeableStacks(
  sql: DatabaseHandle['sql'],
  characterId: string,
): Promise<StackRow[]> {
  const rows = await sql<
    { id: string; template_id: string; quantity: number }[]
  >`select id, template_id, quantity::int as quantity
      from item_instances
      where character_id = ${characterId} and container = 'inventory'
      order by slot_index asc`;
  const stacks: StackRow[] = [];
  for (const row of rows) {
    if (isTradeableItem(requireItem(row.template_id))) {
      stacks.push({ itemId: row.id, templateId: row.template_id, quantity: row.quantity });
    }
  }
  return stacks;
}

async function readItems(sql: DatabaseHandle['sql']): Promise<ItemRow[]> {
  return sql<ItemRow[]>`select id, character_id as "characterId", template_id as "templateId",
      quantity::int as quantity, container
    from item_instances
    order by id asc`;
}

async function readWallets(sql: DatabaseHandle['sql']): Promise<WalletRow[]> {
  return sql<WalletRow[]>`select character_id as "characterId", balance::int as balance
    from wallets
    order by character_id asc`;
}

function percentile(samples: readonly number[], fraction: number): number {
  if (samples.length === 0) {
    return 0;
  }
  const sorted = [...samples].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.floor(fraction * sorted.length));
  return sorted[index] ?? 0;
}

function checkEquals(name: string, value: number, expected: number): Check {
  return { name, value, expected, passed: value === expected };
}

function formatMs(value: number): string {
  return value.toFixed(2);
}

async function runPair(
  service: AssetService,
  sql: DatabaseHandle['sql'],
  pair: Pair,
  tradesPerPair: number,
  options: Options,
  latencies: number[],
): Promise<PairResult> {
  let settled = 0;
  let deduplicated = 0;
  let rejected = 0;
  const tradeIds: string[] = [];

  for (let round = 0; round < tradesPerPair; round += 1) {
    const aStacks = await loadTradeableStacks(sql, pair.a.id);
    const bStacks = await loadTradeableStacks(sql, pair.b.id);
    if (aStacks.length === 0 || bStacks.length === 0) {
      throw new Error(
        `pair ${String(pair.index)} ran out of tradeable items at round ${String(round)}`,
      );
    }
    const aPays = round % 2 === 0;
    const sides: [TradeSideInput, TradeSideInput] = [
      {
        characterId: pair.a.id,
        items: aStacks.map((stack) => ({ itemId: stack.itemId, quantity: stack.quantity })),
        gold: aPays ? TRADE_GOLD : 0,
      },
      {
        characterId: pair.b.id,
        items: bStacks.map((stack) => ({ itemId: stack.itemId, quantity: stack.quantity })),
        gold: aPays ? 0 : TRADE_GOLD,
      },
    ];

    if (options.failuresEvery > 0 && round > 0 && round % options.failuresEvery === 0) {
      const failureTradeId = randomUUID();
      try {
        await service.settleTrade({
          tradeId: failureTradeId,
          sides: [{ ...sides[0], gold: TRADE_MAX_GOLD }, sides[1]],
        });
        throw new Error('expected the over-budget trade to be rejected');
      } catch (error) {
        if (!(error instanceof AssetError) || error.code !== 'INSUFFICIENT_GOLD') {
          throw error;
        }
        rejected += 1;
      }
    }

    const tradeId = randomUUID();
    tradeIds.push(tradeId);
    const started = performance.now();
    if (options.duplicatesEvery > 0 && round > 0 && round % options.duplicatesEvery === 0) {
      const results = await Promise.all([
        service.settleTrade({ tradeId, sides }),
        service.settleTrade({ tradeId, sides }),
      ]);
      const fresh = results.filter((result) => !result.deduplicated).length;
      const duplicate = results.filter((result) => result.deduplicated).length;
      if (fresh !== 1 || duplicate !== 1) {
        throw new Error(
          `pair ${String(pair.index)} round ${String(round)} settled ${String(fresh)} times and deduplicated ${String(duplicate)} times`,
        );
      }
      settled += 1;
      deduplicated += 1;
    } else {
      const result = await service.settleTrade({ tradeId, sides });
      if (result.deduplicated) {
        throw new Error(
          `pair ${String(pair.index)} round ${String(round)} was unexpectedly a duplicate`,
        );
      }
      settled += 1;
    }
    latencies.push(performance.now() - started);
  }

  return { index: pair.index, settled, deduplicated, rejected, tradeIds };
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run the trade stress with NODE_ENV=production');
  }
  const options = readOptions();
  const baseUrl = process.env['TEST_DATABASE_URL'] ?? process.env['DATABASE_URL'];
  if (baseUrl === undefined || baseUrl.length === 0) {
    throw new Error('DATABASE_URL or TEST_DATABASE_URL is required');
  }

  const databaseName = testDatabaseName();
  const tradesPerPair = options.trades / options.pairs;
  let handle: DatabaseHandle | undefined;
  const latencies: number[] = [];
  try {
    await createTestDatabase(baseUrl, databaseName);
    handle = createDatabase(testDatabaseUrl(baseUrl, databaseName), {
      max: Math.min(20, options.pairs + 2),
    });
    const db = handle.db;
    const sql = handle.sql;

    await db
      .insert(realms)
      .values({ code: REALM_CODE, name: '经济门禁', status: 'active' })
      .onConflictDoNothing({ target: realms.code });

    const pairs: Pair[] = [];
    for (let index = 0; index < options.pairs; index += 1) {
      pairs.push(await createPair(db, index));
    }

    const initialItems = await readItems(sql);
    const initialWallets = await readWallets(sql);
    const initialGold = initialWallets.reduce((total, wallet) => total + wallet.balance, 0);
    const initialTemplateTotals = new Map<string, { quantity: number; rows: number }>();
    for (const item of initialItems) {
      const current = initialTemplateTotals.get(item.templateId) ?? { quantity: 0, rows: 0 };
      current.quantity += item.quantity;
      current.rows += 1;
      initialTemplateTotals.set(item.templateId, current);
    }

    const service = new AssetService(db, { rng: () => 0.5 });
    const started = performance.now();
    const pairResults = await Promise.all(
      pairs.map((pair) => runPair(service, sql, pair, tradesPerPair, options, latencies)),
    );
    const durationMs = performance.now() - started;

    const settled = pairResults.reduce((total, result) => total + result.settled, 0);
    const deduplicated = pairResults.reduce((total, result) => total + result.deduplicated, 0);
    const rejected = pairResults.reduce((total, result) => total + result.rejected, 0);

    const finalItems = await readItems(sql);
    const finalWallets = await readWallets(sql);
    const finalGold = finalWallets.reduce((total, wallet) => total + wallet.balance, 0);

    const checks: Check[] = [];
    const expectedDuplicates =
      options.duplicatesEvery === 0
        ? 0
        : pairs.length * Math.floor((tradesPerPair - 1) / options.duplicatesEvery);
    const expectedRejections =
      options.failuresEvery === 0
        ? 0
        : pairs.length * Math.floor((tradesPerPair - 1) / options.failuresEvery);
    checks.push(checkEquals('settledTrades', settled, options.trades));
    checks.push(checkEquals('duplicateSubmissions', deduplicated, expectedDuplicates));
    checks.push(checkEquals('rejectedOffers', rejected, expectedRejections));

    const totalExpectedCommands = settled * 2;
    const [commandCount] = await sql<{ n: number }[]>`
      select count(*)::int as n from asset_commands where kind = 'trade_settle'`;
    checks.push(
      checkEquals('assetCommandsPerSettlement', commandCount?.n ?? -1, totalExpectedCommands),
    );
    const [distinctCommands] = await sql<{ n: number }[]>`
      select count(distinct idempotency_key)::int as n
      from asset_commands where kind = 'trade_settle'`;
    checks.push(
      checkEquals('uniqueIdempotencyKeys', distinctCommands?.n ?? -1, totalExpectedCommands),
    );

    const tradeRefs = await sql<
      { referenceId: string; rows: number; delta: number }[]
    >`select reference_id as "referenceId", count(*)::int as rows, sum(delta)::int as delta
      from currency_ledger
      where reason = 'trade_settle'
      group by reference_id
      order by reference_id asc`;
    const badRefs = tradeRefs.filter((row) => row.rows !== 2 || row.delta !== 0).length;
    checks.push(checkZero('tradeLedgerBalancedReferences', badRefs));
    checks.push(checkEquals('tradeLedgerReferences', tradeRefs.length, settled));
    const knownTradeIds = new Set(pairResults.flatMap((result) => result.tradeIds));
    const unknownRefs = tradeRefs.filter((row) => !knownTradeIds.has(row.referenceId)).length;
    checks.push(checkZero('unknownTradeReferences', unknownRefs));

    const ledgerRows = await sql<
      { characterId: string; delta: number; balanceAfter: number }[]
    >`select character_id as "characterId", delta::int as delta,
        balance_after::int as "balanceAfter"
      from currency_ledger
      order by character_id asc, created_at asc, id asc`;
    const runningBalance = new Map<string, number>();
    let ledgerBalanceDrift = 0;
    for (const row of ledgerRows) {
      const next = (runningBalance.get(row.characterId) ?? 0) + row.delta;
      if (next !== row.balanceAfter) {
        ledgerBalanceDrift += 1;
      }
      runningBalance.set(row.characterId, next);
    }
    checks.push(checkZero('ledgerBalanceAfterDrift', ledgerBalanceDrift));
    let ledgerRunningTotalDrift = 0;
    for (const [characterId, total] of runningBalance) {
      const wallet = finalWallets.find((entry) => entry.characterId === characterId);
      if ((wallet?.balance ?? 0) !== total) {
        ledgerRunningTotalDrift += 1;
      }
    }
    checks.push(checkZero('ledgerRunningTotalDrift', ledgerRunningTotalDrift));

    const [walletMismatch] = await sql<{ n: number }[]>`
      select count(*)::int as n from wallets w
      left join (
        select character_id, sum(delta)::int as total from currency_ledger group by character_id
      ) l on l.character_id = w.character_id
      where coalesce(l.total, 0) <> w.balance`;
    checks.push(checkZero('walletLedgerMismatch', walletMismatch?.n ?? -1));
    const [negativeWallets] = await sql<{ n: number }[]>`
      select count(*)::int as n from wallets where balance < 0`;
    checks.push(checkZero('negativeWallets', negativeWallets?.n ?? -1));
    const [duplicateEquip] = await sql<{ n: number }[]>`
      select count(*)::int as n from (
        select character_id, equip_slot from item_instances
        where container = 'equipment'
        group by character_id, equip_slot having count(*) > 1
      ) duplicate`;
    checks.push(checkZero('duplicateEquipmentSlots', duplicateEquip?.n ?? -1));
    const [duplicateInventory] = await sql<{ n: number }[]>`
      select count(*)::int as n from (
        select character_id, slot_index from item_instances
        where container = 'inventory'
        group by character_id, slot_index having count(*) > 1
      ) duplicate`;
    checks.push(checkZero('duplicateInventorySlots', duplicateInventory?.n ?? -1));
    const [groundItems] = await sql<{ n: number }[]>`
      select count(*)::int as n from item_instances where container = 'ground'`;
    checks.push(checkZero('groundItems', groundItems?.n ?? -1));
    const [drops] = await sql<{ n: number }[]>`
      select count(*)::int as n from world_drops`;
    checks.push(checkZero('worldDrops', drops?.n ?? -1));

    checks.push(checkEquals('goldBefore', finalGold, initialGold));

    const finalTemplateTotals = new Map<string, { quantity: number; rows: number }>();
    for (const item of finalItems) {
      const current = finalTemplateTotals.get(item.templateId) ?? { quantity: 0, rows: 0 };
      current.quantity += item.quantity;
      current.rows += 1;
      finalTemplateTotals.set(item.templateId, current);
    }
    let templateQuantityDrift = 0;
    let templateRowDrift = 0;
    for (const [templateId, initial] of initialTemplateTotals) {
      const final = finalTemplateTotals.get(templateId) ?? { quantity: 0, rows: 0 };
      templateQuantityDrift += Math.abs(final.quantity - initial.quantity);
      templateRowDrift += Math.abs(final.rows - initial.rows);
    }
    for (const [templateId, final] of finalTemplateTotals) {
      if (!initialTemplateTotals.has(templateId)) {
        templateQuantityDrift += final.quantity;
        templateRowDrift += final.rows;
      }
    }
    checks.push(checkZero('templateQuantityDrift', templateQuantityDrift));
    checks.push(checkZero('templateRowDrift', templateRowDrift));

    const initialById = new Map(initialItems.map((item) => [item.id, item]));
    const finalById = new Map(finalItems.map((item) => [item.id, item]));
    let missingItemIds = 0;
    let unexpectedItemIds = 0;
    for (const id of initialById.keys()) {
      if (!finalById.has(id)) {
        missingItemIds += 1;
      }
    }
    for (const id of finalById.keys()) {
      if (!initialById.has(id)) {
        unexpectedItemIds += 1;
      }
    }
    checks.push(checkZero('missingItemInstances', missingItemIds));
    checks.push(checkZero('unexpectedItemInstances', unexpectedItemIds));

    const pairIndexByCharacter = new Map<string, number>();
    const teammate = new Map<string, string>();
    for (const pair of pairs) {
      pairIndexByCharacter.set(pair.a.id, pair.index);
      pairIndexByCharacter.set(pair.b.id, pair.index);
      teammate.set(pair.a.id, pair.b.id);
      teammate.set(pair.b.id, pair.a.id);
    }
    const settledByPair = new Map(pairResults.map((result) => [result.index, result.settled]));
    let wrongItemOwners = 0;
    for (const item of initialItems) {
      const final = finalById.get(item.id);
      if (final === undefined) {
        continue;
      }
      const tradeable = isTradeableItem(requireItem(item.templateId));
      const mate = teammate.get(item.characterId);
      const pairIndex = pairIndexByCharacter.get(item.characterId);
      if (mate === undefined || pairIndex === undefined) {
        wrongItemOwners += 1;
        continue;
      }
      const swaps = settledByPair.get(pairIndex) ?? 0;
      const expectedOwner = tradeable && swaps % 2 === 1 ? mate : item.characterId;
      if (final.characterId !== expectedOwner) {
        wrongItemOwners += 1;
      }
    }
    checks.push(checkZero('wrongItemOwners', wrongItemOwners));

    const initialBalance = new Map(
      initialWallets.map((wallet) => [wallet.characterId, wallet.balance]),
    );
    let wrongWallets = 0;
    for (const wallet of finalWallets) {
      const initial = initialBalance.get(wallet.characterId);
      const pairIndex = pairIndexByCharacter.get(wallet.characterId);
      if (initial === undefined || pairIndex === undefined) {
        wrongWallets += 1;
        continue;
      }
      const pairSettled = settledByPair.get(pairIndex) ?? 0;
      const paid = Math.ceil(pairSettled / 2);
      const received = Math.floor(pairSettled / 2);
      const isPayerFirst =
        pairs.find((pair) => pair.index === pairIndex)?.a.id === wallet.characterId;
      const expected = isPayerFirst
        ? initial - paid * TRADE_GOLD + received * TRADE_GOLD
        : initial - received * TRADE_GOLD + paid * TRADE_GOLD;
      if (wallet.balance !== expected) {
        wrongWallets += 1;
      }
    }
    checks.push(checkZero('wrongWalletBalances', wrongWallets));

    const sortedLatencies = [...latencies].sort((left, right) => left - right);
    const report = {
      generatedAt: new Date().toISOString(),
      database: { name: databaseName, kept: options.keepDatabase },
      config: options,
      workload: {
        settled,
        deduplicated,
        rejected,
        expectedSettled: options.trades,
        durationMs: Number(durationMs.toFixed(1)),
        settlementOpsPerSecond: Number((settled / (durationMs / 1_000)).toFixed(1)),
      },
      latencyMs: {
        samples: sortedLatencies.length,
        p50: Number(percentile(sortedLatencies, 0.5).toFixed(2)),
        p95: Number(percentile(sortedLatencies, 0.95).toFixed(2)),
        p99: Number(percentile(sortedLatencies, 0.99).toFixed(2)),
        max: Number((sortedLatencies[sortedLatencies.length - 1] ?? 0).toFixed(2)),
      },
      totals: {
        goldBefore: initialGold,
        goldAfter: finalGold,
        itemsBefore: initialItems.length,
        itemsAfter: finalItems.length,
      },
      checks,
      verdict: checks.every((check) => check.passed) ? 'pass' : 'fail',
    };

    await mkdir(dirname(options.output), { recursive: true });
    await writeFile(options.output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

    process.stdout.write(
      [
        `trade stress: ${String(settled)} settled (${String(options.trades)} expected), ` +
          `${String(deduplicated)} duplicate submissions, ${String(rejected)} rejected offers`,
        `duration ${formatMs(durationMs)}ms, settlement p50 ${formatMs(report.latencyMs.p50)}ms / ` +
          `p95 ${formatMs(report.latencyMs.p95)}ms / p99 ${formatMs(report.latencyMs.p99)}ms`,
        `gold ${String(initialGold)} -> ${String(finalGold)}, items ${String(initialItems.length)} -> ${String(finalItems.length)}`,
        ...checks.map(
          (check) =>
            `${check.passed ? 'ok' : 'FAIL'} ${check.name}=${String(check.value)} (expected ${String(check.expected)})`,
        ),
        `verdict: ${report.verdict} (${options.output})`,
      ].join('\n') + '\n',
    );
    if (report.verdict !== 'pass') {
      process.exitCode = 1;
    }
  } finally {
    if (handle !== undefined) {
      await handle.close();
    }
    if (!options.keepDatabase) {
      await dropTestDatabase(baseUrl, databaseName);
    } else {
      process.stdout.write(`kept stress database: ${databaseName}\n`);
    }
  }
}

function checkZero(name: string, value: number): Check {
  return checkEquals(name, value, 0);
}

await main();
