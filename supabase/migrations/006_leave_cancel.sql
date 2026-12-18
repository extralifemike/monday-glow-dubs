-- Glow doubles: cancel a round, leave a round, and remove test names from the saved players.
-- Run this once in the Supabase SQL Editor after 001-005. Safe to run again.

-- A round can now be 'cancelled'. Cancelled rounds leave the home screen and never count
-- toward the leaderboard, stats or the ace pot carry-over (those only look at finished rounds).
alter table events drop constraint if exists events_status_check;
alter table events add constraint events_status_check check (status in ('open','done','cancelled'));

-- Organizer cancels a round. Any payouts it had are removed. (Reopen it with update_event if it was a mistake.)
create or replace function cancel_round(p_event uuid, p_key uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _require_org(p_event, p_key);
  update events set status = 'cancelled' where id = p_event;
  delete from payouts where event_id = p_event;
end $$;

-- A player takes themselves out of an open round. Their partner keeps the team and its scores;
-- a team left with nobody on it is removed.
create or replace function leave_round(p_player uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p players; e events;
begin
  select * into p from players where id = p_player;
  if p.id is null then return; end if;
  select * into e from events where id = p.event_id;
  if e.status <> 'open' then raise exception 'This round is closed, so only the organizer can change it'; end if;
  delete from players where id = p.id;
  if p.team_id is not null and not exists (select 1 from players where team_id = p.team_id) then
    delete from teams where id = p.team_id;
  end if;
end $$;

-- Organizer removes a saved name (like a test name) that has never played a finished round.
-- p_event and p_key are any round the organizer runs, to show they're an organizer.
create or replace function remove_roster(p_event uuid, p_key uuid, p_roster uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _require_org(p_event, p_key);
  if exists (select 1 from players p join events e on e.id = p.event_id where p.roster_id = p_roster and e.status = 'done') then
    raise exception 'This name has finished rounds, so it stays on the leaderboard';
  end if;
  delete from roster where id = p_roster;
end $$;
