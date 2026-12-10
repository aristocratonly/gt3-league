-- 0043: информационные партнёры лиги. Первый партнёр — Minidream Broadcasts.
-- Что делает миграция:
--   1. список партнёров, который сайт показывает внизу каждой страницы;
--   2. передачу партнёру всего, что лига публикует (итоги этапов, календарь, новости, трансферы),
--      в Telegram сразу в момент публикации. Бот и чат вписываются в админке, вкладка «Партнёры»;
--   3. отдельное сообщение партнёру об изменении расписания и напоминание за 48 часов до этапа;
--   4. предупреждение администраторам, если результаты этапа не опубликованы через 10 часов после старта
--      (по договору лига передаёт их не позднее 12 часов);
--   5. подпись «по материалам информационного партнёра» в новостях, сделанных по их публикациям;
--   6. объявление о начале сотрудничества.

-- ============================================================
-- 1. Партнёры
-- ============================================================
create table if not exists public.partners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'media' check (kind in ('media','sponsor','league')),
  url text,
  handle text,
  description text,
  logo_url text,
  sort int not null default 100,
  active boolean not null default true,
  since date default current_date,
  created_at timestamptz not null default now()
);
alter table public.partners enable row level security;
drop policy if exists "partners read" on public.partners;
drop policy if exists "partners admin" on public.partners;
create policy "partners read" on public.partners for select using (true);
create policy "partners admin" on public.partners for all using (public.is_admin()) with check (public.is_admin());

-- Куда передавать материалы партнёру. Токен бота видят только администраторы.
create table if not exists public.partner_feeds (
  partner_id uuid primary key references public.partners(id) on delete cascade,
  tg_bot_token text,
  tg_chat_id text,
  kinds text[] not null default '{results,calendar,news,transfers}',
  enabled boolean not null default true,
  last_sent_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);
alter table public.partner_feeds enable row level security;
drop policy if exists "partner feeds admin" on public.partner_feeds;
create policy "partner feeds admin" on public.partner_feeds for all using (public.is_admin()) with check (public.is_admin());

insert into public.partners (name, kind, url, handle, description, sort, since)
select 'Minidream Broadcasts', 'media', 'https://t.me/MinidreamBroadcasts', '@MinidreamBroadcasts',
       'Информационный партнёр лиги: результаты гонок, анонсы этапов и новости чемпионата.', 10, current_date
 where not exists (select 1 from public.partners where name = 'Minidream Broadcasts');
insert into public.partner_feeds (partner_id) select id from public.partners where name = 'Minidream Broadcasts'
on conflict do nothing;

