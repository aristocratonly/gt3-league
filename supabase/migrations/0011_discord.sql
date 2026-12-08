-- ЭТАП 11: публикация событий лиги в Discord через вебхуки.
-- Перед запуском: Supabase → Database → Extensions → включить pg_net.
-- Ссылки вебхуков вставляются в админке сайта (вкладка «Discord»), в этом файле их нет.

create extension if not exists pg_net;

-- ============================================================
-- 1. Настройки
-- ============================================================
create table if not exists public.discord_webhooks (
  kind text primary key check (kind in ('news','calendar','results','stewards','transfers')),
  url text,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.discord_webhooks(kind) values ('news'),('calendar'),('results'),('stewards'),('transfers')
on conflict do nothing;

create table if not exists public.app_settings (
  key text primary key,
  value text not null
);
insert into public.app_settings(key, value) values ('site_url', 'https://aristocratonly.github.io/gt3-league')
on conflict do nothing;

-- Ссылки вебхуков — секрет: видят и меняют только админы
alter table public.discord_webhooks enable row level security;
drop policy if exists "dw admin" on public.discord_webhooks;
create policy "dw admin" on public.discord_webhooks for all using (public.is_admin()) with check (public.is_admin());

alter table public.app_settings enable row level security;
drop policy if exists "settings read" on public.app_settings;
create policy "settings read" on public.app_settings for select using (true);
drop policy if exists "settings admin" on public.app_settings;
create policy "settings admin" on public.app_settings for all using (public.is_admin()) with check (public.is_admin());

-- ============================================================
-- 2. Отправка
-- ============================================================
create or replace function public.site_url(path text default '')
returns text language sql stable security definer set search_path = public as $$
  select rtrim(coalesce((select value from public.app_settings where key = 'site_url'), ''), '/') || path;
$$;

create or replace function public.hex_color(h text)
returns int language sql immutable as $$
  select coalesce(('x' || lpad(ltrim(coalesce(h, ''), '#'), 8, '0'))::bit(32)::int, 14423100);
$$;

-- Отправить embed в канал данного типа. Ошибка Discord никогда не ломает действие на сайте.
create or replace function public.discord_send(k text, title text, descr text default null, link text default null,
                                               color text default '#dc2626', fields jsonb default '[]'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare u text;
begin
  select url into u from public.discord_webhooks where kind = k and enabled and coalesce(url, '') <> '';
  if u is null then return; end if;
  perform net.http_post(
    url := u,
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object(
      'username', 'IMF GT3',
      'embeds', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'title', left(title, 250),
        'description', left(descr, 3900),
        'url', case when link is not null then public.site_url(link) end,
        'color', public.hex_color(color),
        'fields', fields,
        'footer', jsonb_build_object('text', 'International Motorsport Federation'),
        'timestamp', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      )))
    )
  );
exception when others then
  raise warning 'Discord (%): %', k, sqlerrm;
end $$;
revoke execute on function public.discord_send(text, text, text, text, text, jsonb) from public, anon, authenticated;

