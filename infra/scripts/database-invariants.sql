-- Asset and economy invariants for Alpha 0.1 acceptance.
-- Every query under "must be zero" is asserted by database-invariants.sh.
\pset pager off
\echo counts
select json_object_agg(name, n) from (
  select 'accounts' as name, count(*) as n from accounts
  union all select 'characters', count(*) from characters
  union all select 'items', count(*) from item_instances
  union all select 'drops', count(*) from world_drops
  union all select 'wallets', count(*) from wallets
  union all select 'ledger', count(*) from currency_ledger
  union all select 'releases', count(*) from content_releases
  union all select 'outbox', count(*) from outbox_events
  union all select 'audits', count(*) from admin_audit_logs
  union all select 'realms', count(*) from realms
) counts;

\echo containers
select json_object_agg(container, n) from (
  select container, count(*) as n from item_instances group by container
) containers;

\echo wallet-ledger-mismatch
select count(*) as n from wallets w
left join (
  select character_id, sum(delta) as total from currency_ledger
  where currency_type = 'gold'
  group by character_id
) l on l.character_id = w.character_id
where coalesce(l.total, 0) <> w.balance;

\echo negative-wallets
select count(*) as n from wallets where balance < 0;

\echo honor-ledger-mismatch
select count(*) as n from characters c
left join (
  select character_id, sum(delta) as total from currency_ledger
  where currency_type = 'honor'
  group by character_id
) l on l.character_id = c.id
where c.honor <> coalesce(l.total, 0);

\echo negative-honor
select count(*) as n from characters where honor < 0;

\echo dup-equip-slot
select count(*) as n from (
  select character_id, equip_slot from item_instances
  where container = 'equipment'
  group by character_id, equip_slot having count(*) > 1
) dup;

\echo dup-inv-slot
select count(*) as n from (
  select character_id, slot_index from item_instances
  where container = 'inventory'
  group by character_id, slot_index having count(*) > 1
) dup;

\echo ground-without-drop
select count(*) as n from item_instances i
left join world_drops d on d.item_instance_id = i.id
where i.container = 'ground' and d.id is null;

\echo claimed-but-ground
select count(*) as n from world_drops d
join item_instances i on i.id = d.item_instance_id
where d.claimed_at is not null and i.container = 'ground';

\echo expired-open-ground
select count(*) as n from world_drops d
join item_instances i on i.id = d.item_instance_id
where d.claimed_at is null and d.expires_at < now() and i.container = 'ground';

-- Cleanup runs every 30s and caps each pass; anything older than two minutes
-- past expiry is a real leak, not a maintenance window.
\echo stale-expired-open-ground
select count(*) as n from world_drops d
join item_instances i on i.id = d.item_instance_id
where d.claimed_at is null
  and d.expires_at < now() - interval '2 minutes'
  and i.container = 'ground';

\echo auction-items-without-listing
select count(*) as n from item_instances i
left join auction_listings l
  on l.item_instance_id = i.id and l.status in ('active', 'expired') and l.claimed_at is null
where i.container = 'auction' and l.id is null;

\echo active-listings-without-auction-item
select count(*) as n from auction_listings l
left join item_instances i on i.id = l.item_instance_id
where l.status = 'active'
  and (i.id is null or i.container <> 'auction' or i.character_id <> l.seller_character_id);

\echo sold-listings-with-auction-item
select count(*) as n from auction_listings l
join item_instances i on i.id = l.item_instance_id
where l.status = 'sold' and i.container = 'auction';

\echo expired-leases
select count(*) as n from character_sessions where lease_expires_at < now();

\echo active-content
select json_agg(row_to_json(t)) from (
  select r.code, c.version
  from realm_active_content a
  join realms r on r.id = a.realm_id
  join content_releases c on c.id = a.content_release_id
  order by r.code
) t;

\echo outbox-status
select json_agg(row_to_json(t)) from (
  select status, count(*) as n from outbox_events group by status order by status
) t;

\echo mail-items-without-attachment
select count(*) as n from item_instances i
left join mail_attachments a on a.item_instance_id = i.id
left join mail_messages m on m.id = a.mail_message_id
where i.container = 'mail'
  and (a.mail_message_id is null or m.deleted_at is not null or m.claimed_at is not null);

\echo attachments-without-mail-item
select count(*) as n from mail_attachments a
join mail_messages m on m.id = a.mail_message_id
left join item_instances i on i.id = a.item_instance_id
where i.id is null or i.container <> 'mail' or i.character_id <> m.recipient_character_id;

\echo claimed-mail-with-attachments
select count(*) as n from mail_messages m
join mail_attachments a on a.mail_message_id = m.id
where m.claimed_at is not null or m.deleted_at is not null;

\echo active-bids-on-ended-listings
select count(*) as n from auction_bids b
join auction_listings l on l.id = b.listing_id
where b.status = 'active' and l.status <> 'active';

\echo listings-with-multiple-active-bids
select count(*) as n from (
  select listing_id from auction_bids where status = 'active'
  group by listing_id having count(*) > 1
) dup;

\echo won-bids-without-sale
select count(*) as n from auction_bids b
join auction_listings l on l.id = b.listing_id
where b.status = 'won'
  and (
    l.status <> 'sold'
    or l.buyer_character_id <> b.bidder_character_id
    or l.claimed_at is null
  );

\echo stale-active-listings
select count(*) as n from auction_listings
where status = 'active' and expires_at < now() - interval '10 minutes';
