import { createDatabase } from '../../packages/persistence/src/index';

export type EnhancementFixture = {
  itemId: string;
  templateId: string;
  level: number;
};

/**
 * Gives one freshly created character enough gold and stones to exercise gear
 * enhancement. The browser still performs the real upgrade command and the
 * real transaction; only the preconditions are seeded (ADR-025).
 */
export async function prepareEnhancement(
  characterName: string,
  options: { gold?: number; stones?: number } = {},
): Promise<EnhancementFixture> {
  const url = process.env.E2E_DATABASE_URL;
  if (url === undefined || url.length === 0) {
    throw new Error('E2E_DATABASE_URL is required to prepare enhancement fixtures');
  }
  const targetGold = options.gold ?? 500;
  const stones = options.stones ?? 2;
  const database = createDatabase(url, { max: 1 });
  try {
    const [character] = await database.sql<{ id: string }[]>`
      select "id" from "public"."characters" where "name" = ${characterName}
    `;
    if (character === undefined) {
      throw new Error(`enhancement fixture: no character named "${characterName}"`);
    }
    const [wallet] = await database.sql<{ balance: number }[]>`
      select "balance" from "public"."wallets" where "character_id" = ${character.id}
    `;
    const current = wallet?.balance ?? 0;
    const delta = targetGold - current;
    if (delta !== 0) {
      await database.sql`
        insert into "public"."wallets" ("character_id", "balance", "version")
        values (${character.id}, ${targetGold}, 1)
        on conflict ("character_id") do update
          set "balance" = ${targetGold}, "version" = "public"."wallets"."version" + 1
      `;
      await database.sql`
        insert into "public"."currency_ledger"
          ("character_id", "currency_type", "delta", "balance_after", "reason", "reference_id", "idempotency_key")
        values (${character.id}, 'gold', ${delta}, ${targetGold}, 'e2e_fixture', ${character.id},
          ${`e2e-enhance:${character.id}`})
      `;
    }

    const [item] = await database.sql<
      { id: string; template_id: string; enhancement_level: number }[]
    >`
      select "id", "template_id", "enhancement_level" from "public"."item_instances"
      where "character_id" = ${character.id} and "container" = 'inventory'
        and "template_id" in ('warrior_sword', 'mage_staff', 'taoist_blade')
      order by "slot_index" limit 1
    `;
    if (item === undefined) {
      throw new Error('enhancement fixture: the character has no starter weapon');
    }

    const used = await database.sql<{ slot_index: number }[]>`
      select "slot_index" from "public"."item_instances"
      where "character_id" = ${character.id} and "container" = 'inventory'
    `;
    const taken = new Set(used.map((row) => row.slot_index));
    let slot = 0;
    while (taken.has(slot)) {
      slot += 1;
    }
    await database.sql`
      insert into "public"."item_instances"
        ("template_id", "character_id", "container", "slot_index", "quantity")
      values ('enhance_stone', ${character.id}, 'inventory', ${slot}, ${stones})
    `;
    return { itemId: item.id, templateId: item.template_id, level: item.enhancement_level };
  } finally {
    await database.close();
  }
}

/**
 * Test-only fixture: seeds a character below full HP so the browser suite can
 * observe server-owned survival help (auto potion) without waiting for a
 * monster to whittle it down. Runs before the character joins a room and only
 * touches the throwaway E2E database (ADR-025).
 */
export async function setCharacterHp(characterName: string, hp: number): Promise<void> {
  const url = process.env.E2E_DATABASE_URL;
  if (url === undefined || url.length === 0) {
    throw new Error('E2E_DATABASE_URL is required to prepare low-HP characters');
  }
  const database = createDatabase(url, { max: 1 });
  try {
    const updated = await database.sql<{ id: string }[]>`
      update "public"."characters" set "hp" = ${hp} where "name" = ${characterName} returning "id"
    `;
    if (updated.length !== 1) {
      throw new Error(`expected one character named "${characterName}", updated ${updated.length}`);
    }
  } finally {
    await database.close();
  }
}

/**
 * Test-only fixture: the browser suite cannot grind enough monsters to reach
 * level 5. It writes to the throwaway E2E database, never the dev stack
 * (ADR-025), before the character joins a room.
 */
export async function setCharacterLevel(characterName: string, level: number): Promise<void> {
  const url = process.env.E2E_DATABASE_URL;
  if (url === undefined || url.length === 0) {
    throw new Error('E2E_DATABASE_URL is required to prepare leveled characters');
  }
  const database = createDatabase(url, { max: 1 });
  try {
    const updated = await database.sql<{ id: string }[]>`
      update "public"."characters" set "level" = ${level} where "name" = ${characterName} returning "id"
    `;
    if (updated.length !== 1) {
      throw new Error(`expected one character named "${characterName}", updated ${updated.length}`);
    }
  } finally {
    await database.close();
  }
}

/**
 * Backdates a seller's active auction listings so the mailbox's lazy expiry
 * conversion can run immediately. The browser still claims the returned item
 * through the real room and transaction; only the clock is prepared here
 * (ADR-025).
 */
export async function expireActiveAuctionListings(characterName: string): Promise<number> {
  const url = process.env.E2E_DATABASE_URL;
  if (url === undefined || url.length === 0) {
    throw new Error('E2E_DATABASE_URL is required to expire auction listings');
  }
  const database = createDatabase(url, { max: 1 });
  try {
    const rows = await database.sql<{ id: string }[]>`
      update "public"."auction_listings"
      set "expires_at" = now() - interval '1 minute', "updated_at" = now()
      where "status" = 'active'
        and "seller_character_id" = (
          select "id" from "public"."characters" where "name" = ${characterName}
        )
      returning "id"
    `;
    return rows.length;
  } finally {
    await database.close();
  }
}
