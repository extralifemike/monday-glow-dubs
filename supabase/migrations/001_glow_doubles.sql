-- Glow Doubles: tables, read access, and the functions the app calls.
-- Run once in the Supabase SQL editor (or `supabase db push`).

create extension if not exists pgcrypto;

create table if not exists courses (
  id text primary key,
  name text not null check (length(trim(name)) between 1 and 80),
  locality text,
  holes int not null check (holes between 1 and 36),
  pars int[],                       -- null = pars not entered yet
  source text not null default 'custom',
  lat double precision,
  lon double precision,
  created_at timestamptz not null default now()
);

-- A layout is the course as you play it: per hole a label, a par, and where the tee and basket are.
-- holes: [{"label": "1", "par": 3, "tee": [lat, lon] | null, "basket": [lat, lon] | null, "same_as": 1}, ...]
-- same_as (optional) = this hole is played from the same tee and basket as that earlier hole number.
create table if not exists layouts (
  id uuid primary key default gen_random_uuid(),
  course_id text not null references courses(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  holes jsonb not null default '[]',
  updated_at timestamptz not null default now()
);

create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  round_date date not null default current_date,
  course_id text references courses(id) on delete set null,
  course_name text not null,
  layout_id uuid references layouts(id) on delete set null,
  hole_labels text[],              -- copied from the layout when the round starts
  layout_holes jsonb,              -- the layout's holes as they were when the round started
  pars int[] not null,
  entry_cents int not null default 500 check (entry_cents >= 0),
  ace_cents int not null default 100 check (ace_cents >= 0),
  ace_carry_in_cents int not null default 0 check (ace_carry_in_cents >= 0),
  second_back boolean not null default false,  -- 2nd place gets their entries back
  status text not null default 'open' check (status in ('open','done')),
  created_at timestamptz not null default now()
);

alter table events add column if not exists layout_holes jsonb;

-- Organizer keys live apart from events and are never readable by the app.
create table if not exists event_secrets (
  event_id uuid primary key references events(id) on delete cascade,
  organizer_key uuid not null default gen_random_uuid()
);

create table if not exists cards (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  num int not null,
  start_hole int               -- null until the organizer picks it
);

create table if not exists teams (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  num int not null,
  card_id uuid references cards(id) on delete set null,
  unique (event_id, num)
);

