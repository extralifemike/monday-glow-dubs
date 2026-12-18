-- Test layouts for Plumb Creek Park: Main (9 holes, all par 3, par 27)
-- Main 18 Holes (Main played twice, 18 holes, par 54; holes 10-18 use the tees and baskets of 1-9),
-- Regular 9 Safari 9 (18 holes, par 60) and Alternate (9 holes, par 30, alternate tees).
-- Pars were entered by hand. Tee and basket spots are set later in the layout creator.
update courses set holes = 9, pars = array_fill(3, array[9]) where id = 'crs_plumb_creek_park';

insert into layouts (id, course_id, name, holes)
select '00000000-0000-4000-8000-00000000c001', 'crs_plumb_creek_park', 'Main',
       jsonb_agg(jsonb_build_object('label', i::text, 'par', 3, 'tee', null, 'basket', null) order by i)
from generate_series(1, 9) as i
on conflict (id) do nothing;

insert into layouts (id, course_id, name, holes)
select '00000000-0000-4000-8000-00000000c002', 'crs_plumb_creek_park', 'Main 18 Holes',
       jsonb_agg(jsonb_build_object('label', i::text, 'par', 3, 'tee', null, 'basket', null)
                 || case when i > 9 then jsonb_build_object('same_as', i - 9) else '{}'::jsonb end order by i)
from generate_series(1, 18) as i
on conflict (id) do nothing;

-- Regular 9 Safari 9: 18 holes, par 60. Tees and baskets are placed in the layout creator
-- (holes 1-9 can copy spots from Main's holes there).
insert into layouts (id, course_id, name, holes)
select '00000000-0000-4000-8000-00000000c003', 'crs_plumb_creek_park', 'Regular 9 Safari 9',
       jsonb_agg(jsonb_build_object('label', i::text, 'par', p, 'tee', null, 'basket', null) order by i)
from unnest(array[3,3,3,3,3,3,3,3,3, 4,3,3,5,3,4,4,3,4]) with ordinality as t(p, i)
on conflict (id) do nothing;

-- Alternate: 9 holes, par 30, alternate tees. Its tees and baskets are placed in the layout creator.
insert into layouts (id, course_id, name, holes)
select '00000000-0000-4000-8000-00000000c004', 'crs_plumb_creek_park', 'Alternate',
       jsonb_agg(jsonb_build_object('label', i::text, 'par', p, 'tee', null, 'basket', null) order by i)
from unnest(array[3,3,4,3,4,3,3,3,4]) with ordinality as t(p, i)
on conflict (id) do nothing;
