-- 0040: расчёты сайта по регламенту IMF 1.2.
-- Запускать после 0039. Уже опубликованные этапы не пересчитываются сами:
-- новые правила применятся к этапу при его (повторной) публикации.
--
--   SR (JC, раздел 3): чистый финиш спринта +0.15, endurance +0.25, финиш с установленным
--       нарушением +0.05; сход, DSQ, неявка 0; каждый инцидент без решения стюардов −0.05.
--       Решение стюардов снимает SR по категории эпизода: незначительное нарушение или
--       сход по своей ошибке −0.05, виновное столкновение −0.15, серьёзная авария −0.30,
--       намеренный таран −1.00, без снижения 0.
--   Рейтинг (СР, раздел 3): Эло, K=32, сравниваются только финишировавшие, рейтинги до этапа.
--   Очки (СР, раздел 8): классификация от 90% кругов победителя, порядок по кругам и времени
--       с учётом штрафов; в Кубок конструкторов идут две лучшие машины команды.
--   Деньги (FR): призовые за две лучшие классифицированные машины, спонсорские не более
--       €12 000 за этап, зарплата не более €6 000 пилоту и €12 000 команде за этап,
--       инвестиции €10 000 за уровень, €500 за уровень с каждого следующего этапа, не более €4 500.
--   Лицензия при повышении сразу переходит на высшую доступную ступень.

-- ============================================================
-- 1. Safety Rating
-- ============================================================
drop function if exists public.calc_sr_delta(text, int);
create or replace function public.calc_sr_delta(st text, inc int, clean boolean default true, endurance boolean default false)
returns numeric language sql immutable as $$
  select round((case when st = 'finished' then
      case when clean and coalesce(inc, 0) = 0 then case when endurance then 0.25 else 0.15 end else 0.05 end
    else 0 end
    - 0.05 * coalesce(inc, 0))::numeric, 2);
$$;

alter table public.penalties add column if not exists sr_category text;
alter table public.penalties drop constraint if exists penalties_sr_category_check;
alter table public.penalties add constraint penalties_sr_category_check
  check (sr_category is null or sr_category in ('none','minor','own_error','collision','serious','ramming'));

create or replace function public.sr_category_default(kind text) returns text language sql immutable as $$
  select case kind when 'warning' then 'minor' when 'time' then 'minor' when 'points' then 'minor'
                   when 'dsq' then 'serious' else 'none' end
$$;

create or replace function public.sr_category_value(c text) returns numeric language sql immutable as $$
  select case c when 'minor' then -0.05 when 'own_error' then -0.05 when 'collision' then -0.15
                when 'serious' then -0.30 when 'ramming' then -1.00 else 0 end::numeric
$$;

-- было ли у пилота на этапе установленное нарушение
create or replace function public.has_violation(ev uuid, p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.penalties where event_id = ev and profile_id = p)
$$;