-- Тест из админки
create or replace function public.discord_test(k text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  if not exists (select 1 from public.discord_webhooks where kind = k and coalesce(url, '') <> '') then
    raise exception 'Для этого канала не указана ссылка вебхука';
  end if;
  perform public.discord_send(k, '✅ Проверка связи', 'Сайт IMF GT3 подключён к этому каналу.', '/', '#22c55e');
end $$;

-- ============================================================
-- 3. События
-- ============================================================
-- Новости и итоги этапа
create or replace function public.discord_news() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'recap' then
    perform public.discord_send('results', '🏁 ' || new.title, new.body,
      case when new.event_id is not null then '/events/view/?id=' || new.event_id else '/news/view/?id=' || new.id end, '#eab308');
  else
    perform public.discord_send('news', '📰 ' || new.title, left(new.body, 1500), '/news/view/?id=' || new.id, '#dc2626');
  end if;
  return null;
end $$;
drop trigger if exists news_discord on public.news;
create trigger news_discord after insert on public.news for each row execute function public.discord_news();

-- Новая редакция регламента
create or replace function public.discord_rules() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.discord_send('news', '📘 Регламент: редакция ' || new.version, new.summary, '/rules/#changes', '#3b82f6');
  return null;
end $$;
drop trigger if exists rule_versions_discord on public.rule_versions;
create trigger rule_versions_discord after insert on public.rule_versions for each row execute function public.discord_rules();

-- Штраф
create or replace function public.discord_penalty() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; ev text; lbl text;
begin
  select coalesce(display_name, username) into who from public.profiles where id = new.profile_id;
  select 'R' || round || ' · ' || title into ev from public.events where id = new.event_id;
  lbl := case new.kind when 'warning' then 'Предупреждение' when 'time' then '+' || coalesce(new.value,0) || ' с к времени гонки'
    when 'points' then 'Минус ' || coalesce(new.value,0) || ' очк.' when 'sr' then 'Минус ' || coalesce(new.value,0) || ' Safety Rating'
    when 'dsq' then 'Дисквалификация' when 'ban' then 'Бан в лиге' when 'fine' then 'Штраф ' || coalesce(new.value,0) || ' € команде' else new.kind end;
  perform public.discord_send('stewards', '⚠️ ' || coalesce(who, 'Пилот') || ': ' || lbl, new.reason, '/events/view/?id=' || new.event_id, '#f59e0b',
    jsonb_build_array(jsonb_build_object('name', 'Этап', 'value', coalesce(ev, '—'), 'inline', true)));
  return null;
end $$;
drop trigger if exists penalties_discord on public.penalties;
create trigger penalties_discord after insert on public.penalties for each row execute function public.discord_penalty();

-- Решение по протесту
create or replace function public.discord_protest() returns trigger
language plpgsql security definer set search_path = public as $$
declare a text; b text; ev text;
begin
  if new.status is not distinct from old.status or new.status not in ('accepted','rejected') then return null; end if;
  select coalesce(display_name, username) into a from public.profiles where id = new.author_id;
  select coalesce(display_name, username) into b from public.profiles where id = new.accused_id;
  select 'R' || round || ' · ' || title into ev from public.events where id = new.event_id;
  perform public.discord_send('stewards',
    case when new.status = 'accepted' then '⚖️ Протест принят' else '⚖️ Протест отклонён' end,
    new.decision, '/events/view/?id=' || new.event_id, case when new.status = 'accepted' then '#ef4444' else '#71717a' end,
    jsonb_build_array(
      jsonb_build_object('name', 'Подал', 'value', coalesce(a, '—'), 'inline', true),
      jsonb_build_object('name', 'Против', 'value', coalesce(b, '—'), 'inline', true),
      jsonb_build_object('name', 'Этап', 'value', coalesce(ev, '—'), 'inline', true)));
  return null;
end $$;
drop trigger if exists protests_discord on public.protests;
create trigger protests_discord after update on public.protests for each row execute function public.discord_protest();

-- Трансфер: новый контракт
create or replace function public.discord_contract() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; tm public.teams;
begin
  if new.status <> 'active' then return null; end if;
  select coalesce(display_name, username) into who from public.profiles where id = new.profile_id;
  select * into tm from public.teams where id = new.team_id;
  perform public.discord_send('transfers', '🤝 ' || coalesce(who, 'Пилот') || ' → ' || tm.name,
    case when new.role = 'reserve' then 'Резервный пилот' else 'Основной пилот' end
      || case when new.ends_at is not null then ' · контракт до ' || to_char(new.ends_at, 'DD.MM.YYYY') else '' end,
    '/drivers/view/?id=' || new.profile_id, tm.color_primary);
  return null;
end $$;
drop trigger if exists contracts_discord on public.contracts;
create trigger contracts_discord after insert on public.contracts for each row execute function public.discord_contract();

-- Уход из команды
create or replace function public.discord_contract_end() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; tn text;
begin
  if old.status = 'active' and new.status = 'ended' and new.ended_reason in ('driver_left','released') then
    select coalesce(display_name, username) into who from public.profiles where id = new.profile_id;
    select name into tn from public.teams where id = new.team_id;
    perform public.discord_send('transfers', '👋 ' || coalesce(who, 'Пилот') || ' покидает ' || tn,
      case new.ended_reason when 'driver_left' then 'Пилот ушёл из команды' else 'Команда расторгла контракт' end,
      '/drivers/view/?id=' || new.profile_id, '#71717a');
  end if;
  return null;
end $$;
drop trigger if exists contracts_end_discord on public.contracts;
create trigger contracts_end_discord after update on public.contracts for each row execute function public.discord_contract_end();

-- Новый этап в календаре
create or replace function public.discord_event_new() returns trigger
language plpgsql security definer set search_path = public as $$
declare trk text;
begin
  select name into trk from public.tracks where id = new.track_id;
  perform public.discord_send('calendar', '📅 Новый этап: R' || new.round || ' · ' || new.title,
    coalesce(trk, 'Трасса уточняется') || E'\n' || '<t:' || extract(epoch from new.starts_at)::bigint || ':F> (<t:' || extract(epoch from new.starts_at)::bigint || ':R>)'
      || E'\nЗапись открыта на сайте.',
    '/events/view/?id=' || new.id, case when new.race_type = 'endurance' then '#0ea5e9' else '#dc2626' end);
  return null;
end $$;
drop trigger if exists events_discord on public.events;
create trigger events_discord after insert on public.events for each row execute function public.discord_event_new();

-- Напоминание за час: теперь ещё и в Discord
create or replace function public.send_race_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare e record; n int := 0; cnt int;
begin
  for e in
    select ev.id, ev.title, ev.round, ev.starts_at, ev.race_type, t.name as track from public.events ev left join public.tracks t on t.id = ev.track_id
     where ev.status = 'scheduled' and ev.reminded_at is null
       and ev.starts_at between now() and now() + interval '65 minutes'
  loop
    perform public.notify(x.pid, 'entry', 'Старт через час: ' || e.title,
      'Заходите на сервер заранее. Ссылка — на странице этапа.', '/events/view/?id=' || e.id)
      from (select profile_id as pid from public.event_entries where event_id = e.id and status = 'confirmed'
            union select profile_id from public.crew_entry_drivers where event_id = e.id) x;
    select count(*) into cnt from (select profile_id from public.event_entries where event_id = e.id and status = 'confirmed'
                                    union select profile_id from public.crew_entry_drivers where event_id = e.id) y;
    perform public.discord_send('calendar', '⏰ Старт через час: R' || e.round || ' · ' || e.title,
      coalesce(e.track, '') || E'\n<t:' || extract(epoch from e.starts_at)::bigint || ':t> · допущено пилотов: ' || cnt,
      '/events/view/?id=' || e.id, '#22c55e');
    update public.events set reminded_at = now() where id = e.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.send_race_reminders() from public, anon, authenticated;
