-- Run after 001-004 (and smoke.sql if you like). Expect 4 ERROR lines; every check should print t.
\set ON_ERROR_STOP 0
select id as lay from save_layout(null, 'crs_victor_ashe_park', 'Roster test', (select jsonb_agg(jsonb_build_object('label', i::text, 'par', 3, 'tee', null, 'basket', null)) from generate_series(1,9) i)) \gset
select create_event('crs_victor_ashe_park', :'lay', '2026-12-28', array_fill(3, array[9]), 500, 100, 300, true) as ev \gset
select (:'ev'::json->>'id') as eid, (:'ev'::json->>'code') as code, (:'ev'::json->>'organizer_key') as k \gset

select id as a1, roster_id as ra from join_round(:'code', 'Annie', true, null) \gset
select id as a2 from join_round(:'code', ' annie ', true, null) \gset
select :'a1' = :'a2' as same_name_same_spot;
select id as b1, roster_id as rb from join_round(:'code', 'Ben', false, null) \gset
select id as c1, roster_id as rc from join_round(:'code', 'Cal', true, null) \gset
select id as d1, roster_id as rd from join_round(:'code', 'whatever', true, :'rc') \gset
select :'d1' = :'c1' as saved_id_wins;
select id as d1, roster_id as rd from join_round(:'code', 'Dee', false, gen_random_uuid()) \gset
select (select name from players where id = :'d1') = 'Dee' as unknown_id_falls_back_to_name;
select (select count(*) from roster where lower(name) in ('annie','ben','cal','dee')) = 4 as four_saved;
select join_round(:'code', '', false, null);  -- expect: Name must be 1 to 40

select add_teams(:'eid', :'k', json_build_array(json_build_array(:'a1', :'b1'), json_build_array(:'c1', :'d1'))::jsonb);
select add_ace(:'eid', :'k', :'a1', 4);

select finish_round(:'eid', gen_random_uuid(), '[]');  -- expect: key does not match
select finish_round(:'eid', :'k', json_build_array(json_build_object('player_id', gen_random_uuid(), 'kind', 'first', 'cents', 100))::jsonb);  -- expect: not in this round
select finish_round(:'eid', :'k', json_build_array(
  json_build_object('player_id', :'a1', 'kind', 'first', 'cents', 500),
  json_build_object('player_id', :'b1', 'kind', 'first', 'cents', 500),
  json_build_object('player_id', :'c1', 'kind', 'second', 'cents', 500),
  json_build_object('player_id', :'d1', 'kind', 'second', 'cents', 500),
  json_build_object('player_id', :'a1', 'kind', 'ace', 'cents', 600),
  json_build_object('player_id', :'b1', 'kind', 'ace', 'cents', 0))::jsonb);
select (select status from events where id = :'eid') = 'done' as finished;
select count(*) = 5 as zero_payout_skipped from payouts where event_id = :'eid';
select join_round(:'code', 'Late', false, null);  -- expect: finished

select rounds = 1 and wins = 1 and prize_cents = 500 and ace_pot_cents = 600 and aces = 1 and paid_cents = 600 as annie_row from leaderboard where id = :'ra';
select rounds = 1 and wins = 0 and prize_cents = 500 and paid_cents = 600 as cal_row from leaderboard where id = :'rc';
select update_event(:'eid', :'k', array_fill(3, array[9]), 500, 100, 300, true, 'open');
select count(*) = 0 as reopen_clears_payouts from payouts where event_id = :'eid';
select rounds = 0 and wins = 0 as reopened_not_counted from leaderboard where id = :'ra';
set role anon;
select count(*) >= 4 as anon_reads_board from leaderboard;
select count(*) >= 4 as anon_reads_roster from roster;
reset role;
