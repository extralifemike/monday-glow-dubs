-- Smoke test for the functions, run as the app's anon role against a scratch database.
-- Expect 8 ERROR lines (each marked "expect:"); every true/false check should be t.
\set ON_ERROR_STOP 1
set role anon;
select id as lay from save_layout(null, 'crs_victor_ashe_park', 'Glow', (select jsonb_agg(jsonb_build_object('label', i::text, 'par', 3, 'tee', jsonb_build_array(35.98, -83.99), 'basket', null)) from generate_series(1,18) i)) \gset
\set ON_ERROR_STOP 0
select save_layout(null, 'crs_victor_ashe_park', 'Bad', '[{"label":"1","par":9}]');  -- expect: par 2 to 6
select create_event('crs_victor_ashe_park', :'lay', '2026-12-21', array_fill(3, array[9]), 500, 100, 0, false);  -- expect: must match
\set ON_ERROR_STOP 1
select create_event('crs_victor_ashe_park', :'lay', '2026-12-21', array_fill(3, array[18]), 500, 100, 0, false) as ev \gset
select (:'ev'::json->>'id') as eid, (:'ev'::json->>'code') as code, (:'ev'::json->>'organizer_key') as k \gset
select id as p1 from join_event(:'code', 'Mike', true) \gset
select id as p2 from join_event(lower(:'code'), ' Dave ', false) \gset
select id as p3 from join_event(:'code', 'Amy', true) \gset
select id as p4 from join_event(:'code', 'Bo', false) \gset
select count(*) = 0 as secrets_hidden from event_secrets;
\set ON_ERROR_STOP 0
select add_teams(:'eid', gen_random_uuid(), '[]');            -- expect: key does not match
insert into scores values (gen_random_uuid(), 1, :'eid', 3);   -- expect: denied
\set ON_ERROR_STOP 1
select add_teams(:'eid', :'k', json_build_array(json_build_array(:'p1', :'p2'), json_build_array(:'p3', :'p4'))::jsonb);
\set ON_ERROR_STOP 0
select add_teams(:'eid', :'k', json_build_array(json_build_array(:'p1'))::jsonb);  -- expect: already on a team
\set ON_ERROR_STOP 1
select id as t1 from teams where event_id = :'eid' and num = 1 \gset
select id as t2 from teams where event_id = :'eid' and num = 2 \gset
select set_cards(:'eid', :'k', json_build_array(json_build_object('start_hole', null, 'team_ids', json_build_array(:'t1', :'t2')))::jsonb);
select (select start_hole from cards where event_id = :'eid') is null as no_start_yet;
select set_cards(:'eid', :'k', json_build_array(json_build_object('start_hole', 7, 'team_ids', json_build_array(:'t1', :'t2')))::jsonb);
select set_score(:'t1', 7, 2, '2026-12-21T23:00:00Z');
select set_score(:'t1', 7, 4, '2026-12-21T22:00:00Z');  -- older offline edit: ignored
select set_score(:'t2', 7, 3, now());
select set_score(:'t2', 7, null, now());                -- cleared
select (select strokes from scores where team_id = :'t1' and hole = 7) = 2 as newer_kept,
       (select count(*) from scores where team_id = :'t2') = 0 as cleared,
       (select start_hole from cards where event_id = :'eid') = 7 as card_ok,
       (select count(*) from players where event_id = :'eid' and team_id is not null) = 4 as teamed;
select add_ace(:'eid', :'k', :'p1', 7);
select update_player(:'eid', :'k', :'p2', 'Dave', true, true);
select remove_player(:'eid', :'k', :'p4');
select (select count(*) from aces) = 1 as ace_ok, (select count(*) from teams where event_id = :'eid') = 2 as team_kept;
select status from update_event(:'eid', :'k', array_fill(3, array[18]), 500, 100, 0, true, 'done');
\set ON_ERROR_STOP 0
select set_score(:'t1', 8, 3, now());   -- expect: finished
select join_event(:'code', 'Late', false);  -- expect: finished
\set ON_ERROR_STOP 1
select (add_course('Town of Louisville', 'Louisville', 9, null)).source;
select hole_labels[5] = '5' as labels_copied from events where id = :'eid';
select save_layout(:'lay', 'crs_victor_ashe_park', 'Glow v2', (select jsonb_agg(jsonb_build_object('label', i::text, 'par', 4, 'tee', null, 'basket', null)) from generate_series(1,9) i)) is not null as edited;
select jsonb_array_length(layout_holes) = 18 and layout_holes->0->>'par' = '3' as round_kept_old_layout from events where id = :'eid';
select delete_layout(:'lay');
select layout_id is null and jsonb_array_length(layout_holes) = 18 as round_survives_delete from events where id = :'eid';
\set ON_ERROR_STOP 0
select delete_layout(:'lay');  -- expect: not found
reset role;
