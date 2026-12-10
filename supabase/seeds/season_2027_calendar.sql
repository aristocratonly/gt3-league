-- Календарь сезона 2027: 12 этапов по выходным, с 9 января по 28 марта.
-- Спринты по субботам в 18:00 МСК, гонки на выносливость по воскресеньям в 17:00 МСК.
-- Вместо двенадцати отдельных постов в Discord уходит один общий анонс календаря.
-- Повторный запуск ничего не дублирует: уже существующие этапы пропускаются.

alter table public.events disable trigger events_discord;

with s as (select id from public.seasons where name = '2027'),
cal(round, slug, title, starts_at, race_type, duration_min, format) as (values
  ( 1, 'monza',          'Гран-при Монцы',                  timestamptz '2027-01-09 18:00 Europe/Moscow', 'sprint',     45,  'Практика 20 мин · Квалификация 15 мин · Гонка 45 мин'),
  ( 2, 'silverstone',    'Гран-при Сильверстоуна',          timestamptz '2027-01-16 18:00 Europe/Moscow', 'sprint',     45,  'Практика 20 мин · Квалификация 15 мин · Гонка 45 мин'),
  ( 3, 'daytona-road',   'Дейтона: гонка на выносливость',  timestamptz '2027-01-24 17:00 Europe/Moscow', 'endurance', 120, 'Практика 30 мин · Квалификация 15 мин · Гонка 2 часа'),
  ( 4, 'mount-panorama', 'Гран-при Батерста',               timestamptz '2027-01-30 18:00 Europe/Moscow', 'sprint',     45,  'Практика 20 мин · Квалификация 15 мин · Гонка 45 мин'),
  ( 5, 'fuji',           'Гран-при Фудзи',                  timestamptz '2027-02-06 18:00 Europe/Moscow', 'sprint',     45,  'Практика 20 мин · Квалификация 15 мин · Гонка 45 мин'),
  ( 6, 'hockenheim',     'Гран-при Хоккенхайма',            timestamptz '2027-02-13 18:00 Europe/Moscow', 'sprint',     45,  'Практика 20 мин · Квалификация 15 мин · Гонка 45 мин'),
  ( 7, 'zandvoort',      'Гран-при Зандворта',              timestamptz '2027-02-20 18:00 Europe/Moscow', 'sprint',     45,  'Практика 20 мин · Квалификация 15 мин · Гонка 45 мин'),
  ( 8, 'spa',            'Спа: гонка на выносливость',      timestamptz '2027-02-28 17:00 Europe/Moscow', 'endurance', 150, 'Практика 30 мин · Квалификация 15 мин · Гонка 2,5 часа'),
  ( 9, 'watkins-glen',   'Гран-при Уоткинс-Глена',          timestamptz '2027-03-06 18:00 Europe/Moscow', 'sprint',     45,  'Практика 20 мин · Квалификация 15 мин · Гонка 45 мин'),
  (10, 'interlagos',     'Гран-при Интерлагоса',            timestamptz '2027-03-13 18:00 Europe/Moscow', 'sprint',     45,  'Практика 20 мин · Квалификация 15 мин · Гонка 45 мин'),
  (11, 'paul-ricard',    'Гран-при Поль-Рикара',            timestamptz '2027-03-20 18:00 Europe/Moscow', 'sprint',     45,  'Практика 20 мин · Квалификация 15 мин · Гонка 45 мин'),
  (12, 'le-mans',        'Ле-Ман: финал сезона',            timestamptz '2027-03-28 17:00 Europe/Moscow', 'endurance', 180, 'Практика 30 мин · Квалификация 15 мин · Гонка 3 часа')
)
insert into public.events (season_id, track_id, round, title, starts_at, race_type, duration_min, format, max_entries,
                           crew_min, crew_max, min_drive_pct, status)
select s.id, t.id, c.round, c.title, c.starts_at, c.race_type, c.duration_min, c.format, 30, 2, 3, 25, 'scheduled'
  from cal c cross join s join public.tracks t on t.slug = c.slug
on conflict (season_id, round) do nothing;

alter table public.events enable trigger events_discord;

update public.seasons set starts_on = '2027-01-09', ends_on = '2027-03-28' where name = '2027';

-- один анонс календаря в Discord
select public.discord_post('calendar', jsonb_build_object(
  'title', 'Календарь сезона 2027',
  'description', 'Двенадцать этапов, каждые выходные с января по конец марта. Сезон открывает Монца, '
    || 'в середине его ждут Дейтона и Спа, а решится всё в Ле-Мане.' || E'\n\n'
    || (select string_agg('R' || e.round || ' · ' || e.title || ' · ' || public.ts(e.starts_at, 'f')
                          || case when e.race_type = 'endurance' then ' · выносливость' else '' end, E'\n' order by e.round)
          from public.events e join public.seasons s on s.id = e.season_id where s.name = '2027')
    || E'\n\nСпринты проходят по субботам в 18:00 по Москве, гонки на выносливость по воскресеньям в 17:00.',
  'link', '/calendar/', 'color', '#dc2626', 'banner', 'calendar'));
