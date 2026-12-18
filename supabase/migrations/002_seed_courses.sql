-- Knoxville-area courses. Course data supplied by DiscGolfAPI.
-- Source export generated 2026-12-13T19:18:20.594317Z; pars were not in the data, so they start empty.
insert into courses(id, name, locality, holes, pars, source, lat, lon) values
  ('crs_admiral_farragut_park', 'Admiral Farragut Park', 'Knoxville', 9, null, 'discgolfapi', 35.8529955, -84.0875416),
  ('crs_carson_newman_college_disc_golf_course', 'Carson-Newman College Disc Golf Course', 'Jefferson City', 18, null, 'discgolfapi', 36.122362, -83.490358),
  ('crs_central_united_methodist_church', 'Central United Methodist Church', 'Lenoir City', 9, null, 'discgolfapi', 35.8378818, -84.2922722),
  ('crs_inskip_pool_youth_disc_golf_course', 'Inskip Pool Youth Disc Golf Course', 'Knoxville', 9, null, 'discgolfapi', 36.0082155, -83.9527724),
  ('crs_johnson_university_disc_golf_course', 'Johnson University Disc Golf Course', 'Knoxville', 18, null, 'discgolfapi', 35.936694, -83.749959),
  ('crs_maryville_college_woods', 'Maryville College Woods', 'Maryville', 9, null, 'discgolfapi', 35.7514166, -83.9641634),
  ('crs_morningside_park', 'Morningside Park', 'Knoxville', 18, null, 'discgolfapi', 35.9688996, -83.9041104),
  ('crs_pellissippi_state_community_college', 'Pellissippi State Community College', 'Knoxville', 9, null, 'discgolfapi', 35.9476203, -84.1670989),
  ('crs_plumb_creek_park', 'Plumb Creek Park', 'Knoxville', 9, null, 'discgolfapi', 35.9421399, -84.127845),
  ('crs_powell_station_park', 'Powell Station Park', 'Powell', 9, null, 'discgolfapi', 36.0266969, -84.03303),
  ('crs_sarah_moore_greene_elementary_school', 'Sarah Moore Greene Elementary School', 'Knoxville', 9, null, 'discgolfapi', 35.9823862, -83.8745122),
  ('crs_secret_city_disc_golf_at_carl_yearwood_park', 'Secret City Disc Golf at Carl Yearwood Park', 'Oak Ridge', 9, null, 'discgolfapi', 36.020909, -84.2375243),
  ('crs_the_claytons_disc_golf_course', 'The Claytons Disc Golf Course', 'Alcoa', 18, null, 'discgolfapi', 35.8107891, -83.9499701),
  ('crs_the_mounds_at_groves_park', 'The Mounds at Groves Park', 'Oak Ridge', 27, null, 'discgolfapi', 35.993424, -84.275293),
  ('crs_tommy_schumpert_park', 'Tommy Schumpert Park', 'Knoxville', 18, null, 'discgolfapi', 36.0408725, -83.9574714),
  ('crs_two_rivers_church', 'Two Rivers Church', 'Lenoir City', 9, null, 'discgolfapi', 35.8615702, -84.2274743),
  ('crs_victor_ashe_park', 'Victor Ashe Park', 'Knoxville', 18, null, 'discgolfapi', 35.98307, -83.9926909),
  ('crs_walters_state_community_college', 'Walters State Community College', 'Sevierville', 9, null, 'discgolfapi', 35.8613712, -83.4994937)
on conflict (id) do nothing;
