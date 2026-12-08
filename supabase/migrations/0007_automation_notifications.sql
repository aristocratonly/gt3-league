-- ЭТАП 7: автоматическая обработка результатов, уведомления, расширенный профиль.
-- Запускать после 0006.

-- ============================================================
-- 1. Расширенный профиль и настройки
-- ============================================================
alter table public.profiles
  add column if not exists bio text,
  add column if not exists discord text,
  add column if not exists youtube text,
  add column if not exists twitch text,
  add column if not exists favorite_track text,
  add column if not exists favorite_car text,
  add column if not exists accent_color text,
  -- настройки уведомлений и приватности: {"notify_results":true, ...}
  add column if not exists prefs jsonb not null default '{}'::jsonb;

-- Профиль: после онбординга пилот может менять «мягкие» поля
-- (о себе, черты, соцсети, любимая трасса, настройки). Имя, фамилия и страна — только админ.
create or replace function public.protect_profile_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if auth.uid() is null or public.is_admin() or current_setting('imf.system', true) = 'on' then
    return new;
  end if;

  if public.is_moderator() and auth.uid() <> new.id then
    new.roles := old.roles; new.license := old.license; new.team_id := old.team_id;
    new.safety_rating := old.safety_rating; new.rating := old.rating;
    new.stat_overrides := old.stat_overrides; new.roblox_id := old.roblox_id;
    return new;
  end if;

  new.roles := old.roles; new.license := old.license; new.team_id := old.team_id;
  new.safety_rating := old.safety_rating; new.rating := old.rating;
  new.stat_overrides := old.stat_overrides; new.roblox_id := old.roblox_id;
  new.is_banned := old.is_banned; new.username := old.username; new.avatar_url := old.avatar_url;

  if old.onboarded then
    new.first_name := old.first_name; new.last_name := old.last_name;
    new.display_name := old.display_name; new.country := old.country;
    new.onboarded := true;
    if coalesce(array_length(new.traits, 1), 0) > 5 then raise exception 'Не больше 5 черт характера'; end if;
    if length(coalesce(new.bio, '')) > 1000 or length(coalesce(new.personality, '')) > 1500 then
      raise exception 'Слишком длинный текст';
    end if;
  else
    if new.onboarded and (coalesce(trim(new.first_name),'') = '' or coalesce(trim(new.last_name),'') = ''
                          or new.race_number is null or new.country is null) then
      raise exception 'Заполните имя, фамилию, номер и национальность';
    end if;
    if new.onboarded then
      new.display_name := trim(new.first_name) || ' ' || trim(new.last_name);
    end if;
  end if;
  return new;
end $$;

-- ============================================================
-- 2. Уведомления
-- ============================================================
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,          -- result | penalty | license | entry | protest | team | system
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_inbox on public.notifications(profile_id, created_at desc);

alter table public.notifications enable row level security;
drop policy if exists "notif read own" on public.notifications;
create policy "notif read own" on public.notifications for select using (auth.uid() = profile_id);
drop policy if exists "notif mark own" on public.notifications;
create policy "notif mark own" on public.notifications for update using (auth.uid() = profile_id) with check (auth.uid() = profile_id);
drop policy if exists "notif delete own" on public.notifications;
create policy "notif delete own" on public.notifications for delete using (auth.uid() = profile_id);
drop policy if exists "notif admin" on public.notifications;
create policy "notif admin" on public.notifications for all using (public.is_admin()) with check (public.is_admin());

