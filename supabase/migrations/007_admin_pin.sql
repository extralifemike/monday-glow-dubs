-- Glow doubles: an admin PIN that lets you take over (and so cancel) any round from any phone or browser.
-- Anyone can still start rounds; the PIN only adds a backup key for you.
-- Run this once in the Supabase SQL Editor after 001-006. Safe to run again.
-- Then set your PIN, also in the SQL Editor (never in the app's code or on GitHub):
--   select set_admin_pin('your-pin-here');
-- Run that line again any time to change the PIN.

-- Only a salted hash of the PIN is kept, in a table the app can't read.
create table if not exists admin_pin (
  id int primary key default 1 check (id = 1),
  salt text not null,
  hash text not null
);
alter table admin_pin enable row level security;
revoke all on admin_pin from anon, authenticated;

-- Wrong tries, so the PIN can't be guessed by trying them all.
create table if not exists admin_tries (at timestamptz not null default now());
alter table admin_tries enable row level security;
revoke all on admin_tries from anon, authenticated;

create or replace function _admin_hash(p_salt text, p_pin text)
returns text language sql immutable as $$
  select encode(sha256(convert_to(p_salt || p_pin, 'UTF8')), 'hex')
$$;
revoke execute on function _admin_hash(text, text) from public, anon, authenticated;

-- Sets or changes the PIN. Only works from the SQL Editor, not from the app.
create or replace function set_admin_pin(p_pin text)
returns text language plpgsql security definer set search_path = public as $$
declare s text := gen_random_uuid()::text;
begin
  if p_pin is null or length(trim(p_pin)) < 6 then
    raise exception 'Use at least 6 characters for the admin PIN';
  end if;
  insert into admin_pin (id, salt, hash) values (1, s, _admin_hash(s, trim(p_pin)))
    on conflict (id) do update set salt = excluded.salt, hash = excluded.hash;
  delete from admin_tries;
  return 'Admin PIN saved';
end $$;
revoke execute on function set_admin_pin(text) from public, anon, authenticated;

-- With the admin PIN, hands this device the organizer key of any round, so the admin can run,
-- cancel or finish it. Returns {"status": ...}: 'ok' (with "key"), 'wrong', 'locked'
-- (10 wrong tries in 15 minutes) or 'nopin' (no PIN set yet).
create or replace function admin_take_round(p_event uuid, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a admin_pin; k uuid;
begin
  select * into a from admin_pin where id = 1;
  if a.id is null then return jsonb_build_object('status', 'nopin'); end if;
  if (select count(*) from admin_tries where at > now() - interval '15 minutes') >= 10 then
    return jsonb_build_object('status', 'locked');
  end if;
  if p_pin is null or _admin_hash(a.salt, trim(p_pin)) <> a.hash then
    insert into admin_tries default values;
    return jsonb_build_object('status', 'wrong');
  end if;
  delete from admin_tries where at < now() - interval '1 day';
  select organizer_key into k from event_secrets where event_id = p_event;
  if k is null then raise exception 'That round no longer exists'; end if;
  return jsonb_build_object('status', 'ok', 'key', k);
end $$;
revoke execute on function admin_take_round(uuid, text) from public;
grant execute on function admin_take_round(uuid, text) to anon, authenticated;
