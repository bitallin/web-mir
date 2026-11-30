#!/usr/bin/env bash
# Asset/economy invariant report for Alpha acceptance. Exits non-zero when any
# "must be zero" invariant is violated. Requires DATABASE_URL; uses a local
# psql when present and the pinned PostgreSQL image otherwise.
set -euo pipefail

ROOT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
PG_TOOL_IMAGE=${PG_TOOL_IMAGE:-docker.m.daocloud.io/postgres@sha256:a9abf4275f9e99bff8e6aed712b3b7dfec9cac1341bba01c1ffdfce9ff9fc34a}
SQL="$ROOT_DIR/infra/scripts/database-invariants.sql"
# Default to a rolling "latest" file so a routine check never overwrites a
# historical phase report (AGENTS §11: history is append-only).
OUT=${1:-"$ROOT_DIR/docs/phase-reports/database-invariants.txt"}

if [[ -z "${DATABASE_URL:-}" && -f "$ROOT_DIR/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  . "$ROOT_DIR/.env"
  set +a
fi
: "${DATABASE_URL:?DATABASE_URL is required}"

run_psql() {
  if command -v psql >/dev/null 2>&1; then
    psql "$@"
  else
    docker run --rm -i --network host "$PG_TOOL_IMAGE" psql "$@"
  fi
}

mkdir -p "$(dirname "$OUT")"
{
  echo "# database invariants, $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  # Feed SQL on stdin: the docker fallback has no repository mount.
  run_psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -At -f - < "$SQL"
} > "$OUT"

failures=0
check_zero() {
  local name=$1
  local query=$2
  local value
  value=$(run_psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -At -c "$query")
  printf 'assert %s=%s\n' "$name" "$value" | tee -a "$OUT"
  if [[ "$value" != "0" ]]; then
    failures=$((failures + 1))
  fi
}

check_zero wallet_ledger_mismatch \
  "select count(*) from wallets w left join (select character_id, sum(delta) total from currency_ledger where currency_type='gold' group by character_id) l on l.character_id=w.character_id where coalesce(l.total,0)<>w.balance"
check_zero negative_wallets "select count(*) from wallets where balance < 0"
check_zero honor_ledger_mismatch \
  "select count(*) from characters c left join (select character_id, sum(delta) total from currency_ledger where currency_type='honor' group by character_id) l on l.character_id=c.id where c.honor<>coalesce(l.total,0)"
check_zero negative_honor "select count(*) from characters where honor < 0"
check_zero dup_equip_slot "select count(*) from (select character_id, equip_slot from item_instances where container='equipment' group by character_id, equip_slot having count(*)>1) d"
check_zero dup_inv_slot "select count(*) from (select character_id, slot_index from item_instances where container='inventory' group by character_id, slot_index having count(*)>1) d"
check_zero ground_without_drop "select count(*) from item_instances i left join world_drops d on d.item_instance_id=i.id where i.container='ground' and d.id is null"
check_zero claimed_but_ground "select count(*) from world_drops d join item_instances i on i.id=d.item_instance_id where d.claimed_at is not null and i.container='ground'"
check_zero stale_expired_open_ground "select count(*) from world_drops d join item_instances i on i.id=d.item_instance_id where d.claimed_at is null and d.expires_at < now() - interval '2 minutes' and i.container='ground'"
check_zero auction_item_without_listing \
  "select count(*) from item_instances i left join auction_listings l on l.item_instance_id=i.id and l.status in ('active','expired') and l.claimed_at is null where i.container='auction' and l.id is null"
check_zero active_listing_without_auction_item \
  "select count(*) from auction_listings l left join item_instances i on i.id=l.item_instance_id where l.status='active' and (i.id is null or i.container<>'auction' or i.character_id<>l.seller_character_id)"
check_zero sold_listing_with_auction_item \
  "select count(*) from auction_listings l join item_instances i on i.id=l.item_instance_id where l.status='sold' and i.container='auction'"
check_zero mail_item_without_attachment \
  "select count(*) from item_instances i left join mail_attachments a on a.item_instance_id=i.id left join mail_messages m on m.id=a.mail_message_id where i.container='mail' and (a.mail_message_id is null or m.deleted_at is not null or m.claimed_at is not null)"
check_zero attachment_without_mail_item \
  "select count(*) from mail_attachments a join mail_messages m on m.id=a.mail_message_id left join item_instances i on i.id=a.item_instance_id where i.id is null or i.container<>'mail' or i.character_id<>m.recipient_character_id"
check_zero claimed_mail_with_attachments \
  "select count(*) from mail_messages m join mail_attachments a on a.mail_message_id=m.id where m.claimed_at is not null or m.deleted_at is not null"
check_zero active_bids_on_ended_listings \
  "select count(*) from auction_bids b join auction_listings l on l.id=b.listing_id where b.status='active' and l.status<>'active'"
check_zero listings_with_multiple_active_bids \
  "select count(*) from (select listing_id from auction_bids where status='active' group by listing_id having count(*)>1) d"
check_zero won_bids_without_sale \
  "select count(*) from auction_bids b join auction_listings l on l.id=b.listing_id where b.status='won' and (l.status<>'sold' or l.buyer_character_id<>b.bidder_character_id or l.claimed_at is null)"
check_zero stale_active_listings \
  "select count(*) from auction_listings where status='active' and expires_at < now() - interval '10 minutes'"

if [[ "$failures" -ne 0 ]]; then
  echo "invariant failures: $failures (see $OUT)" >&2
  exit 1
fi
echo "all asset invariants passed (report: $OUT)"
