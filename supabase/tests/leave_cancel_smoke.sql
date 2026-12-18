-- Run after 001-006 on a scratch database. Expect 5 ERROR lines; every check should print t.
\set ON_ERROR_STOP 0
select create_round('crs_victor_ashe_park', null, current_date, '19:00', array_fill(3, array[9]), 500, 100, 0, false) as ev \gset
select (:'ev'::json->>'id') as eid, (:'ev'::json->>'code') as code, (:'ev'::json->>'organizer_key') as k \gset
select id as p1, roster_id as r1 from join_round(:'code', 'Testy', true, null) \gset
select id as p2 from join_round(:'code', 'Pal', true, null) \gset
select id as p3 from join_round(:'code', 'Solo', true, null) \gset
select add_teams(:'eid', :'k', json_build_array(json_build_array(:'p1', :'p2'), json_build_array(:'p3'))::jsonb);
select id as t1 from teams where event_id = :'eid' and num = 1 \gset
select id as t2 from teams where event_id = :'eid' and num = 2 \gset
select set_score(:'t1', 1, 3, now());
select leave_round(:'p1');
select not exists (select 1 from players where id = :'p1') as left_round;
select exists (select 1 from scores where team_id = :'t1') as partner_keeps_scores;
select leave_round(:'p3');
select not exists (select 1 from teams where id = :'t2') as empty_team_removed;
select leave_round(:'p1');   -- already gone: no error
select remove_roster(:'eid', gen_random_uuid(), :'r1');  -- expect: key does not match
select remove_roster(:'eid', :'k', :'r1');
select not exists (select 1 from roster where id = :'r1') as test_name_removed;
select cancel_round(:'eid', gen_random_uuid());  -- expect: key does not match
select cancel_round(:'eid', :'k');
select status = 'cancelled' as cancelled from events where id = :'eid';
select leave_round(:'p2');   -- expect: round is closed
select join_round(:'code', 'Late', false, null);  -- expect: round is finished
-- A finished round keeps its names.
select create_round('crs_victor_ashe_park', null, current_date, null, array_fill(3, array[9]), 500, 100, 0, false) as ev2 \gset
select (:'ev2'::json->>'id') as e2, (:'ev2'::json->>'code') as c2, (:'ev2'::json->>'organizer_key') as k2 \gset
select id as q1, roster_id as rq from join_round(:'c2', 'Keeper', true, null) \gset
select finish_round(:'e2', :'k2', '[]');
select remove_roster(:'e2', :'k2', :'rq');  -- expect: has finished rounds
select exists (select 1 from roster where id = :'rq') as finished_name_kept;
select (update_event(:'eid', :'k', array_fill(3, array[9]), 500, 100, 0, false, 'open')).status = 'open' as uncancel_works;