-- пересчитать бонус финиша одного пилота на опубликованном этапе (после решения стюардов)
create or replace function public.refresh_event_sr(ev uuid, p uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e public.events; r record; d numeric;
begin
  select * into e from public.events where id = ev;
  if e is null or e.results_published_at is null then return; end if;
  perform public.sys_on();
  if e.race_type = 'sprint' then
    select id, status, incidents, sr_delta into r from public.results where event_id = ev and profile_id = p;
    if r is null then return; end if;
    d := public.calc_sr_delta(r.status, r.incidents, not public.has_violation(ev, p), false);
    if d is distinct from r.sr_delta then
      update public.profiles set safety_rating = least(4.99, greatest(0, safety_rating - r.sr_delta + d)) where id = p;
      update public.results set sr_delta = d where id = r.id;
    end if;
  else
    select d2.crew_result_id as cid, c.status, d2.sr_delta into r
      from public.crew_result_drivers d2 join public.crew_results c on c.id = d2.crew_result_id
     where c.event_id = ev and d2.profile_id = p limit 1;
    if r is null then return; end if;
    d := public.calc_sr_delta(r.status, 0, not public.has_violation(ev, p), true);
    if d is distinct from r.sr_delta then
      update public.profiles set safety_rating = least(4.99, greatest(0, safety_rating - r.sr_delta + d)) where id = p;
      update public.crew_result_drivers set sr_delta = d where crew_result_id = r.cid and profile_id = p;
    end if;
  end if;
end $$;
revoke execute on function public.refresh_event_sr(uuid, uuid) from public, anon, authenticated;

create or replace function public.penalties_sr() returns trigger
language plpgsql security definer set search_path = public as $$
declare d numeric; t text; cat text;
begin
  perform public.sys_on();
  cat := coalesce(new.sr_category, public.sr_category_default(new.kind));
  d := case when new.kind = 'sr' then -coalesce(new.value, 0)   -- сам SR уже снят в apply_penalty
            else public.sr_category_value(cat) end;
  if new.kind <> 'sr' and d <> 0 then
    update public.profiles set safety_rating = least(4.99, greatest(0, safety_rating + d)) where id = new.profile_id;
  end if;
  update public.penalties set sr_delta = d, sr_category = cat where id = new.id;
  select title into t from public.events where id = new.event_id;
  perform public.sr_log(new.profile_id, d,
    'Решение стюардов, ' || coalesce(t, 'этап') || ': '
      || case new.kind when 'warning' then 'предупреждение' when 'time' then 'штраф ' || coalesce(new.value, 0) || ' с'
                       when 'points' then 'минус ' || coalesce(new.value, 0) || ' очк.' when 'dsq' then 'дисквалификация'
                       when 'ban' then 'отстранение' when 'fine' then 'денежный штраф' else 'снижение SR' end
      || ' — ' || new.reason,
    new.event_id);
  perform public.refresh_event_sr(new.event_id, new.profile_id);   -- финиш перестаёт быть чистым
  return null;
end $$;

create or replace function public.penalties_sr_revert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.sys_on();
  if old.sr_delta <> 0 then
    update public.profiles set safety_rating = least(4.99, greatest(0, safety_rating - old.sr_delta)) where id = old.profile_id;
    perform public.sr_log(old.profile_id, -old.sr_delta, 'Решение отменено: ' || old.reason, old.event_id);
  end if;
  perform public.refresh_event_sr(old.event_id, old.profile_id);   -- финиш снова может стать чистым
  return null;
end $$;

-- ============================================================
-- 2. Лицензия: повышение сразу до высшей доступной ступени
-- ============================================================
create or replace function public.license_auto() returns trigger
language plpgsql security definer set search_path = public as $$
declare target license_class; nxt license_class; st int;
begin
  if coalesce((select value from public.app_settings where key = 'license_auto'), 'on') <> 'on' then return null; end if;
  if not coalesce(new.onboarded, false) then return null; end if;
  st := public.driver_starts(new.id);
  target := public.license_target(new.license, new.safety_rating, st);
  if target > new.license then
    loop
      nxt := public.license_target(target, new.safety_rating, st);
      exit when nxt <= target;
      target := nxt;
    end loop;
  end if;
  if target = new.license then return null; end if;
  perform public.sys_on();
  update public.profiles set license = target where id = new.id;
  perform public.notify(new.id, 'license',
    case when target > new.license then 'Лицензия повышена до ' else 'Лицензия понижена до ' end || initcap(target::text),
    'Safety Rating ' || to_char(new.safety_rating, 'FM0.00') || '. Лицензия меняется автоматически по SR и числу стартов.',
    '/drivers/view/?id=' || new.id);
  return null;
end $$;

-- ============================================================
-- 3. Классификация, порядок и очки
-- ============================================================
alter table public.results add column if not exists classified boolean not null default false;

create or replace function public.recalc_event_points(ev uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e public.events; tbl int[]; w int; complete boolean;
begin
  if not (public.is_race_director() or public.is_staff()) then raise exception 'Только директор гонки или стюард'; end if;
  select * into e from public.events where id = ev;
  if e is null then raise exception 'Этап не найден'; end if;

  if e.race_type = 'sprint' then
    select points_table into tbl from public.seasons where id = e.season_id;
    -- классифицирована машина, проехавшая не менее 90% кругов победителя (округление вниз)
    select max(laps) into w from public.results where event_id = ev and status = 'finished';
    update public.results set classified = case
        when status in ('dns','dsq') then false
        when w is null or laps is null then status = 'finished'
        else laps >= floor(0.9 * w) end
      where event_id = ev;
    -- порядок: круги, затем время с учётом штрафов (если у всех классифицированных они введены)
    select bool_and(laps is not null and total_time_ms is not null) into complete
      from public.results where event_id = ev and classified;
    if complete then
      update public.results r set finish_position = o.pos
        from (select id, row_number() over (order by laps desc, total_time_ms asc) as pos
                from public.results where event_id = ev and classified) o
       where r.id = o.id;
      update public.results set finish_position = null where event_id = ev and not classified and status <> 'finished';
    end if;
    update public.results r set points = greatest(0,
        case when r.classified and r.finish_position between 1 and coalesce(array_length(tbl,1),0)
             then tbl[r.finish_position] else 0 end
        - coalesce((select sum(p.value) from public.penalties p
                     where p.event_id = ev and p.profile_id = r.profile_id and p.kind = 'points'), 0))
      where r.event_id = ev;
  else
    select points_table_endurance into tbl from public.seasons where id = e.season_id;
    update public.crew_results r set points =
        case when r.status = 'finished' and r.finish_position between 1 and coalesce(array_length(tbl,1),0)
             then tbl[r.finish_position] else 0 end
      where r.event_id = ev;
    update public.crew_result_drivers d set qualified =
        coalesce(d.drive_time_ms, 0) * 100 >= e.min_drive_pct * coalesce(
          (select sum(coalesce(x.drive_time_ms, 0)) from public.crew_result_drivers x where x.crew_result_id = d.crew_result_id), 0)
      from public.crew_results r where r.id = d.crew_result_id and r.event_id = ev;
  end if;
end $$;

-- Кубок конструкторов: на каждом этапе две лучшие машины команды
create or replace view public.constructors_standings with (security_invoker = true) as
  with pts as (
    select e.season_id, r.team_id, 'sprint'::text as race_type, r.points, r.finish_position,
           row_number() over (partition by r.event_id, r.team_id order by r.points desc, r.finish_position nulls last) as rn
      from public.results r join public.events e on e.id = r.event_id
     where e.race_type = 'sprint' and r.team_id is not null
    union all
    select e.season_id, cr.team_id, 'endurance', cr.points, cr.finish_position,
           row_number() over (partition by cr.event_id, cr.team_id order by cr.points desc, cr.finish_position nulls last)
      from public.crew_results cr join public.events e on e.id = cr.event_id
     where cr.team_id is not null
  )
  select season_id, team_id,
         coalesce(sum(points) filter (where race_type = 'sprint' and rn <= 2), 0)    as sprint_points,
         coalesce(sum(points) filter (where race_type = 'endurance' and rn <= 2), 0) as endurance_points,
         coalesce(sum(points) filter (where rn <= 2), 0)                             as total_points,
         count(*) filter (where finish_position = 1)                                 as wins,
         count(*) filter (where finish_position between 1 and 3)                     as podiums
    from pts group by season_id, team_id;
grant select on public.constructors_standings to anon, authenticated;

-- ============================================================
-- 4. Публикация: SR по кодексу и рейтинг Эло
-- ============================================================
create or replace function public.publish_event_results(ev uuid, finish boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.events; n int := 0; r record; first_pub boolean; k int;
begin
  if not (public.is_race_director() or public.is_staff()) then raise exception 'Только директор гонки или стюард'; end if;
  select * into e from public.events where id = ev;
  if e is null then raise exception 'Этап не найден'; end if;

  perform public.recalc_event_points(ev);
  perform set_config('imf.system', 'on', true);

  -- участники рейтинга: финишировавшие пилоты с рейтингом до этапа
  create temp table if not exists _elo (profile_id uuid primary key, pos int, pre numeric, delta numeric) on commit drop;
  truncate _elo;
  if e.race_type = 'sprint' then
    insert into _elo(profile_id, pos, pre)
      select r.profile_id, r.finish_position, p.rating - r.rating_delta
        from public.results r join public.profiles p on p.id = r.profile_id
       where r.event_id = ev and r.status = 'finished' and r.finish_position is not null;
  else
    insert into _elo(profile_id, pos, pre)
      select d.profile_id, c.finish_position, p.rating - d.rating_delta
        from public.crew_result_drivers d join public.crew_results c on c.id = d.crew_result_id
        join public.profiles p on p.id = d.profile_id
       where c.event_id = ev and c.status = 'finished' and c.finish_position is not null and d.qualified is not false
      on conflict do nothing;
  end if;
  select count(*) into k from _elo;
  update _elo a set delta = case when k < 2 then 0 else 32.0 / (k - 1) * coalesce((
      select sum(case when a.pos < b.pos then 1 when a.pos > b.pos then 0 else 0.5 end
                 - 1 / (1 + power(10::numeric, (b.pre - a.pre) / 400)))
        from _elo b where b.profile_id <> a.profile_id), 0) end;

  if e.race_type = 'sprint' then
    for r in select * from public.results where event_id = ev loop
      declare sr numeric := public.calc_sr_delta(r.status, r.incidents, not public.has_violation(ev, r.profile_id), false);
              rt int := coalesce((select round(delta)::int from _elo where profile_id = r.profile_id), 0);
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
    for r in
      select d.crew_result_id as cid, d.profile_id, d.sr_delta, d.rating_delta, d.qualified, c.status, c.finish_position
      from public.crew_result_drivers d join public.crew_results c on c.id = d.crew_result_id where c.event_id = ev
    loop
      declare sr numeric := public.calc_sr_delta(r.status, 0, not public.has_violation(ev, r.profile_id), true);
              rt int := coalesce((select round(delta)::int from _elo where profile_id = r.profile_id), 0);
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
            || ' · ' || r.points::int || ' очк. · SR ' || case when r.sr_delta >= 0 then '+' else '' end || r.sr_delta
            || ' · рейтинг ' || case when r.rating_delta >= 0 then '+' else '' end || r.rating_delta,
          '/events/view/?id=' || ev);
      end loop;
    end if;
  end if;

  return jsonb_build_object('drivers', n, 'finished', finish);
end $$;

-- ============================================================
-- 5. Деньги этапа
-- ============================================================
create or replace function public.settle_event_money(ev uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e public.events; s public.seasons; tm record; g record; ok boolean; fast_ms bigint; paid numeric;
begin
  select * into e from public.events where id = ev;
  select * into s from public.seasons where id = e.season_id;
  delete from public.team_transactions where event_id = ev and kind in ('salary','entry_fee','prize','sponsor');

  -- «машины» этапа: в спринте пилот, в выносливости экипаж
  create temp table if not exists _cars (team_id uuid, profile_id uuid, status text, pos int, grid int, inc int, best bigint, cls boolean) on commit drop;
  truncate _cars;
  if e.race_type = 'sprint' then
    insert into _cars select team_id, profile_id, status, finish_position, grid_position, incidents, best_lap_ms, classified
      from public.results where event_id = ev and team_id is not null;
  else
    insert into _cars select team_id, null, status, finish_position, grid_position, 0, best_lap_ms, status = 'finished'
      from public.crew_results where event_id = ev and team_id is not null;
  end if;
  select min(best) into fast_ms from _cars;

  -- взносы за стартовавшие машины
  insert into public.team_transactions(team_id, season_id, amount, kind, note, event_id, profile_id)
    select team_id, s.id, -s.entry_fee, 'entry_fee', 'Взнос за старт: ' || e.title, ev, profile_id
      from _cars where status <> 'dns' and s.entry_fee > 0;

  -- призовые: две лучшие классифицированные машины команды, каждая один раз
  insert into public.team_transactions(team_id, season_id, amount, kind, note, event_id, profile_id)
    select team_id, s.id, prize, 'prize', 'Призовые P' || pos || ': ' || e.title, ev, profile_id
      from (select c.*, (case when e.race_type = 'sprint' then s.prize_table else s.prize_table_endurance end)[c.pos] as prize,
                   row_number() over (partition by c.team_id order by c.pos) as rn
              from _cars c where c.cls and c.pos is not null) x
     where rn <= 2 and coalesce(prize, 0) > 0;

  -- зарплаты стартовавшим пилотам с действующим контрактом (DNF оплачивается, DNS нет)
  insert into public.team_transactions(team_id, season_id, amount, kind, note, event_id, profile_id)
    select c.team_id, s.id, -c.salary, 'salary', 'Зарплата: ' || coalesce(p.display_name, p.username) || ' · ' || e.title, ev, c.profile_id
      from public.contracts c join public.profiles p on p.id = c.profile_id
     where c.status = 'active' and c.salary > 0
       and c.profile_id in (
         select profile_id from public.results where event_id = ev and status <> 'dns'
         union
         select d.profile_id from public.crew_result_drivers d join public.crew_results r on r.id = d.crew_result_id
          where r.event_id = ev and r.status <> 'dns');

  -- задания спонсоров: по одной выплате за задание, всего не более €12 000 команде за этап
  for tm in select distinct ts.team_id from public.team_sponsors ts
             where ts.season_id = s.id and ts.team_id in (select team_id from _cars) loop
    paid := 0;
    for g in select sg.*, sp.name as sponsor_name from public.team_sponsors ts
               join public.sponsors sp on sp.id = ts.sponsor_id
               join public.sponsor_goals sg on sg.sponsor_id = sp.id
              where ts.season_id = s.id and ts.team_id = tm.team_id and (sg.race_type is null or sg.race_type = e.race_type)
              order by sg.reward desc loop
      exit when paid >= 12000;
      select exists (select 1 from _cars c where c.team_id = tm.team_id and (
        (g.kind = 'finish' and c.status = 'finished') or
        (g.kind = 'finish_top' and c.status = 'finished' and c.pos <= coalesce(g.param, 10)) or
        (g.kind = 'podium' and c.status = 'finished' and c.pos <= 3) or
        (g.kind = 'win' and c.status = 'finished' and c.pos = 1) or
        (g.kind = 'pole' and c.grid = 1) or
        (g.kind = 'clean' and c.status = 'finished' and coalesce(c.inc, 0) = 0) or
        (g.kind = 'gain' and c.status = 'finished' and c.grid is not null and c.grid - c.pos >= coalesce(g.param, 3)) or
        (g.kind = 'fastest_lap' and fast_ms is not null and c.best = fast_ms)
      )) into ok;
      if ok then
        insert into public.team_transactions(team_id, season_id, amount, kind, note, event_id)
          values (tm.team_id, s.id, least(g.reward, 12000 - paid), 'sponsor',
                  g.sponsor_name || ': ' || public.goal_label(g.kind, g.param) || ' · ' || e.title, ev);
        paid := paid + least(g.reward, 12000 - paid);
      end if;
    end loop;
  end loop;

  -- итог этапа владельцу команды
  for tm in select x.team_id, sum(x.amount) as net, t.owner_id from public.team_transactions x join public.teams t on t.id = x.team_id
             where x.event_id = ev and x.kind in ('salary','entry_fee','prize','sponsor') group by x.team_id, t.owner_id loop
    perform public.notify(tm.owner_id, 'team', 'Финансы за этап: ' || case when tm.net >= 0 then '+' else '' end || to_char(tm.net, 'FM999G999G990') || ' €',
      e.title, '/team-panel/?tab=finance');
  end loop;
end $$;

-- Инвестиции: уровень €10 000, приносит €500 с каждого этапа после покупки, не более €4 500 за этап
create or replace function public.invest_cost(lvl int) returns numeric language sql immutable as $$
  select case when lvl between 1 and 3 then 10000 end::numeric
$$;

create or replace function public.settle_investment_bonuses(ev uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e public.events; r record;
begin
  select * into e from public.events where id = ev;
  delete from public.team_transactions where event_id = ev and kind = 'bonus';
  for r in
    select x.team_id, count(*) as levels
      from public.team_transactions x
     where x.kind = 'investment' and x.season_id = e.season_id and x.created_at < e.starts_at
       and x.team_id in (select team_id from public.results where event_id = ev and status <> 'dns' and team_id is not null
                         union select team_id from public.crew_results where event_id = ev and status <> 'dns' and team_id is not null)
     group by x.team_id
  loop
    insert into public.team_transactions(team_id, season_id, amount, kind, note, event_id)
      values (r.team_id, e.season_id, least(4500, 500 * r.levels), 'bonus',
              'Доход от инвестиций: ' || r.levels || ' ур. · ' || e.title, ev);
  end loop;
end $$;

-- Зарплатный потолок: €6 000 пилоту и €12 000 команде за этап
create or replace function public.contracts_salary_cap() returns trigger
language plpgsql security definer set search_path = public as $$
declare team_sum numeric;
begin
  if new.status <> 'active' or coalesce(new.salary, 0) <= coalesce(case when tg_op = 'UPDATE' and old.status = 'active' then old.salary end, -1) then
    return new;
  end if;
  if new.salary > 6000 then raise exception 'Зарплата пилота не может превышать 6 000 € за этап'; end if;
  select coalesce(sum(salary), 0) into team_sum from public.contracts
   where team_id = new.team_id and status = 'active' and id is distinct from new.id;
  if team_sum + new.salary > 12000 then
    raise exception 'Зарплатный потолок команды 12 000 € за этап: свободно %', to_char(greatest(0, 12000 - team_sum), 'FM999G990') || ' €';
  end if;
  return new;
end $$;
drop trigger if exists contracts_salary_cap on public.contracts;
create trigger contracts_salary_cap before insert or update of salary, status on public.contracts
  for each row execute function public.contracts_salary_cap();

-- ============================================================
-- 6. Таблицы текущего и будущих сезонов по регламенту
-- ============================================================
update public.seasons set
  points_table = '{25,18,15,12,10,8,6,4,2,1}',
  points_table_endurance = '{30,24,20,16,13,11,9,7,5,3}',
  prize_table = '{20000,16000,13000,10000,8000,6000,5000,4000,3000,2000}',
  prize_table_endurance = '{40000,32000,26000,21000,16000,12000,9000,6000}',
  entry_fee = 2000
where is_active or starts_on > now();

notify pgrst, 'reload schema';
