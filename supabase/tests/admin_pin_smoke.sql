-- Run after 001-007 on a scratch database. Don't run on the real project. Every check should print t.
\set ON_ERROR_STOP on
select (admin_take_round(gen_random_uuid(), 'x')->>'status') = 'nopin' as nopin_before_set;
select set_admin_pin('secret99') = 'Admin PIN saved' as pin_set;
select (select hash from admin_pin) not like '%secret99%' as only_hash_kept;
select create_round('crs_victor_ashe_park', null, current_date, '19:00', array_fill(3, array[9]), 500, 100, 0, false) as ev \gset
select (:'ev'::json->>'id') as eid, (:'ev'::json->>'organizer_key') as k \gset
select (admin_take_round(:'eid', 'nope')->>'status') = 'wrong' as wrong_pin;
select (admin_take_round(:'eid', ' secret99 ')->>'key') = :'k' as right_pin_gives_key;
select cancel_round(:'eid', (admin_take_round(:'eid', 'secret99')->>'key')::uuid) \gset
select (select status from events where id = :'eid') = 'cancelled' as cancelled;
do $$ begin for i in 1..10 loop perform admin_take_round(gen_random_uuid(), 'bad'); end loop; end $$;
select (admin_take_round(:'eid', 'secret99')->>'status') = 'locked' as locks_after_10;
select set_admin_pin('secret99') = 'Admin PIN saved' as reset_clears_lock;
select (admin_take_round(:'eid', 'secret99')->>'status') = 'ok' as works_again;
select not has_function_privilege('anon', 'set_admin_pin(text)', 'execute') as anon_cannot_set;
select has_function_privilege('anon', 'admin_take_round(uuid, text)', 'execute') as anon_can_try;
select not has_table_privilege('anon', 'admin_pin', 'select') as anon_cannot_read;
select not has_table_privilege('anon', 'admin_tries', 'select') as anon_cannot_read_tries;
