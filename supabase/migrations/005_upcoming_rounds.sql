-- Glow doubles: rounds can have a start time, so they can be set up ahead and shown on everyone's home screen.
-- Run this once in the Supabase SQL Editor after 001-004. Safe to run again.

alter table events add column if not exists start_time time;
create index if not exists events_open_date on events(status, round_date);

-- Same as create_event, plus the start time. The organizer key still only comes back to the phone that made it.
create or replace function create_round(p_course_id text, p_layout_id uuid, p_round_date date, p_start_time time, p_pars int[],
  p_entry_cents int, p_ace_cents int, p_ace_carry_in_cents int, p_second_back boolean)
returns json language plpgsql security definer set search_path = public as $$
declare r json;
begin
  r := create_event(p_course_id, p_layout_id, p_round_date, p_pars, p_entry_cents, p_ace_cents, p_ace_carry_in_cents, p_second_back);
  update events set start_time = p_start_time where id = (r->>'id')::uuid;
  return r;
end $$;

-- Organizer changes the day or start time of a round.
create or replace function set_round_time(p_event uuid, p_key uuid, p_round_date date, p_start_time time)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _require_org(p_event, p_key);
  if p_round_date is null then raise exception 'Pick a date'; end if;
  update events set round_date = p_round_date, start_time = p_start_time where id = p_event;
end $$;
