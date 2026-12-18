-- Glow doubles: saved players (roster), payouts and the leaderboard.
-- Run this once in the Supabase SQL Editor after 001-003. Safe to run again.

-- Everyone who has played, saved across rounds. A name is unique ignoring capitals.
create table if not exists roster (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);
create unique index if not exists roster_name on roster (lower(trim(name)));

alter table players add column if not exists roster_id uuid references roster(id) on delete set null;
create index if not exists players_roster on players(roster_id);

-- Money paid out when a round is finished. Wiped if the round is reopened.
create table if not exists payouts (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  kind text not null check (kind in ('first','second','ace')),
  cents int not null check (cents >= 0)
);
create index if not exists payouts_event on payouts(event_id);

-- Same rule as 001: anyone can read, all writes go through the functions below.
do $$
declare t text;
begin
  foreach t in array array['roster','payouts'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists read_all on %I', t);
    execute format('create policy read_all on %I for select using (true)', t);
  end loop;
end $$;

-- Find a saved player by id or by name, adding the name if it's new.
create or replace function _roster_for(p_name text, p_roster_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare r uuid;
begin
  if p_roster_id is not null then
    select id into r from roster where id = p_roster_id;
    if r is not null then return r; end if;
  end if;
  if length(trim(coalesce(p_name,''))) not between 1 and 40 then raise exception 'Name must be 1 to 40 letters'; end if;
  select id into r from roster where lower(trim(name)) = lower(trim(p_name));
  if r is null then
    insert into roster(name) values (trim(p_name))
    on conflict (lower(trim(name))) do nothing returning id into r;
    if r is null then select id into r from roster where lower(trim(name)) = lower(trim(p_name)); end if;
  end if;
  return r;
end $$;
revoke execute on function _roster_for(text, uuid) from public, anon, authenticated;

-- Join a round as a saved player. Joining twice gives back the same spot.
create or replace function join_round(p_code text, p_name text, p_in_ace boolean, p_roster_id uuid)
returns players language plpgsql security definer set search_path = public as $$
declare e events; p players; r uuid; nm text;
begin
  select * into e from events where code = upper(trim(p_code));
  if e.id is null then raise exception 'No round with that code'; end if;
  if e.status <> 'open' then raise exception 'This round is finished'; end if;
  r := _roster_for(p_name, p_roster_id);
  select * into p from players where event_id = e.id and roster_id = r limit 1;
  if p.id is not null then return p; end if;
  select name into nm from roster where id = r;
  insert into players(event_id, name, in_ace, roster_id) values (e.id, nm, coalesce(p_in_ace,false), r) returning * into p;
  return p;
end $$;

-- Organizer finishes the round and records who won what.
-- p_payouts: [{"player_id": "...", "kind": "first"|"second"|"ace", "cents": 1000}, ...]
create or replace function finish_round(p_event uuid, p_key uuid, p_payouts jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare x jsonb;
begin
  perform _require_org(p_event, p_key);
  if jsonb_typeof(coalesce(p_payouts,'[]'::jsonb)) <> 'array' then raise exception 'Payouts must be a list'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_payouts,'[]'::jsonb)) loop
    if not exists (select 1 from players where id = (x->>'player_id')::uuid and event_id = p_event) then
      raise exception 'Payout player is not in this round';
    end if;
    if coalesce(x->>'kind','') not in ('first','second','ace') then raise exception 'Unknown payout kind'; end if;
    if coalesce((x->>'cents')::int, -1) < 0 then raise exception 'Payout must be 0 or more'; end if;
  end loop;
  delete from payouts where event_id = p_event;
  insert into payouts(event_id, player_id, kind, cents)
    select p_event, (j.v->>'player_id')::uuid, j.v->>'kind', (j.v->>'cents')::int
    from jsonb_array_elements(coalesce(p_payouts,'[]'::jsonb)) as j(v)
    where (j.v->>'cents')::int > 0;
  update events set status = 'done' where id = p_event;
end $$;

-- Reopening a round takes back its payouts.
create or replace function _clear_payouts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'done' and new.status <> 'done' then delete from payouts where event_id = new.id; end if;
  return new;
end $$;
drop trigger if exists events_clear_payouts on events;
create trigger events_clear_payouts after update of status on events
  for each row execute function _clear_payouts();
revoke execute on function _clear_payouts() from public, anon, authenticated;

-- One row per saved player, counting finished rounds only.
-- paid_cents is what they put in (entries plus ace pot buy-ins), so net = prize + ace pot - paid.
create or replace view leaderboard with (security_invoker = true) as
select r.id, r.name,
  coalesce(s.rounds, 0)::int as rounds,
  coalesce(s.paid_cents, 0)::int as paid_cents,
  coalesce(w.wins, 0)::int as wins,
  coalesce(w.prize_cents, 0)::int as prize_cents,
  coalesce(w.ace_pot_cents, 0)::int as ace_pot_cents,
  coalesce(a.aces, 0)::int as aces
from roster r
left join (
  select p.roster_id, count(distinct p.event_id) as rounds,
    sum(e.entry_cents + case when p.in_ace then e.ace_cents else 0 end) as paid_cents
  from players p join events e on e.id = p.event_id and e.status = 'done'
  group by p.roster_id
) s on s.roster_id = r.id
left join (
  select p.roster_id,
    count(distinct case when po.kind = 'first' then po.event_id end) as wins,
    sum(case when po.kind in ('first','second') then po.cents else 0 end) as prize_cents,
    sum(case when po.kind = 'ace' then po.cents else 0 end) as ace_pot_cents
  from payouts po join players p on p.id = po.player_id
  group by p.roster_id
) w on w.roster_id = r.id
left join (
  select p.roster_id, count(*) as aces
  from aces ac join players p on p.id = ac.player_id join events e on e.id = ac.event_id and e.status = 'done'
  group by p.roster_id
) a on a.roster_id = r.id;
grant select on leaderboard to anon, authenticated;

-- Live updates for the new tables.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table roster;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table payouts;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
