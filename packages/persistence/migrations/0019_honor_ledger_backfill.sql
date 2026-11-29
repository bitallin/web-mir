-- Honour was persisted as a counter before ADR-059 introduced the honour
-- ledger. Give every pre-existing positive balance one opening row so the
-- ledger sum invariant holds from the first migrated character onwards.
INSERT INTO "currency_ledger" (
  "character_id",
  "currency_type",
  "delta",
  "balance_after",
  "reason",
  "reference_id",
  "idempotency_key",
  "created_at"
)
SELECT
  "id",
  'honor',
  "honor",
  "honor",
  'legacy_honor',
  'migration:0019',
  'honor_legacy:' || "id",
  now()
FROM "characters"
WHERE "honor" > 0;