-- ============================================================
-- 2. Передача материалов партнёрам в Telegram
-- ============================================================
-- Карточку Discord превращаем в обычный текст Telegram: время по Москве, ссылки, без разметки Discord.
create or replace function public.partner_text(e jsonb) returns text
language plpgsql stable security definer set search_path = public as $$
declare s text; m text[]; f jsonb; esc text;
begin
  s := coalesce(e ->> 'description', '');
  for f in select x from jsonb_array_elements(coalesce(e -> 'fields', '[]'::jsonb)) x where x <> 'null'::jsonb loop
    s := s || E'\n\n' || coalesce(f ->> 'name', '') || E'\n' || coalesce(f ->> 'value', '');
  end loop;
  -- метки времени Discord <t:1700000000:F> → «09.01.2027 18:00 МСК»
  for m in select regexp_matches(s, '<t:(\d+)(:[a-zA-Z])?>', 'g') loop
    s := replace(s, '<t:' || m[1] || coalesce(m[2], '') || '>',
                 to_char(to_timestamp(m[1]::bigint) at time zone 'Europe/Moscow', 'DD.MM.YYYY HH24:MI') || ' МСК');
  end loop;
  esc := replace(replace(replace(s, '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
  esc := regexp_replace(esc, '\[([^\]]+)\]\((https?://[^)\s]+)\)', '<a href="\2">\1</a>', 'g');
  esc := regexp_replace(esc, '\*\*([^*]+)\*\*', '<b>\1</b>', 'g');
  return '<b>' || replace(replace(replace(coalesce(e ->> 'title', ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</b>'
      || case when esc <> '' then E'\n\n' || esc else '' end
      || case when e ? 'link' then E'\n\n' || public.site_url(e ->> 'link') else '' end
      || E'\n\nIMF GT3 · International Motorsport Federation';
end $$;

create or replace function public.partner_relay(k text, e jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare f record; txt text;
begin
  for f in select pf.* from public.partner_feeds pf join public.partners p on p.id = pf.partner_id
            where pf.enabled and p.active and k = any(pf.kinds)
              and coalesce(pf.tg_bot_token, '') <> '' and coalesce(pf.tg_chat_id, '') <> '' loop
    begin
      txt := left(public.partner_text(e), 4000);
      perform net.http_post(
        url := 'https://api.telegram.org/bot' || f.tg_bot_token || '/sendMessage',
        headers := jsonb_build_object('Content-Type', 'application/json'),
        body := jsonb_build_object('chat_id', f.tg_chat_id, 'text', txt, 'parse_mode', 'HTML',
                                   'disable_web_page_preview', true));
      update public.partner_feeds set last_sent_at = now(), last_error = null where partner_id = f.partner_id;
    exception when others then
      update public.partner_feeds set last_error = left(sqlerrm, 300) where partner_id = f.partner_id;
    end;
  end loop;
exception when others then
  raise warning 'partner relay (%): %', k, sqlerrm;   -- передача партнёру никогда не ломает публикацию
end $$;
revoke execute on function public.partner_relay(text, jsonb) from public, anon, authenticated;
revoke execute on function public.partner_text(jsonb) from public, anon, authenticated;

-- Всё, что уходит в Discord, уходит и партнёрам (даже если канал Discord не настроен)
create or replace function public.discord_post(k text, e jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare u text; fields jsonb;
begin
  perform public.partner_relay(k, e);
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

-- Проверка из админки: тестовое сообщение партнёру
create or replace function public.partner_test(p uuid) returns void
language plpgsql security definer set search_path = public as $$
declare f public.partner_feeds; nm text;
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  select * into f from public.partner_feeds where partner_id = p;
  select name into nm from public.partners where id = p;
  if f is null or coalesce(f.tg_bot_token, '') = '' or coalesce(f.tg_chat_id, '') = '' then
    raise exception 'Сначала укажите бота и чат Telegram';
  end if;
  perform net.http_post(
    url := 'https://api.telegram.org/bot' || f.tg_bot_token || '/sendMessage',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('chat_id', f.tg_chat_id, 'parse_mode', 'HTML', 'disable_web_page_preview', true,
      'text', '<b>Проверка связи</b>' || E'\n\n' || 'Сюда лига IMF будет присылать итоги этапов, календарь, новости и трансферы для ' || nm || '.'));
  update public.partner_feeds set last_sent_at = now(), last_error = null where partner_id = p;
end $$;

-- ============================================================
-- 3. Изменения расписания и напоминание за 48 часов
-- ============================================================
alter table public.events add column if not exists partner_announced_at timestamptz;
alter table public.events add column if not exists results_reminded_at timestamptz;

create or replace function public.events_schedule_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare trk public.tracks; what text;
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    what := 'Этап отменён.';
  elsif new.starts_at is distinct from old.starts_at or new.track_id is distinct from old.track_id then
    select * into trk from public.tracks where id = new.track_id;
    what := case when new.starts_at is distinct from old.starts_at
                 then 'Старт перенесён с ' || public.ts(old.starts_at, 'f') || ' на ' || public.ts(new.starts_at, 'f') || '.' else '' end
         || case when new.track_id is distinct from old.track_id
                 then ' Новая трасса: ' || coalesce(trk.name, 'уточняется') || '.' else '' end;
    -- при переносе снова напомним партнёру за двое суток
    if new.starts_at is distinct from old.starts_at then new.partner_announced_at := null; end if;
  else
    return new;
  end if;
  perform public.discord_post('calendar', jsonb_build_object(
    'title', 'Изменение расписания: этап ' || new.round || ', ' || new.title,
    'description', trim(what),
    'link', '/events/view/?id=' || new.id, 'color', '#f59e0b'));
  return new;
end $$;
drop trigger if exists events_schedule_change on public.events;
create trigger events_schedule_change before update of starts_at, track_id, status on public.events
  for each row execute function public.events_schedule_change();

create or replace function public.partner_tick()
returns void language plpgsql security definer set search_path = public as $$
declare e record; a record;
begin
  -- анонс этапа партнёрам за двое суток (только им, в Discord лиги своих напоминаний хватает)
  for e in select ev.*, t.name as track from public.events ev left join public.tracks t on t.id = ev.track_id
            where ev.status = 'scheduled' and ev.partner_announced_at is null
              and ev.starts_at > now() and ev.starts_at <= now() + interval '48 hours' loop
    perform public.partner_relay('calendar', jsonb_build_object(
      'title', 'Через двое суток: этап ' || e.round || ', ' || e.title,
      'description', 'Старт ' || public.ts(e.starts_at, 'f') || ' на трассе ' || coalesce(e.track, 'уточняется') || '. '
        || case when e.race_type = 'endurance' then 'Гонка на выносливость' || coalesce(', ' || e.duration_min || ' минут', '') || '.'
                else 'Спринт' || coalesce(', гонка ' || e.duration_min || ' минут', '') || '.' end
        || coalesce(E'\n' || e.format, ''),
      'link', '/events/view/?id=' || e.id));
    update public.events set partner_announced_at = now() where id = e.id;
  end loop;

  -- результаты ещё не опубликованы через 10 часов после старта: напомнить администраторам и директорам гонки
  for e in select * from public.events
            where status in ('live','finished') and results_published_at is null and results_reminded_at is null
              and starts_at <= now() - interval '10 hours' loop
    for a in select id from public.profiles where roles::text[] && array['admin','race_director'] loop
      perform public.notify(a.id, 'system', 'Опубликуйте результаты этапа «' || e.title || '»',
        'По договору с информационным партнёром результаты передаются не позднее 12 часов после этапа. Осталось около двух часов.',
        '/steward/');
    end loop;
    update public.events set results_reminded_at = now() where id = e.id;
  end loop;
end $$;
revoke execute on function public.partner_tick() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('imf-partners') where exists (select 1 from cron.job where jobname = 'imf-partners');
  perform cron.schedule('imf-partners', '5 * * * *', 'select public.partner_tick()');
end $$;

-- ============================================================
-- 4. Новости по материалам партнёра
-- ============================================================
alter table public.news add column if not exists source_partner_id uuid references public.partners(id) on delete set null;

create or replace function public.news_partner_credit() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.partners; line text;
begin
  if new.source_partner_id is null then return new; end if;
  select * into p from public.partners where id = new.source_partner_id;
  if p is null then return new; end if;
  line := 'По материалам информационного партнёра ' || p.name || coalesce(': ' || p.url, '') || '.';
  if position(line in new.body) = 0 then new.body := rtrim(new.body) || E'\n\n' || line; end if;
  return new;
end $$;
drop trigger if exists news_partner_credit on public.news;
create trigger news_partner_credit before insert or update of body, source_partner_id on public.news
  for each row execute function public.news_partner_credit();

-- журнал знает партнёров
do $$
begin
  drop trigger if exists partners_audit on public.partners;
  create trigger partners_audit after insert or update or delete on public.partners for each row execute function public.audit_row();
end $$;

-- ============================================================
-- 5. Объявление о сотрудничестве
-- ============================================================
insert into public.news (title, body, kind)
select 'У лиги появился информационный партнёр',
       'IMF начинает сотрудничество с Minidream Broadcasts. Канал будет рассказывать о нашем чемпионате: '
    || 'публиковать результаты гонок, анонсы этапов и главные новости сезона.' || E'\n\n'
    || 'Со своей стороны лига будет вовремя передавать каналу всё нужное для публикаций: результаты в течение '
    || '12 часов после этапа, расписание и анонсы не позднее чем за двое суток до старта, а также сообщать '
    || 'об изменениях в расписании и регламенте.' || E'\n\n'
    || 'Подписывайтесь, чтобы следить за лигой и в Telegram: https://t.me/MinidreamBroadcasts',
       'post'
 where not exists (select 1 from public.news where title = 'У лиги появился информационный партнёр');