-- Создать уведомление (учитывает отключённые пилотом категории; system — всегда).
create or replace function public.notify(p uuid, k text, t text, b text default null, l text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p is null then return; end if;
  if k <> 'system' and exists (
    select 1 from public.profiles where id = p and coalesce((prefs ->> ('notify_' || k))::boolean, true) = false
  ) then return; end if;
  insert into public.notifications(profile_id, kind, title, body, link) values (p, k, t, b, l);
end $$;
revoke execute on function public.notify(uuid, text, text, text, text) from public, anon, authenticated;

create or replace function public.mark_all_notifications_read()
returns void language sql security definer set search_path = public as $$
  update public.notifications set read_at = now() where profile_id = auth.uid() and read_at is null;
$$;

-- Рассылка объявления всем пилотам (админ)
create or replace function public.broadcast_notification(t text, b text default null, l text default null)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  insert into public.notifications(profile_id, kind, title, body, link)
    select id, 'system', t, b, l from public.profiles where not is_banned;
  get diagnostics n = row_count;
  return n;
end $$;

-- Штраф выписан
create or replace function public.notify_penalty() returns trigger
language plpgsql security definer set search_path = public as $$
declare lbl text; ev text;
begin
  lbl := case new.kind when 'warning' then 'Предупреждение' when 'time' then 'Штраф +' || coalesce(new.value,0) || ' с'
    when 'points' then 'Минус ' || coalesce(new.value,0) || ' очк.' when 'sr' then 'Минус ' || coalesce(new.value,0) || ' Safety Rating'
    when 'dsq' then 'Дисквалификация' when 'ban' then 'Бан в лиге' else new.kind end;
  select title into ev from public.events where id = new.event_id;
  perform public.notify(new.profile_id, 'penalty', lbl, coalesce(ev || ': ', '') || new.reason, '/events/view/?id=' || new.event_id);
  return null;
end $$;
drop trigger if exists penalties_notify on public.penalties;
create trigger penalties_notify after insert on public.penalties for each row execute function public.notify_penalty();

-- Решение по заявке на лицензию
create or replace function public.notify_license() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and new.status in ('approved','rejected') then
    perform public.notify(new.profile_id, 'license',
      case when new.status = 'approved' then 'Лицензия ' || initcap(new.requested_license::text) || ' одобрена'
           else 'Заявка на лицензию отклонена' end,
      new.decision_note, '/settings/?tab=license');
  end if;
  return null;
end $$;
drop trigger if exists license_requests_notify on public.license_requests;
create trigger license_requests_notify after update on public.license_requests for each row execute function public.notify_license();

-- Допуск на этап
create or replace function public.notify_entry() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev text;
begin
  if new.status is distinct from old.status and new.status in ('confirmed','rejected') then
    select title into ev from public.events where id = new.event_id;
    perform public.notify(new.profile_id, 'entry',
      case when new.status = 'confirmed' then 'Вы допущены на этап' else 'Заявка на этап отклонена' end,
      coalesce(ev, '') || coalesce(' · ' || new.note, ''), '/events/view/?id=' || new.event_id);
  end if;
  return null;
end $$;
drop trigger if exists event_entries_notify on public.event_entries;
create trigger event_entries_notify after update on public.event_entries for each row execute function public.notify_entry();

-- Решение по протесту: автору и обвиняемому
create or replace function public.notify_protest() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if new.status is distinct from old.status and new.status in ('accepted','rejected') then
    t := case when new.status = 'accepted' then 'Протест принят' else 'Протест отклонён' end;
    perform public.notify(new.author_id, 'protest', t, new.decision, '/events/view/?id=' || new.event_id);
    if new.accused_id is not null then
      perform public.notify(new.accused_id, 'protest', 'Решение по протесту против вас', new.decision, '/events/view/?id=' || new.event_id);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists protests_notify on public.protests;
create trigger protests_notify after update on public.protests for each row execute function public.notify_protest();

-- Приглашение в команду и ответ на заявку
create or replace function public.notify_team_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare tn text; owner uuid;
begin
  select name, owner_id into tn, owner from public.teams where id = new.team_id;
  if tg_op = 'INSERT' then
    if new.direction = 'invite' then
      perform public.notify(new.profile_id, 'team', 'Приглашение в ' || tn, new.message, '/team-panel/');
    else
      perform public.notify(owner, 'team', 'Новая заявка в команду', new.message, '/team-panel/?tab=requests');
    end if;
  elsif new.status is distinct from old.status and new.direction = 'application' and new.status in ('accepted','rejected') then
    perform public.notify(new.profile_id, 'team',
      case when new.status = 'accepted' then 'Вас приняли в ' || tn else tn || ' отклонила заявку' end, null, '/teams/view/?id=' || new.team_id);
  end if;
  return null;
end $$;
drop trigger if exists team_requests_notify on public.team_requests;
create trigger team_requests_notify after insert or update on public.team_requests for each row execute function public.notify_team_request();

-- ============================================================
-- 3. Автоматическая обработка результатов этапа
-- ============================================================
-- Сколько Safety Rating и рейтинга этап дал пилоту — храним, чтобы при
-- повторном сохранении откатить старое и применить новое (без двойного начисления).
alter table public.results
  add column if not exists sr_delta numeric(4,2) not null default 0,
  add column if not exists rating_delta int not null default 0;
alter table public.crew_result_drivers
  add column if not exists sr_delta numeric(4,2) not null default 0,
  add column if not exists rating_delta int not null default 0;
alter table public.events
  add column if not exists results_published_at timestamptz;

-- SR: чистый финиш +0.08, каждый инцидент −0.04, сход −0.05, дисквалификация −0.30.
create or replace function public.calc_sr_delta(st text, inc int)
returns numeric language sql immutable as $$
  select round((case st when 'finished' then 0.08 when 'dnf' then -0.05 when 'dsq' then -0.30 else 0 end
          - 0.04 * coalesce(inc, 0))::numeric, 2);
$$;

-- Рейтинг: от +30 за победу до −30 за последнее место; сход −15, DNS 0.
create or replace function public.calc_rating_delta(st text, pos int, field int)
returns int language sql immutable as $$
  select case
    when st = 'finished' and pos is not null and field > 1 then round(30 - 60.0 * (pos - 1) / (field - 1))::int
    when st = 'finished' then 10
    when st in ('dnf','dsq') then -15
    else 0 end;
$$;

/**
 * Одна кнопка для директора гонки: пересчитать очки, Safety Rating, рейтинг,
 * при finish=true завершить этап и разослать участникам уведомления.
 * Повторный вызов безопасен — старые дельты откатываются.
 */
create or replace function public.publish_event_results(ev uuid, finish boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.events; field int; n int := 0; r record; first_pub boolean;
begin
  if not (public.is_race_director() or public.is_staff()) then raise exception 'Только директор гонки или стюард'; end if;
  select * into e from public.events where id = ev;
  if e is null then raise exception 'Этап не найден'; end if;

  perform public.recalc_event_points(ev);
  perform set_config('imf.system', 'on', true);

  if e.race_type = 'sprint' then
    select count(*) into field from public.results where event_id = ev and status <> 'dns';
    for r in select * from public.results where event_id = ev loop
      declare sr numeric := public.calc_sr_delta(r.status, r.incidents);
              rt int := public.calc_rating_delta(r.status, r.finish_position, field);
      begin
        update public.profiles set
          safety_rating = least(4.99, greatest(0, safety_rating - r.sr_delta + sr)),
          rating = greatest(0, rating - r.rating_delta + rt)
        where id = r.profile_id;
        update public.results set sr_delta = sr, rating_delta = rt where id = r.id;
        n := n + 1;
      end;
    end loop;
  else
    select count(*) into field from public.crew_results where event_id = ev and status <> 'dns';
    for r in
      select d.crew_result_id as cid, d.profile_id, d.sr_delta, d.rating_delta, d.qualified, c.status, c.finish_position
      from public.crew_result_drivers d join public.crew_results c on c.id = d.crew_result_id where c.event_id = ev
    loop
      declare sr numeric := public.calc_sr_delta(r.status, 0);
              rt int := case when r.qualified is false then 0 else public.calc_rating_delta(r.status, r.finish_position, field) end;
      begin
        update public.profiles set
          safety_rating = least(4.99, greatest(0, safety_rating - r.sr_delta + sr)),
          rating = greatest(0, rating - r.rating_delta + rt)
        where id = r.profile_id;
        update public.crew_result_drivers set sr_delta = sr, rating_delta = rt where crew_result_id = r.cid and profile_id = r.profile_id;
        n := n + 1;
      end;
    end loop;
  end if;

  if finish then
    first_pub := e.results_published_at is null;
    update public.events set status = 'finished', results_published_at = now() where id = ev;
    if e.race_type = 'sprint' then
      for r in select * from public.results where event_id = ev loop
        perform public.notify(r.profile_id, 'result',
          case when first_pub then 'Результаты: ' else 'Результаты обновлены: ' end || e.title,
          case when r.status = 'finished' then 'P' || r.finish_position else upper(r.status) end
            || ' · ' || r.points::int || ' очк. · SR ' || case when r.sr_delta >= 0 then '+' else '' end || r.sr_delta
            || ' · рейтинг ' || case when r.rating_delta >= 0 then '+' else '' end || r.rating_delta,
          '/events/view/?id=' || ev);
      end loop;
    else
      for r in
        select d.profile_id, d.sr_delta, d.rating_delta, c.status, c.finish_position, c.points
        from public.crew_result_drivers d join public.crew_results c on c.id = d.crew_result_id where c.event_id = ev
      loop
        perform public.notify(r.profile_id, 'result',
          case when first_pub then 'Результаты: ' else 'Результаты обновлены: ' end || e.title,
          case when r.status = 'finished' then 'P' || r.finish_position else upper(r.status) end
            || ' · экипаж ' || r.points::int || ' очк. · рейтинг ' || case when r.rating_delta >= 0 then '+' else '' end || r.rating_delta,
          '/events/view/?id=' || ev);
      end loop;
    end if;
  end if;

  return jsonb_build_object('drivers', n, 'finished', finish);
end $$;

-- Видимость новых таблиц через Realtime (колокольчик обновляется мгновенно)
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when others then null; end $$;
