-- ДЕМО-ДАННЫЕ для проверки страниц. Запускать в SQL Editor.
-- Создаёт сезон, трассы, 6 этапов (3 завершены), 4 команды, 12 демо-пилотов и результаты.
-- Удалить всё демо: выполните блок "ОЧИСТКА" в конце файла.

do $$
declare
  s_id uuid;
  t_ids uuid[];
  team_ids uuid[];
  driver_ids uuid[] := '{}';
  ev_ids uuid[] := '{}';
  pts int[] := '{25,18,15,12,10,8,6,4,2,1}';
  names text[] := array['Viper','Nitro','Apex','Drift','Turbo','Blaze','Ghost','Rocket','Falcon','Storm','Shadow','Bullet'];
  countries text[] := array['RU','DE','IT','GB','FR','ES','UA','KZ','PL','US','BR','JP'];
  lic license_class[] := array['platinum','gold','gold','silver','silver','silver','bronze','bronze','bronze','bronze','silver','gold']::license_class[];
  uid uuid;
  i int; e int; pos int;
  order_ids uuid[];
  base_lap int;
begin
  insert into seasons (name, is_active, starts_on, ends_on)
    values ('Сезон 1 · 2026/27', true, '2026-11-01', '2027-03-01') returning id into s_id;

  with ins as (
    insert into tracks (name, country, length_km) values
      ('Спа-Франкоршам', 'BE', 7.004), ('Монца', 'IT', 5.793), ('Нюрбургринг', 'DE', 5.148),
      ('Сильверстоун', 'GB', 5.891), ('Сузука', 'JP', 5.807), ('Барселона', 'ES', 4.657)
    returning id
  ) select array_agg(id) into t_ids from ins;

  with ins as (
    insert into teams (name, short_name, car_brand, color_primary, color_secondary) values
      ('Scuderia Rossa', 'SCR', 'Ferrari 296 GT3', '#e10600', '#ffd700'),
      ('Manthey Black', 'MNT', 'Porsche 911 GT3 R', '#111111', '#e5e5e5'),
      ('Bavaria Motorsport', 'BAV', 'BMW M4 GT3', '#1c69d4', '#ffffff'),
      ('Green Hell Racing', 'GHR', 'Mercedes-AMG GT3', '#00a19c', '#c0c0c0')
    returning id
  ) select array_agg(id) into team_ids from ins;

  -- демо-пилоты (служебные пользователи auth, войти под ними нельзя)
  for i in 1..12 loop
    uid := gen_random_uuid();
    insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
      values (uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
              'demo_' || i || '@demo.local', now(), jsonb_build_object('demo', true), now(), now());
    insert into profiles (id, roblox_id, username, display_name, role, license, race_number, country, team_id, safety_rating, rating)
      values (uid, 9000000000 + i, lower(names[i]) || '_demo', names[i], 'driver', lic[i],
              (i * 7) % 99 + 1, countries[i], team_ids[((i - 1) % 4) + 1],
              round((1.5 + random() * 3.4)::numeric, 2), 1300 + (13 - i) * 40 + (random() * 60)::int);
    driver_ids := driver_ids || uid;
  end loop;

  -- 6 этапов: 3 прошедших, 3 будущих
  for e in 1..6 loop
    insert into events (season_id, track_id, round, title, starts_at, format, max_entries, status)
      values (s_id, t_ids[e], e,
              (array['Гран-при Бельгии','Гран-при Италии','6 часов Нюрбургринга','Гран-при Британии','Гран-при Японии','Гран-при Испании'])[e],
              now() + ((e - 4) * interval '7 days') + interval '2 hours',
              'Практика 20'' / Квалификация 15'' / Гонка 60''', 24,
              case when e <= 3 then 'finished' else 'scheduled' end)
      returning id into uid;
    ev_ids := ev_ids || uid;
  end loop;

  -- записи и результаты прошедших этапов
  for e in 1..3 loop
    select array_agg(id order by random() * 6 + (array_position(driver_ids, id))) into order_ids
      from unnest(driver_ids) id;
    base_lap := 125000 + e * 3000;
    for pos in 1..12 loop
      insert into event_entries (event_id, profile_id) values (ev_ids[e], order_ids[pos]);
      insert into results (event_id, profile_id, team_id, grid_position, quali_time_ms, finish_position, status,
                           total_time_ms, best_lap_ms, laps, incidents, points)
      select ev_ids[e], order_ids[pos], p.team_id,
             ((pos + (random() * 4)::int - 2 + 12) % 12) + 1,
             base_lap + (random() * 1500)::int,
             case when pos <= 11 then pos end,
             case when pos <= 11 then 'finished' else 'dnf' end,
             case when pos <= 11 then 28 * base_lap + pos * 2400 + (random() * 2000)::int end,
             base_lap + 300 + (random() * 1800)::int,
             case when pos <= 11 then 28 else 17 end,
             (random() * 4)::int,
             coalesce(pts[pos], 0)
      from profiles p where p.id = order_ids[pos];
    end loop;
  end loop;

  -- записи на ближайший этап
  for i in 1..7 loop
    insert into event_entries (event_id, profile_id) values (ev_ids[4], driver_ids[i]);
  end loop;

  insert into penalties (event_id, profile_id, kind, value, reason)
    values (ev_ids[2], driver_ids[5], 'time', 5, 'Контакт в первом повороте, разворот соперника');
end $$;

-- ===== ОЧИСТКА демо-данных =====
-- delete from auth.users where email like 'demo_%@demo.local';
-- delete from seasons where name = 'Сезон 1 · 2026/27';
-- delete from tracks where name in ('Спа-Франкоршам','Монца','Нюрбургринг','Сильверстоун','Сузука','Барселона');
-- delete from teams where short_name in ('SCR','MNT','BAV','GHR');