create table if not exists players (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  in_ace boolean not null default false,
  paid boolean not null default false,
  team_id uuid references teams(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists scores (
  team_id uuid not null references teams(id) on delete cascade,
  hole int not null,
  event_id uuid not null references events(id) on delete cascade,
  strokes int not null check (strokes between 1 and 20),
  updated_at timestamptz not null default now(),
  primary key (team_id, hole)
);

create table if not exists aces (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  hole int not null,
  created_at timestamptz not null default now()
);

create index if not exists players_event on players(event_id);
create index if not exists teams_event on teams(event_id);
create index if not exists cards_event on cards(event_id);
create index if not exists scores_event on scores(event_id);
create index if not exists aces_event on aces(event_id);

-- Anyone with the app can read (names and scores only). All writes go through the functions below.
do $$
declare t text;
begin
  foreach t in array array['courses','layouts','events','cards','teams','players','scores','aces'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists read_all on %I', t);
    execute format('create policy read_all on %I for select using (true)', t);
  end loop;
end $$;
alter table event_secrets enable row level security;  -- no policy: unreadable

-- ---------- helpers ----------
create or replace function _require_org(p_event uuid, p_key uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from event_secrets where event_id = p_event and organizer_key = p_key) then
    raise exception 'Organizer key does not match this round';
  end if;
end $$;

create or replace function _new_code() returns text
language plpgsql set search_path = public as $$
declare alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ'; c text; i int;
begin
  loop
    c := '';
    for i in 1..4 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from events where code = c);
  end loop;
  return c;
end $$;

-- ---------- courses ----------
create or replace function add_course(p_name text, p_locality text, p_holes int, p_pars int[])
returns courses language plpgsql security definer set search_path = public as $$
declare r courses;
begin
  if p_pars is not null and array_length(p_pars,1) <> p_holes then
    raise exception 'Pars must have one entry per hole';
  end if;
  insert into courses(id, name, locality, holes, pars, source)
  values ('custom_' || replace(gen_random_uuid()::text,'-',''), trim(p_name), nullif(trim(p_locality),''), p_holes, p_pars, 'custom')
  returning * into r;
  return r;
end $$;

create or replace function update_course(p_id text, p_holes int, p_pars int[])
returns courses language plpgsql security definer set search_path = public as $$
declare r courses;
begin
  if p_pars is not null and array_length(p_pars,1) <> p_holes then
    raise exception 'Pars must have one entry per hole';
  end if;
  update courses set holes = p_holes, pars = p_pars where id = p_id returning * into r;
  if r.id is null then raise exception 'Course not found'; end if;
  return r;
end $$;

create or replace function save_layout(p_id uuid, p_course_id text, p_name text, p_holes jsonb)
returns layouts language plpgsql security definer set search_path = public as $$
declare r layouts; h jsonb; n bigint;
begin
  if jsonb_typeof(p_holes) <> 'array' or jsonb_array_length(p_holes) not between 1 and 36 then
    raise exception 'A layout has 1 to 36 holes';
  end if;
  for h, n in select * from jsonb_array_elements(p_holes) with ordinality loop
    if (h->>'par')::int not between 2 and 6 or length(coalesce(h->>'label','')) not between 1 and 8 then
      raise exception 'Each hole needs a label and a par from 2 to 6';
    end if;
    if h ? 'same_as' and h->>'same_as' is not null and (h->>'same_as')::int not between 1 and n - 1 then
      raise exception 'A repeated hole must point to an earlier hole';
    end if;
  end loop;
  if p_id is null then
    insert into layouts(course_id, name, holes) values (p_course_id, trim(p_name), p_holes) returning * into r;
  else
    update layouts set name = trim(p_name), holes = p_holes, updated_at = now() where id = p_id returning * into r;
    if r.id is null then raise exception 'Layout not found'; end if;
  end if;
  return r;
end $$;

-- Rounds keep their own copy of the layout, so deleting or editing one never touches rounds already played.
create or replace function delete_layout(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from layouts where id = p_id;
  if not found then raise exception 'Layout not found'; end if;
end $$;

-- ---------- rounds ----------
create or replace function create_event(p_course_id text, p_layout_id uuid, p_round_date date, p_pars int[],
  p_entry_cents int, p_ace_cents int, p_ace_carry_in_cents int, p_second_back boolean)
returns json language plpgsql security definer set search_path = public as $$
declare c courses; l layouts; e events; k uuid; labels text[];
begin
  select * into c from courses where id = p_course_id;
  if c.id is null then raise exception 'Course not found'; end if;
  if coalesce(array_length(p_pars,1),0) < 1 then raise exception 'Pars are required'; end if;
  if p_layout_id is not null then
    select * into l from layouts where id = p_layout_id and course_id = c.id;
    if l.id is null then raise exception 'Layout not found for this course'; end if;
    select array_agg(x->>'label' order by n) into labels from jsonb_array_elements(l.holes) with ordinality as t(x, n);
    if array_length(labels,1) <> array_length(p_pars,1) then raise exception 'Pars must match the layout''s holes'; end if;
  end if;
  insert into events(code, round_date, course_id, course_name, layout_id, hole_labels, layout_holes, pars, entry_cents, ace_cents, ace_carry_in_cents, second_back)
  values (_new_code(), coalesce(p_round_date, current_date), c.id, c.name, l.id, labels, l.holes, p_pars,
          p_entry_cents, p_ace_cents, coalesce(p_ace_carry_in_cents,0), coalesce(p_second_back,false))
  returning * into e;
  insert into event_secrets(event_id) values (e.id) returning organizer_key into k;
  return json_build_object('id', e.id, 'code', e.code, 'organizer_key', k);
end $$;

create or replace function update_event(p_event uuid, p_key uuid, p_pars int[], p_entry_cents int,
  p_ace_cents int, p_ace_carry_in_cents int, p_second_back boolean, p_status text)
returns events language plpgsql security definer set search_path = public as $$
declare e events;
begin
  perform _require_org(p_event, p_key);
  if exists (select 1 from scores where event_id = p_event and hole > array_length(p_pars,1)) then
    raise exception 'Some scores are on holes past the new hole count';
  end if;
  if exists (select 1 from events where id = p_event and hole_labels is not null and array_length(hole_labels,1) <> array_length(p_pars,1)) then
    raise exception 'This round uses a layout, so the number of holes can''t change';
  end if;
  update events set pars = p_pars, entry_cents = p_entry_cents, ace_cents = p_ace_cents,
    ace_carry_in_cents = p_ace_carry_in_cents, second_back = coalesce(p_second_back,false), status = p_status
  where id = p_event returning * into e;
  return e;
end $$;

-- ---------- players ----------
create or replace function join_event(p_code text, p_name text, p_in_ace boolean)
returns players language plpgsql security definer set search_path = public as $$
declare e events; p players;
begin
  select * into e from events where code = upper(trim(p_code));
  if e.id is null then raise exception 'No round with that code'; end if;
  if e.status <> 'open' then raise exception 'This round is finished'; end if;
  insert into players(event_id, name, in_ace) values (e.id, trim(p_name), coalesce(p_in_ace,false)) returning * into p;
  return p;
end $$;

create or replace function update_player(p_event uuid, p_key uuid, p_player uuid, p_name text, p_in_ace boolean, p_paid boolean)
returns players language plpgsql security definer set search_path = public as $$
declare p players;
begin
  perform _require_org(p_event, p_key);
  update players set name = trim(p_name), in_ace = p_in_ace, paid = p_paid
  where id = p_player and event_id = p_event returning * into p;
  return p;
end $$;

create or replace function remove_player(p_event uuid, p_key uuid, p_player uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _require_org(p_event, p_key);
  delete from players where id = p_player and event_id = p_event;
end $$;

-- ---------- teams ----------
-- p_groups: [[player_id, player_id], [player_id], ...]  Adds teams; never touches existing ones.
create or replace function add_teams(p_event uuid, p_key uuid, p_groups jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare g jsonb; t uuid; n int; pid uuid;
begin
  perform _require_org(p_event, p_key);
  select coalesce(max(num),0) into n from teams where event_id = p_event;
  for g in select * from jsonb_array_elements(p_groups) loop
    if jsonb_array_length(g) < 1 or jsonb_array_length(g) > 3 then raise exception 'A team has 1 to 3 players'; end if;
    n := n + 1;
    insert into teams(event_id, num) values (p_event, n) returning id into t;
    for pid in select (x #>> '{}')::uuid from jsonb_array_elements(g) x loop
      update players set team_id = t where id = pid and event_id = p_event and team_id is null;
      if not found then raise exception 'A player is already on a team or not in this round'; end if;
    end loop;
  end loop;
end $$;

-- Breaks a team up (its players go back to the pool). Its scores are deleted with it.
create or replace function break_team(p_event uuid, p_key uuid, p_team uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _require_org(p_event, p_key);
  delete from teams where id = p_team and event_id = p_event;
end $$;

-- ---------- cards ----------
-- p_cards: [{"start_hole": 1 or null, "team_ids": ["..",".."]}, ...]  Replaces all cards. Scores are kept.
create or replace function set_cards(p_event uuid, p_key uuid, p_cards jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare c jsonb; cid uuid; n int := 0; holes int; tid uuid;
begin
  perform _require_org(p_event, p_key);
  select array_length(pars,1) into holes from events where id = p_event;
  delete from cards where event_id = p_event;
  for c in select * from jsonb_array_elements(p_cards) loop
    n := n + 1;
    if (c->>'start_hole') is not null and (c->>'start_hole')::int not between 1 and holes then raise exception 'Start hole out of range'; end if;
    insert into cards(event_id, num, start_hole) values (p_event, n, nullif(c->>'start_hole','')::int) returning id into cid;
    for tid in select (x #>> '{}')::uuid from jsonb_array_elements(c->'team_ids') x loop
      update teams set card_id = cid where id = tid and event_id = p_event;
    end loop;
  end loop;
end $$;

-- ---------- scores ----------
-- Anyone in the round can score. Older offline edits never overwrite newer ones.
create or replace function set_score(p_team uuid, p_hole int, p_strokes int, p_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare e events;
begin
  select ev.* into e from events ev join teams t on t.event_id = ev.id where t.id = p_team;
  if e.id is null then raise exception 'Team not found'; end if;
  if e.status <> 'open' then raise exception 'This round is finished'; end if;
  if p_hole not between 1 and array_length(e.pars,1) then raise exception 'Hole out of range'; end if;
  if p_strokes is null then
    delete from scores where team_id = p_team and hole = p_hole and updated_at <= p_at;
  else
    insert into scores(team_id, hole, event_id, strokes, updated_at)
    values (p_team, p_hole, e.id, p_strokes, p_at)
    on conflict (team_id, hole) do update set strokes = excluded.strokes, updated_at = excluded.updated_at
      where scores.updated_at <= excluded.updated_at;
  end if;
end $$;

-- ---------- aces ----------
create or replace function add_ace(p_event uuid, p_key uuid, p_player uuid, p_hole int)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _require_org(p_event, p_key);
  insert into aces(event_id, player_id, hole)
  select p_event, id, p_hole from players where id = p_player and event_id = p_event;
end $$;

create or replace function remove_ace(p_event uuid, p_key uuid, p_ace uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _require_org(p_event, p_key);
  delete from aces where id = p_ace and event_id = p_event;
end $$;

-- Lets the organizer link be checked without revealing the key.
create or replace function check_organizer(p_event uuid, p_key uuid)
returns boolean language sql security definer set search_path = public as $$
  select exists (select 1 from event_secrets where event_id = p_event and organizer_key = p_key);
$$;

revoke execute on function _require_org(uuid, uuid) from public, anon, authenticated;
revoke execute on function _new_code() from public, anon, authenticated;

-- Live updates on phones.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table events, players, teams, cards, scores, aces;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
