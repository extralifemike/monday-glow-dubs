-- Run after 001-005 on a scratch database. Expect 2 ERROR lines; every check should print t.
\set ON_ERROR_STOP 0
select create_round('crs_victor_ashe_park', null, '2026-12-28', '19:00', array_fill(3, array[9]), 500, 100, 0, false) as ev \gset
select (:'ev'::json->>'id') as eid, (:'ev'::json->>'code') as code, (:'ev'::json->>'organizer_key') as k \gset
select start_time = '19:00' and round_date = '2026-12-28' as saved_time from events where id = :'eid';
select create_round('crs_victor_ashe_park', null, '2026-12-28', null, array_fill(3, array[9]), 500, 100, 0, false) is not null as time_optional;
select set_round_time(:'eid', gen_random_uuid(), '2026-12-29', '18:30');  -- expect: key does not match
select set_round_time(:'eid', :'k', null, '18:30');                        -- expect: Pick a date
select set_round_time(:'eid', :'k', '2026-12-29', '18:30');
select start_time = '18:30' and round_date = '2026-12-29' as moved from events where id = :'eid';
set role anon;
select count(*) > 0 as anon_lists_rounds from events where status = 'open';
select count(*) = 0 as keys_hidden from event_secrets;
reset role;
