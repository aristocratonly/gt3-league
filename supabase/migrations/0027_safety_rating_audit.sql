-- 0027: автоматический Safety Rating пилотов и команд, автоматические лицензии, журнал действий.
--
-- Как считается SR (шкала 0.00–4.99, старт 2.50):
--   этап: чистый финиш +0.10, без единого инцидента ещё +0.05, каждый инцидент −0.05,
--         сход −0.08, дисквалификация −0.40, неявка 0;
--   штрафы стюардов: предупреждение −0.05, штраф временем −0.10, очками −0.15,
--         дисквалификация −0.20, бан −0.50, штраф SR — на указанную величину.
--   Отмена штрафа возвращает SR обратно.
-- Лицензия меняется сама, когда SR и число стартов переходят пороги (см. license_auto).

-- ============================================================
-- 1. Формула этапа
-- ============================================================
create or replace function public.calc_sr_delta(st text, inc int)
returns numeric language sql immutable as $$
  select round((case st
      when 'finished' then 0.10 + case when coalesce(inc, 0) = 0 then 0.05 else 0 end
      when 'dnf' then -0.08
      when 'dsq' then -0.40
      else 0 end
    - 0.05 * coalesce(inc, 0))::numeric, 2);
$$;

-- ============================================================
-- 2. История SR — каждое изменение с причиной
-- ============================================================
create table if not exists public.sr_history (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  delta numeric(4,2) not null,
  sr_after numeric(3,2) not null,
  reason text not null,
  event_id uuid references public.events(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists sr_history_profile on public.sr_history(profile_id, created_at desc);
alter table public.sr_history enable row level security;
drop policy if exists "sr_history read" on public.sr_history;
create policy "sr_history read" on public.sr_history for select using (true);

create or replace function public.sr_log(p uuid, d numeric, why text, ev uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(d, 0) = 0 then return; end if;
  insert into public.sr_history(profile_id, delta, sr_after, reason, event_id)
  select p, d, safety_rating, why, ev from public.profiles where id = p;
end $$;
revoke execute on function public.sr_log(uuid, numeric, text, uuid) from public, anon, authenticated;

-- этап (спринт): дельта уже применена к профилю, здесь только запись в историю
create or replace function public.results_sr_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if new.sr_delta is not distinct from old.sr_delta then return null; end if;
  select title into t from public.events where id = new.event_id;
  perform public.sr_log(new.profile_id, new.sr_delta - old.sr_delta,
    t || ': ' || case new.status when 'finished' then 'P' || new.finish_position
                                 when 'dnf' then 'сход' when 'dsq' then 'дисквалификация' else 'неявка' end
      || case when new.incidents > 0 then ', инцидентов ' || new.incidents else ', без инцидентов' end
      || case when old.sr_delta <> 0 then ' (пересчёт)' else '' end,
    new.event_id);
  return null;
end $$;
drop trigger if exists results_sr_log on public.results;
create trigger results_sr_log after update of sr_delta on public.results
  for each row execute function public.results_sr_log();

create or replace function public.crew_sr_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text; ev uuid;
begin
  if new.sr_delta is not distinct from old.sr_delta then return null; end if;
  select e.title, e.id into t, ev from public.crew_results c join public.events e on e.id = c.event_id where c.id = new.crew_result_id;
  perform public.sr_log(new.profile_id, new.sr_delta - old.sr_delta, t || ': гонка экипажей', ev);
  return null;
end $$;
drop trigger if exists crew_sr_log on public.crew_result_drivers;
create trigger crew_sr_log after update of sr_delta on public.crew_result_drivers
  for each row execute function public.crew_sr_log();

-- ============================================================
-- 3. Штрафы двигают SR (и отмена штрафа возвращает его)
-- ============================================================
alter table public.penalties add column if not exists sr_delta numeric(4,2) not null default 0;

create or replace function public.penalties_sr() returns trigger
language plpgsql security definer set search_path = public as $$
declare d numeric; t text;
begin
  perform public.sys_on();
  d := case new.kind
    when 'warning' then -0.05 when 'time' then -0.10 when 'points' then -0.15
    when 'dsq' then -0.20 when 'ban' then -0.50
    when 'sr' then -coalesce(new.value, 0)   -- сам SR уже снят в penalties_apply
    else 0 end;
  if new.kind <> 'sr' and d <> 0 then
    update public.profiles set safety_rating = least(4.99, greatest(0, safety_rating + d)) where id = new.profile_id;
  end if;
  update public.penalties set sr_delta = d where id = new.id;
  select title into t from public.events where id = new.event_id;
  perform public.sr_log(new.profile_id, d,
    'Решение стюардов, ' || coalesce(t, 'этап') || ': '
      || case new.kind when 'warning' then 'предупреждение' when 'time' then 'штраф ' || coalesce(new.value, 0) || ' с'
                       when 'points' then 'минус ' || coalesce(new.value, 0) || ' очк.' when 'dsq' then 'дисквалификация'
                       when 'ban' then 'бан' else 'штраф SR' end
      || ' — ' || new.reason,
    new.event_id);
  return null;
end $$;
drop trigger if exists penalties_sr on public.penalties;
create trigger penalties_sr after insert on public.penalties
  for each row execute function public.penalties_sr();

create or replace function public.penalties_sr_revert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.sr_delta = 0 then return null; end if;
  perform public.sys_on();
  update public.profiles set safety_rating = least(4.99, greatest(0, safety_rating - old.sr_delta)) where id = old.profile_id;
  perform public.sr_log(old.profile_id, -old.sr_delta, 'Штраф отменён: ' || old.reason, old.event_id);
  return null;
end $$;
drop trigger if exists penalties_sr_revert on public.penalties;
create trigger penalties_sr_revert after delete on public.penalties
  for each row execute function public.penalties_sr_revert();

-- ============================================================
-- 4. Ручная правка SR администрацией тоже попадает в историю
-- ============================================================
create or replace function public.profiles_sr_manual() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.safety_rating is distinct from old.safety_rating and coalesce(current_setting('imf.system', true), '') <> 'on' then
    insert into public.sr_history(profile_id, delta, sr_after, reason)
    values (new.id, new.safety_rating - old.safety_rating, new.safety_rating, 'Корректировка администрацией');
  end if;
  return null;
end $$;
drop trigger if exists profiles_sr_manual on public.profiles;
create trigger profiles_sr_manual after update of safety_rating on public.profiles
  for each row execute function public.profiles_sr_manual();

-- ============================================================
-- 5. Автоматическая лицензия
-- ============================================================
insert into public.app_settings(key, value) values ('license_auto', 'on') on conflict do nothing;

create or replace function public.driver_starts(p uuid) returns int
language sql stable security definer set search_path = public as $$
  select (select count(*) from public.results where profile_id = p and status <> 'dns')::int
       + (select count(*) from public.crew_result_drivers d join public.crew_results c on c.id = d.crew_result_id
           where d.profile_id = p and c.status <> 'dns')::int
$$;

-- пороги: [повышение до класса: SR, стартов] и [понижение ниже класса: SR]
create or replace function public.license_target(lic license_class, sr numeric, starts int)
returns license_class language sql immutable as $$
  select case
    when lic = 'bronze'   and sr >= 3.00 and starts >= 3  then 'silver'::license_class
    when lic = 'silver'   and sr >= 3.50 and starts >= 8  then 'gold'::license_class
    when lic = 'gold'     and sr >= 4.00 and starts >= 15 then 'platinum'::license_class
    when lic = 'platinum' and sr < 3.00 then 'gold'::license_class
    when lic = 'gold'     and sr < 2.50 then 'silver'::license_class
    when lic = 'silver'   and sr < 2.00 then 'bronze'::license_class
    else lic end
$$;

create or replace function public.license_auto() returns trigger
language plpgsql security definer set search_path = public as $$
declare target license_class;
begin
  if coalesce((select value from public.app_settings where key = 'license_auto'), 'on') <> 'on' then return null; end if;
  if not coalesce(new.onboarded, false) then return null; end if;
  target := public.license_target(new.license, new.safety_rating, public.driver_starts(new.id));
  if target = new.license then return null; end if;
  perform public.sys_on();
  update public.profiles set license = target where id = new.id;   -- пост в #лицензии делает триггер из 0025
  perform public.notify(new.id, 'license',
    case when target > new.license then 'Лицензия повышена до ' else 'Лицензия понижена до ' end || initcap(target::text),
    'Safety Rating ' || to_char(new.safety_rating, 'FM0.00') || '. Лицензия меняется автоматически по SR и числу стартов.',
    '/drivers/view/?id=' || new.id);
  return null;
end $$;
drop trigger if exists profiles_license_auto on public.profiles;
create trigger profiles_license_auto after update of safety_rating on public.profiles
  for each row execute function public.license_auto();

-- ============================================================
-- 6. Safety Rating команд
-- ============================================================
create or replace view public.team_safety with (security_invoker = true) as
select t.id as team_id, t.slug, t.name, t.color_primary,
  count(p.id)::int as drivers,
  round(avg(p.safety_rating), 2) as avg_sr,
  coalesce(min(p.safety_rating), 0) as min_sr,
  (select count(*) from public.penalties pe
     join public.events e on e.id = pe.event_id join public.seasons s on s.id = e.season_id and s.is_active
     join public.contracts c2 on c2.profile_id = pe.profile_id and c2.team_id = t.id and c2.status = 'active')::int as penalties,
  (select coalesce(sum(h.delta), 0) from public.sr_history h
     join public.contracts c3 on c3.profile_id = h.profile_id and c3.team_id = t.id and c3.status = 'active'
    where h.created_at > now() - interval '30 days') as trend_30d
from public.teams t
left join public.contracts c on c.team_id = t.id and c.status = 'active'
left join public.profiles p on p.id = c.profile_id
where t.status = 'active'
group by t.id;
grant select on public.team_safety to anon, authenticated;

-- ============================================================
-- 7. Журнал действий: кто, что и когда менял
-- ============================================================
alter table public.admin_log add column if not exists entity text;
alter table public.admin_log add column if not exists label text;
create index if not exists admin_log_created on public.admin_log(created_at desc);

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  diff jsonb := '{}'::jsonb; k text;
  skip text[] := array['updated_at','created_at','discord_synced_at','avatar_url','sr_delta','rating_delta',
                       'open_posted','close_posted','dotd_awarded','search','last_seen_at'];
  lbl text;
begin
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if not (k = any(skip)) and (o -> k) is distinct from (n -> k) then
        diff := diff || jsonb_build_object(k, jsonb_build_array(o -> k, n -> k));
      end if;
    end loop;
    if diff = '{}'::jsonb then return null; end if;
    -- SR и рейтинг по итогам этапа пишутся в историю SR, журнал ими не засоряем
    if tg_table_name = 'profiles' and (diff - 'safety_rating' - 'rating') = '{}'::jsonb
       and coalesce(current_setting('imf.system', true), '') = 'on' then return null; end if;
  end if;

  lbl := case tg_table_name
    when 'profiles' then coalesce(nullif(trim(coalesce(r->>'first_name','') || ' ' || coalesce(r->>'last_name','')), ''), r->>'display_name', r->>'username')
    when 'contracts' then (select public.pname(p) from public.profiles p where p.id = (r->>'profile_id')::uuid)
                          || ' · ' || coalesce((select name from public.teams where id = (r->>'team_id')::uuid), '')
    when 'penalties' then (select public.pname(p) from public.profiles p where p.id = (r->>'profile_id')::uuid)
    when 'profile_awards' then (select public.pname(p) from public.profiles p where p.id = (r->>'profile_id')::uuid)
                          || ' · ' || coalesce((select title from public.awards where code = r->>'award_code'), r->>'award_code')
    when 'director_applications' then (select public.pname(p) from public.profiles p where p.id = (r->>'profile_id')::uuid)
                          || ' · ' || coalesce((select name from public.teams where id = (r->>'team_id')::uuid), '')
    when 'license_requests' then (select public.pname(p) from public.profiles p where p.id = (r->>'profile_id')::uuid)
    when 'protests' then 'Протест №' || (r->>'id')
    else coalesce(r->>'title', r->>'name', r->>'id')
  end;

  insert into public.admin_log(actor_id, action, target, entity, label, details)
  values (auth.uid(), lower(tg_op), r->>'id', tg_table_name, left(lbl, 200),
          jsonb_strip_nulls(jsonb_build_object(
            'diff', case when tg_op = 'UPDATE' then diff end,
            'row', case when tg_op <> 'UPDATE' then r - 'past_results' - 'personality' - 'body' end,
            'system', case when auth.uid() is null or current_setting('imf.system', true) = 'on' then true end)));
  return null;
exception when others then
  raise warning 'audit %: %', tg_table_name, sqlerrm;   -- журнал никогда не ломает основное действие
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','teams','contracts','events','penalties','protests','news','transfer_windows',
                           'profile_awards','director_applications','license_requests','seasons','tracks'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
      execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row()', t || '_audit', t);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
