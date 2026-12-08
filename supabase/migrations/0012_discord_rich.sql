-- ЭТАП 12: подробные карточки в Discord — баннеры, аватары, поля с деталями.
-- Запускать после 0011. Баннеры лежат на сайте: /discord/*.png

-- ============================================================
-- 1. Общая отправка карточки
-- ============================================================
create or replace function public.discord_banner(name text)
returns text language sql stable as $$ select public.site_url('/discord/' || name || '.png') $$;

create or replace function public.discord_field(name text, value text, inline boolean default true)
returns jsonb language sql immutable as $$
  select case when coalesce(trim(value), '') = '' then null
    else jsonb_build_object('name', left(name, 250), 'value', left(value, 1000), 'inline', inline) end
$$;

-- e: title, description, link (путь на сайте), color (#hex), banner (имя файла), image (полный URL), thumb, author, author_icon, fields (jsonb[])
create or replace function public.discord_post(k text, e jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare u text; fields jsonb;
begin
  select url into u from public.discord_webhooks where kind = k and enabled and coalesce(url, '') <> '';
  if u is null then return; end if;
  select coalesce(jsonb_agg(f), '[]'::jsonb) into fields
    from jsonb_array_elements(coalesce(e -> 'fields', '[]'::jsonb)) f where f <> 'null'::jsonb;
  perform net.http_post(
    url := u,
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object(
      'username', 'IMF GT3',
      'embeds', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'title', left(e ->> 'title', 250),
        'description', left(e ->> 'description', 3900),
        'url', case when e ? 'link' then public.site_url(e ->> 'link') end,
        'color', public.hex_color(coalesce(e ->> 'color', '#dc2626')),
        'author', case when e ? 'author' then jsonb_strip_nulls(jsonb_build_object('name', left(e ->> 'author', 250), 'icon_url', e ->> 'author_icon')) end,
        'thumbnail', case when coalesce(e ->> 'thumb', '') <> '' then jsonb_build_object('url', e ->> 'thumb') end,
        'image', case when coalesce(e ->> 'image', '') <> '' then jsonb_build_object('url', e ->> 'image')
                      when e ? 'banner' then jsonb_build_object('url', public.discord_banner(e ->> 'banner')) end,
        'fields', case when jsonb_array_length(fields) > 0 then fields end,
        'footer', jsonb_build_object('text', 'IMF GT3 · International Motorsport Federation', 'icon_url', public.discord_banner('icon')),
        'timestamp', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      )))
    )
  );
exception when others then
  raise warning 'Discord (%): %', k, sqlerrm;
end $$;
revoke execute on function public.discord_post(text, jsonb) from public, anon, authenticated;

-- старый вызов тоже рисует подробную карточку
create or replace function public.discord_send(k text, title text, descr text default null, link text default null,
                                               color text default '#dc2626', fields jsonb default '[]'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.discord_post(k, jsonb_build_object('title', title, 'description', descr, 'link', link, 'color', color, 'fields', fields));
end $$;

create or replace function public.ts(t timestamptz, style text default 'F')
returns text language sql immutable as $$ select '<t:' || extract(epoch from t)::bigint || ':' || style || '>' $$;

create or replace function public.flag_emoji(cc text)
returns text language sql immutable as $$
  select case when cc ~ '^[A-Za-z]{2}$'
    then chr(127397 + ascii(upper(substr(cc, 1, 1)))) || chr(127397 + ascii(upper(substr(cc, 2, 1)))) else '' end
$$;

create or replace function public.fmt_lap(ms bigint)
returns text language sql immutable as $$
  select case when ms is null then null else
    (ms / 60000)::text || ':' || lpad(((ms % 60000) / 1000)::text, 2, '0') || '.' || lpad((ms % 1000)::text, 3, '0') end
$$;

create or replace function public.fmt_eur(n numeric)
returns text language sql immutable as $$ select replace(to_char(n, 'FM999G999G990'), ',', ' ') || ' €' $$;

-- ============================================================
-- 2. Тест
-- ============================================================
create or replace function public.discord_test(k text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  if not exists (select 1 from public.discord_webhooks where kind = k and coalesce(url, '') <> '') then
    raise exception 'Для этого канала не указана ссылка вебхука';
  end if;
  perform public.discord_post(k, jsonb_build_object(
    'title', '✅ Канал подключён', 'description', 'Сайт IMF GT3 будет публиковать сюда события лиги.',
    'link', '/', 'color', '#22c55e', 'banner', 'test',
    'fields', jsonb_build_array(
      public.discord_field('Канал', case k when 'news' then 'Объявления' when 'calendar' then 'Календарь' when 'results' then 'Результаты'
                                     when 'stewards' then 'Решения стюардов' else 'Трансферы' end),
      public.discord_field('Сайт', public.site_url('/')))));
end $$;

-- ============================================================
-- 3. Новости и итоги этапа
-- ============================================================
create or replace function public.discord_news() returns trigger
language plpgsql security definer set search_path = public as $$
declare e public.events; trk public.tracks; f jsonb := '[]'::jsonb; r record; i int := 0; winner_avatar text; fl record; n int; author text;
begin
  select null::text as who, null::bigint as best_lap_ms into fl;
  if new.kind = 'recap' and new.event_id is not null then
    select * into e from public.events where id = new.event_id;
    select * into trk from public.tracks where id = e.track_id;
    if e.race_type = 'sprint' then
      for r in
        select coalesce(p.display_name, p.username) as who, p.avatar_url, p.race_number, t.name as team, res.points, res.total_time_ms, res.laps
          from public.results res join public.profiles p on p.id = res.profile_id left join public.teams t on t.id = res.team_id
         where res.event_id = e.id and res.status = 'finished' and res.finish_position between 1 and 3 order by res.finish_position
      loop
        i := i + 1;
        if i = 1 then winner_avatar := r.avatar_url; end if;
        f := f || jsonb_build_array(public.discord_field(
          case i when 1 then '🥇 Победа' when 2 then '🥈 2 место' else '🥉 3 место' end,
          '**' || r.who || '**' || coalesce(' #' || r.race_number, '') || E'\n' || coalesce(r.team, 'Без команды') || E'\n' || r.points::int || ' очк.'));
      end loop;
      select coalesce(p.display_name, p.username) as who, res.best_lap_ms into fl
        from public.results res join public.profiles p on p.id = res.profile_id
       where res.event_id = e.id and res.best_lap_ms is not null order by res.best_lap_ms limit 1;
      select count(*) into n from public.results where event_id = e.id and status <> 'dns';
    else
      for r in
        select c.name as who, c.car_number as race_number, t.name as team, cr.points
          from public.crew_results cr join public.crews c on c.id = cr.crew_id left join public.teams t on t.id = cr.team_id
         where cr.event_id = e.id and cr.status = 'finished' and cr.finish_position between 1 and 3 order by cr.finish_position
      loop
        i := i + 1;
        f := f || jsonb_build_array(public.discord_field(
          case i when 1 then '🥇 Победа' when 2 then '🥈 2 место' else '🥉 3 место' end,
          '**' || r.who || '**' || coalesce(' #' || r.race_number, '') || E'\n' || coalesce(r.team, '') || E'\n' || r.points::int || ' очк.'));
      end loop;
      select count(*) into n from public.crew_results where event_id = e.id and status <> 'dns';
    end if;
    f := f || jsonb_build_array(
      public.discord_field('⏱ Лучший круг', case when fl.who is not null then fl.who || ' — `' || public.fmt_lap(fl.best_lap_ms) || '`' end),
      public.discord_field('🏁 Трасса', public.flag_emoji(trk.country) || ' ' || coalesce(trk.name, '—')),
      public.discord_field('🚗 На старте', n::text || case when e.race_type = 'sprint' then ' пилотов' else ' экипажей' end));
    perform public.discord_post('results', jsonb_build_object(
      'title', '🏁 Итоги R' || e.round || ': ' || e.title,
      'description', case when e.race_type = 'endurance' then 'Гонка на выносливость' else 'Спринт' end || ' · ' || public.ts(e.starts_at, 'D'),
      'link', '/events/view/?id=' || e.id, 'color', '#eab308', 'banner', 'results', 'thumb', winner_avatar, 'fields', f));
  else
    select coalesce(display_name, username) into author from public.profiles where id = new.author_id;
    perform public.discord_post('news', jsonb_build_object(
      'title', '📰 ' || new.title,
      'description', left(new.body, 1800) || case when length(new.body) > 1800 then '…' else '' end || E'\n\n**[Читать на сайте →](' || public.site_url('/news/view/?id=' || new.id) || ')**',
      'link', '/news/view/?id=' || new.id, 'color', '#dc2626',
      'image', case when new.cover_url ~ '^https?://' then new.cover_url when coalesce(new.cover_url, '') <> '' then public.site_url('/' || ltrim(new.cover_url, '/')) end,
      'banner', 'news',
      'author', coalesce(author, 'Администрация лиги')));
  end if;
  return null;
end $$;

-- ============================================================
-- 4. Регламент
-- ============================================================
create or replace function public.discord_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  select count(*) into n from public.rule_sections;
  perform public.discord_post('news', jsonb_build_object(
    'title', '📘 Регламент обновлён — редакция ' || new.version,
    'description', '**Что изменилось:**' || E'\n' || new.summary || E'\n\nИзменения действуют со следующего этапа.',
    'link', '/rules/#changes', 'color', '#3b82f6', 'banner', 'rules',
    'fields', jsonb_build_array(public.discord_field('Редакция', new.version), public.discord_field('Разделов', n::text),
                                public.discord_field('Читать', '[Регламент на сайте](' || public.site_url('/rules/') || ')'))));
  return null;
end $$;

-- ============================================================
-- 5. Стюарды
-- ============================================================
create or replace function public.discord_penalty() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.profiles; ev public.events; tn text; lbl text;
begin
  select * into p from public.profiles where id = new.profile_id;
  select * into ev from public.events where id = new.event_id;
  select name into tn from public.teams where id = coalesce((select team_id from public.results where event_id = new.event_id and profile_id = new.profile_id), p.team_id);
  lbl := case new.kind when 'warning' then 'Предупреждение' when 'time' then '+' || coalesce(new.value,0) || ' с к времени гонки'
    when 'points' then '−' || coalesce(new.value,0) || ' очков' when 'sr' then '−' || coalesce(new.value,0) || ' Safety Rating'
    when 'dsq' then 'Дисквалификация на этапе' when 'ban' then 'Бан в лиге' when 'fine' then 'Штраф ' || public.fmt_eur(coalesce(new.value,0)) || ' команде' else new.kind end;
  perform public.discord_post('stewards', jsonb_build_object(
    'title', '⚠️ ' || lbl,
    'description', '**Причина:** ' || new.reason,
    'link', '/events/view/?id=' || new.event_id, 'color', '#f59e0b', 'banner', 'stewards',
    'author', coalesce(p.display_name, p.username) || coalesce(' #' || p.race_number, ''), 'author_icon', p.avatar_url, 'thumb', p.avatar_url,
    'fields', jsonb_build_array(
      public.discord_field('Пилот', coalesce(p.display_name, p.username)),
      public.discord_field('Команда', coalesce(tn, 'Без команды')),
      public.discord_field('Этап', 'R' || ev.round || ' · ' || ev.title),
      public.discord_field('Решение', case when new.protest_id is not null then 'По протесту №' || new.protest_id else 'По инициативе стюардов' end))));
  return null;
end $$;

create or replace function public.discord_protest() returns trigger
language plpgsql security definer set search_path = public as $$
declare a public.profiles; b public.profiles; ev public.events; acc boolean;
begin
  if new.status is not distinct from old.status or new.status not in ('accepted','rejected') then return null; end if;
  acc := new.status = 'accepted';
  select * into a from public.profiles where id = new.author_id;
  select * into b from public.profiles where id = new.accused_id;
  select * into ev from public.events where id = new.event_id;
  perform public.discord_post('stewards', jsonb_build_object(
    'title', case when acc then '⚖️ Протест №' || new.id || ' принят' else '⚖️ Протест №' || new.id || ' отклонён' end,
    'description', coalesce('**Решение:** ' || new.decision, ''),
    'link', '/events/view/?id=' || new.event_id, 'color', case when acc then '#ef4444' else '#71717a' end, 'banner', 'protest',
    'thumb', b.avatar_url,
    'fields', jsonb_build_array(
      public.discord_field('Подал', coalesce(a.display_name, a.username)),
      public.discord_field('Против', coalesce(b.display_name, b.username, '—')),
      public.discord_field('Этап', 'R' || ev.round || ' · ' || ev.title),
      public.discord_field('Круг', new.lap::text),
      public.discord_field('Время гонки', new.race_time),
      public.discord_field('Видео', case when new.video_url ~ '^https?://' then '[Смотреть](' || new.video_url || ')' end))));
  return null;
end $$;

-- ============================================================
-- 6. Трансферы
-- ============================================================
create or replace function public.discord_contract() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.profiles; tm public.teams; n int;
begin
  if new.status <> 'active' then return null; end if;
  select * into p from public.profiles where id = new.profile_id;
  select * into tm from public.teams where id = new.team_id;
  select count(*) into n from public.contracts where team_id = new.team_id and status = 'active';
  perform public.discord_post('transfers', jsonb_build_object(
    'title', '🤝 ' || coalesce(p.display_name, p.username) || ' подписывает контракт с ' || tm.name,
    'description', public.flag_emoji(p.country) || ' **' || coalesce(p.display_name, p.username) || '**' || coalesce(' · #' || p.race_number, '')
      || ' · лицензия ' || initcap(p.license::text),
    'link', '/drivers/view/?id=' || new.profile_id, 'color', tm.color_primary, 'banner', 'transfers',
    'author', tm.name, 'thumb', p.avatar_url,
    'fields', jsonb_build_array(
      public.discord_field('Команда', tm.name || coalesce(E'\n' || tm.car_brand, '')),
      public.discord_field('Роль', case when new.role = 'reserve' then 'Резервный пилот' else 'Основной пилот' end),
      public.discord_field('Срок', case when new.ends_at is not null then 'до ' || to_char(new.ends_at, 'DD.MM.YYYY') else 'Бессрочно' end),
      public.discord_field('Safety Rating', to_char(p.safety_rating, 'FM0.00')),
      public.discord_field('Рейтинг', p.rating::text),
      public.discord_field('Состав команды', n || ' / ' || coalesce(tm.max_drivers, 4)))));
  return null;
end $$;

create or replace function public.discord_contract_end() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.profiles; tm public.teams;
begin
  if not (old.status = 'active' and new.status = 'ended' and new.ended_reason in ('driver_left','released')) then return null; end if;
  select * into p from public.profiles where id = new.profile_id;
  select * into tm from public.teams where id = new.team_id;
  perform public.discord_post('transfers', jsonb_build_object(
    'title', '👋 ' || coalesce(p.display_name, p.username) || ' покидает ' || tm.name,
    'description', case new.ended_reason when 'driver_left' then 'Пилот ушёл из команды и стал свободным агентом.' else 'Команда расторгла контракт — пилот стал свободным агентом.' end,
    'link', '/drivers/view/?id=' || new.profile_id, 'color', '#71717a', 'banner', 'leave', 'thumb', p.avatar_url,
    'fields', jsonb_build_array(
      public.discord_field('Был в команде', to_char(new.starts_at, 'DD.MM.YYYY') || ' — ' || to_char(coalesce(new.ended_at, now()), 'DD.MM.YYYY')),
      public.discord_field('Роль', case when new.role = 'reserve' then 'Резервный' else 'Основной' end))));
  return null;
end $$;

-- ============================================================
-- 7. Календарь
-- ============================================================
create or replace function public.discord_event_new() returns trigger
language plpgsql security definer set search_path = public as $$
declare trk public.tracks; endu boolean := new.race_type = 'endurance';
begin
  select * into trk from public.tracks where id = new.track_id;
  perform public.discord_post('calendar', jsonb_build_object(
    'title', '📅 R' || new.round || ' · ' || new.title,
    'description', public.flag_emoji(trk.country) || ' **' || coalesce(trk.name, 'Трасса уточняется') || '**'
      || E'\n' || public.ts(new.starts_at, 'F') || ' (' || public.ts(new.starts_at, 'R') || ')'
      || E'\n\n' || case when endu then 'Экипаж заявляет владелец команды в кабинете команды.' else '**[Записаться на сайте →](' || public.site_url('/events/view/?id=' || new.id) || ')**' end,
    'link', '/events/view/?id=' || new.id, 'color', case when endu then '#0ea5e9' else '#dc2626' end, 'banner', 'calendar',
    'image', case when trk.image_url ~ '^https?://' then trk.image_url end,
    'fields', jsonb_build_array(
      public.discord_field('Тип', case when endu then '🔵 Выносливость' else '🔴 Спринт' end),
      public.discord_field('Конфигурация', case when trk.kind = 'oval' then 'Овал' else 'Дорожная' end || coalesce(' · ' || trk.length_km || ' км', '')),
      public.discord_field('Длительность', case when new.duration_min is not null then new.duration_min || ' мин' end),
      public.discord_field('Мест', case when new.max_entries is not null then new.max_entries::text else 'Без ограничений' end),
      public.discord_field('Экипаж', case when endu then new.crew_min || '–' || new.crew_max || ' пилота, норма ' || new.min_drive_pct || '%' end),
      public.discord_field('Формат', new.format, false))));
  return null;
end $$;

create or replace function public.send_race_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare e record; n int := 0; cnt int; names text;
begin
  for e in
    select ev.*, t.name as track, t.country from public.events ev left join public.tracks t on t.id = ev.track_id
     where ev.status = 'scheduled' and ev.reminded_at is null
       and ev.starts_at between now() and now() + interval '65 minutes'
  loop
    perform public.notify(x.pid, 'entry', 'Старт через час: ' || e.title,
      'Заходите на сервер заранее. Ссылка — на странице этапа.', '/events/view/?id=' || e.id)
      from (select profile_id as pid from public.event_entries where event_id = e.id and status = 'confirmed'
            union select profile_id from public.crew_entry_drivers where event_id = e.id) x;
    select count(*), string_agg(coalesce(p.display_name, p.username) || coalesce(' #' || p.race_number, ''), ', ' order by p.race_number)
      into cnt, names
      from (select profile_id from public.event_entries where event_id = e.id and status = 'confirmed'
            union select profile_id from public.crew_entry_drivers where event_id = e.id) y join public.profiles p on p.id = y.profile_id;
    perform public.discord_post('calendar', jsonb_build_object(
      'title', '⏰ Старт через час: R' || e.round || ' · ' || e.title,
      'description', public.flag_emoji(e.country) || ' **' || coalesce(e.track, '') || '**' || E'\nСтарт ' || public.ts(e.starts_at, 'R') || ' — ' || public.ts(e.starts_at, 't')
        || E'\n\nДопущенные пилоты: заходите на сервер заранее, ссылка на странице этапа.',
      'link', '/events/view/?id=' || e.id, 'color', '#22c55e', 'banner', 'reminder',
      'fields', jsonb_build_array(
        public.discord_field('Допущено', cnt || coalesce(' / ' || e.max_entries, '')),
        public.discord_field('Тип', case when e.race_type = 'endurance' then 'Выносливость' else 'Спринт' end),
        public.discord_field('Пилоты', left(names, 1000), false))));
    update public.events set reminded_at = now() where id = e.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.send_race_reminders() from public, anon, authenticated;
