-- 0042: правила лиги в базе, защита протоколов, ночные задачи, сводка недели, статистика.
-- Запускать после 0040 и 0041. Все числа по умолчанию совпадают с регламентом 1.2,
-- так что сразу после запуска ничего не меняется: правила правятся в админке, вкладка «Правила лиги».

-- ============================================================
-- 1. Правила сезона
-- ============================================================
-- Числа регламента хранятся в сезоне. Пустое значение означает «как в регламенте».
alter table public.seasons add column if not exists rules jsonb not null default '{}'::jsonb;
alter table public.seasons drop constraint if exists seasons_rules_object;
alter table public.seasons add constraint seasons_rules_object check (jsonb_typeof(rules) = 'object');

-- правило конкретного сезона
create or replace function public.rule_s(s uuid, k text, def numeric) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select case when jsonb_typeof(rules -> k) = 'number' then (rules ->> k)::numeric end
                     from public.seasons where id = s), def)
$$;

-- правило активного сезона
create or replace function public.rule(k text, def numeric) returns numeric
language sql stable security definer set search_path = public as $$
  select public.rule_s((select id from public.seasons where is_active order by starts_on desc nulls last limit 1), k, def)
$$;

-- ---------- Safety Rating ----------
create or replace function public.calc_sr_delta(st text, inc int, clean boolean default true, endurance boolean default false)
returns numeric language sql stable as $$
  select round((case when st = 'finished' then
      case when clean and coalesce(inc, 0) = 0
           then case when endurance then public.rule('sr_clean_endurance', 0.25) else public.rule('sr_clean_sprint', 0.15) end
           else public.rule('sr_finish_violation', 0.05) end
    else 0 end
    - public.rule('sr_incident', 0.05) * coalesce(inc, 0))::numeric, 2);
$$;

create or replace function public.sr_category_value(c text) returns numeric language sql stable as $$
  select -(case c when 'minor' then public.rule('sr_minor', 0.05) when 'own_error' then public.rule('sr_minor', 0.05)
                  when 'collision' then public.rule('sr_collision', 0.15) when 'serious' then public.rule('sr_serious', 0.30)
                  when 'ramming' then public.rule('sr_ramming', 1.00) else 0 end)::numeric
$$;

-- ---------- Инвестиции ----------
create or replace function public.invest_cost(lvl int) returns numeric language sql stable as $$
  select case when lvl between 1 and 3 then public.rule('invest_cost', 10000) end::numeric
$$;

-- ---------- Зарплатный потолок ----------
create or replace function public.contracts_salary_cap() returns trigger
language plpgsql security definer set search_path = public as $$
declare team_sum numeric; cap_d numeric := public.rule('salary_cap_driver', 6000); cap_t numeric := public.rule('salary_cap_team', 12000);
begin
  if new.status <> 'active' or coalesce(new.salary, 0) <= coalesce(case when tg_op = 'UPDATE' and old.status = 'active' then old.salary end, -1) then
    return new;
  end if;
  if new.salary > cap_d then
    raise exception 'Зарплата пилота не может превышать % € за этап', to_char(cap_d, 'FM999G999G990');
  end if;
  select coalesce(sum(salary), 0) into team_sum from public.contracts
   where team_id = new.team_id and status = 'active' and id is distinct from new.id;
  if team_sum + new.salary > cap_t then
    raise exception 'Зарплатный потолок команды % € за этап: свободно %', to_char(cap_t, 'FM999G999G990'),
      to_char(greatest(0, cap_t - team_sum), 'FM999G999G990') || ' €';
  end if;
  return new;
end $$;

-- ---------- Размер команды по умолчанию для новых команд ----------
create or replace function public.teams_default_size() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.rule('team_max_drivers', 0) > 0 then new.max_drivers := public.rule('team_max_drivers', 0)::int; end if;
  return new;
end $$;
drop trigger if exists teams_default_size on public.teams;
create trigger teams_default_size before insert on public.teams for each row execute function public.teams_default_size();

-- Применить размер команды ко всем командам (кнопка в админке)
create or replace function public.apply_team_size()
returns int language plpgsql security definer set search_path = public as $$
declare n int; m int := public.rule('team_max_drivers', 0)::int;
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  if m <= 0 then raise exception 'Размер команды в правилах не задан'; end if;
  update public.teams set max_drivers = m where max_drivers is distinct from m;
  get diagnostics n = row_count;
  return n;
end $$;

-- ============================================================
-- 2. Расчёты этапа читают правила сезона (тексты функций из 0040, числа заменены правилами)
-- ============================================================
create or replace function public.recalc_event_points(ev uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e public.events; tbl int[]; w int; complete boolean;
begin
  if not (public.is_race_director() or public.is_staff()) then raise exception 'Только директор гонки или стюард'; end if;
  select * into e from public.events where id = ev;
  if e is null then raise exception 'Этап не найден'; end if;

  if e.race_type = 'sprint' then
    select points_table into tbl from public.seasons where id = e.season_id;
    -- классифицирована машина, проехавшая не менее classify_pct (90%) кругов победителя (округление вниз)
    select max(laps) into w from public.results where event_id = ev and status = 'finished';
    update public.results set classified = case
        when status in ('dns','dsq') then false
        when w is null or laps is null then status = 'finished'
        else laps >= floor(public.rule_s(e.season_id, 'classify_pct', 90) / 100.0 * w) end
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
         coalesce(sum(points) filter (where race_type = 'sprint' and rn <= public.rule_s(season_id, 'cup_best_cars', 2)), 0)    as sprint_points,
         coalesce(sum(points) filter (where race_type = 'endurance' and rn <= public.rule_s(season_id, 'cup_best_cars', 2)), 0) as endurance_points,
         coalesce(sum(points) filter (where rn <= public.rule_s(season_id, 'cup_best_cars', 2)), 0)                             as total_points,
         count(*) filter (where finish_position = 1)                                 as wins,
         count(*) filter (where finish_position between 1 and 3)                     as podiums
    from pts group by season_id, team_id;
grant select on public.constructors_standings to anon, authenticated;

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
  update _elo a set delta = case when k < 2 then 0 else public.rule_s(e.season_id, 'elo_k', 32) / (k - 1) * coalesce((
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
     where rn <= public.rule_s(s.id, 'prize_best_cars', 2) and coalesce(prize, 0) > 0;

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

  -- задания спонсоров: по одной выплате за задание, всего не более sponsor_cap (€12 000) команде за этап
  for tm in select distinct ts.team_id from public.team_sponsors ts
             where ts.season_id = s.id and ts.team_id in (select team_id from _cars) loop
    paid := 0;
    for g in select sg.*, sp.name as sponsor_name from public.team_sponsors ts
               join public.sponsors sp on sp.id = ts.sponsor_id
               join public.sponsor_goals sg on sg.sponsor_id = sp.id
              where ts.season_id = s.id and ts.team_id = tm.team_id and (sg.race_type is null or sg.race_type = e.race_type)
              order by sg.reward desc loop
      exit when paid >= public.rule_s(s.id, 'sponsor_cap', 12000);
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
          values (tm.team_id, s.id, least(g.reward, public.rule_s(s.id, 'sponsor_cap', 12000) - paid), 'sponsor',
                  g.sponsor_name || ': ' || public.goal_label(g.kind, g.param) || ' · ' || e.title, ev);
        paid := paid + least(g.reward, public.rule_s(s.id, 'sponsor_cap', 12000) - paid);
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
      values (r.team_id, e.season_id, least(public.rule_s(e.season_id, 'invest_bonus_cap', 4500), public.rule_s(e.season_id, 'invest_bonus', 500) * r.levels), 'bonus',
              'Доход от инвестиций: ' || r.levels || ' ур. · ' || e.title, ev);
  end loop;
end $$;

-- ============================================================
-- 3. Защита протоколов
-- ============================================================
-- Закрытый протокол этапа нельзя изменить: ни результаты, ни квалификацию, ни экипажи.
-- Открыть его снова может только администратор.
alter table public.events add column if not exists results_locked_at timestamptz;

create or replace function public.results_lock_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev uuid; t text;
begin
  if tg_table_name = 'crew_result_drivers' then
    select event_id into ev from public.crew_results where id = coalesce(new.crew_result_id, old.crew_result_id);
  elsif tg_op = 'DELETE' then
    ev := old.event_id;
  else
    ev := new.event_id;
  end if;
  select title into t from public.events where id = ev and results_locked_at is not null;
  if t is not null then
    raise exception 'Протокол этапа «%» закрыт. Чтобы его изменить, администратор должен открыть протокол заново', t;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['results','qualifying','crew_results','crew_result_drivers'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists %I on public.%I', t || '_lock', t);
      execute format('create trigger %I before insert or update or delete on public.%I for each row execute function public.results_lock_guard()', t || '_lock', t);
    end if;
  end loop;
end $$;

-- Закрыть или открыть протокол этапа
create or replace function public.set_results_lock(ev uuid, locked boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  update public.events set results_locked_at = case when locked then now() end where id = ev;
  if not found then raise exception 'Этап не найден'; end if;
end $$;

-- ============================================================
-- 4. Журнал действий: результаты, квалификация, экипажи и деньги
-- ============================================================
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  diff jsonb := '{}'::jsonb; k text;
  skip text[] := array['updated_at','created_at','discord_synced_at','avatar_url','sr_delta','rating_delta',
                       'open_posted','close_posted','dotd_awarded','search','last_seen_at','expiry_warned_at','reminded_at'];
  sys boolean := auth.uid() is null or coalesce(current_setting('imf.system', true), '') = 'on';
  lbl text;
begin
  -- пересчёты при публикации этапа и начисления денег делает сайт сам: в журнал идут только ручные правки
  if sys and tg_table_name in ('results','qualifying','crew_results','crew_result_drivers','team_transactions') then return null; end if;
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if not (k = any(skip)) and (o -> k) is distinct from (n -> k) then
        diff := diff || jsonb_build_object(k, jsonb_build_array(o -> k, n -> k));
      end if;
    end loop;
    if diff = '{}'::jsonb then return null; end if;
    -- SR и рейтинг по итогам этапа пишутся в историю SR, журнал ими не засоряем
    if tg_table_name = 'profiles' and (diff - 'safety_rating' - 'rating') = '{}'::jsonb and sys then return null; end if;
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
    when 'results' then (select public.pname(p) from public.profiles p where p.id = (r->>'profile_id')::uuid)
                          || ' · ' || coalesce((select title from public.events where id = (r->>'event_id')::uuid), '')
    when 'qualifying' then (select public.pname(p) from public.profiles p where p.id = (r->>'profile_id')::uuid)
                          || ' · ' || coalesce((select title from public.events where id = (r->>'event_id')::uuid), '')
    when 'crew_results' then coalesce((select name from public.crews where id = (r->>'crew_id')::uuid), 'Экипаж')
                          || ' · ' || coalesce((select title from public.events where id = (r->>'event_id')::uuid), '')
    when 'team_transactions' then coalesce((select name from public.teams where id = (r->>'team_id')::uuid), '')
                          || ' · ' || coalesce(r->>'note', '')
    else coalesce(r->>'title', r->>'name', r->>'id')
  end;

  insert into public.admin_log(actor_id, action, target, entity, label, details)
  values (auth.uid(), lower(tg_op), r->>'id', tg_table_name, left(lbl, 200),
          jsonb_strip_nulls(jsonb_build_object(
            'diff', case when tg_op = 'UPDATE' then diff end,
            'row', case when tg_op <> 'UPDATE' then r - 'past_results' - 'personality' - 'body' end,
            'system', case when sys then true end)));
  return null;
exception when others then
  raise warning 'audit %: %', tg_table_name, sqlerrm;   -- журнал никогда не ломает основное действие
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['results','qualifying','crew_results','team_transactions','crews','team_sponsors'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
      execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row()', t || '_audit', t);
    end if;
  end loop;
end $$;

-- ============================================================
-- 5. Контракты: предупреждение об окончании и уведомление об изменении
-- ============================================================
alter table public.contracts add column if not exists expiry_warned_at timestamptz;

create or replace function public.contracts_changed_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare tm public.teams; parts text[] := '{}';
begin
  if not (old.status = 'active' and new.status = 'active') then return null; end if;
  if new.role is distinct from old.role then parts := parts || ('роль: ' || new.role); end if;
  if new.salary is distinct from old.salary then parts := parts || ('зарплата: ' || to_char(new.salary, 'FM999G999G990') || ' € за этап'); end if;
  if new.ends_at is distinct from old.ends_at then
    parts := parts || ('срок: ' || coalesce('до ' || to_char(new.ends_at at time zone 'Europe/Moscow', 'DD.MM.YYYY'), 'бессрочный'));
  end if;
  if new.can_leave is distinct from old.can_leave then
    parts := parts || case when new.can_leave then 'уйти можно в любой момент' else 'уход только с согласия команды' end;
  end if;
  if cardinality(parts) = 0 then return null; end if;
  select * into tm from public.teams where id = new.team_id;
  perform public.notify(new.profile_id, 'team', 'Контракт с ' || tm.name || ' изменён',
    'Новые условия: ' || array_to_string(parts, ', ') || '.', '/settings/');
  return null;
end $$;
drop trigger if exists contracts_changed_notify on public.contracts;
create trigger contracts_changed_notify after update of role, salary, ends_at, can_leave on public.contracts
  for each row execute function public.contracts_changed_notify();

-- ============================================================
-- 6. Ночные задачи
-- ============================================================
create or replace function public.nightly_tick()
returns void language plpgsql security definer set search_path = public as $$
declare c record; warn int := public.rule('contract_warn_days', 3)::int; lock_days int := public.rule('results_lock_days', 7)::int;
begin
  perform set_config('imf.system', 'on', true);

  -- предупредить пилота и директора, что контракт скоро закончится
  if warn > 0 then
    for c in
      select k.id, k.profile_id, k.ends_at, t.name as team, t.owner_id, public.pname(p) as pilot
        from public.contracts k join public.teams t on t.id = k.team_id join public.profiles p on p.id = k.profile_id
       where k.status = 'active' and k.ends_at is not null and k.expiry_warned_at is null
         and k.ends_at > now() and k.ends_at <= now() + make_interval(days => warn)
    loop
      perform public.notify(c.profile_id, 'team', 'Контракт с ' || c.team || ' скоро закончится',
        'Срок истекает ' || to_char(c.ends_at at time zone 'Europe/Moscow', 'DD.MM.YYYY') || '. Обсудите продление с директором команды.', '/settings/');
      if c.owner_id is distinct from c.profile_id then
        perform public.notify(c.owner_id, 'team', 'Контракт пилота ' || c.pilot || ' скоро закончится',
          'Срок истекает ' || to_char(c.ends_at at time zone 'Europe/Moscow', 'DD.MM.YYYY') || '. Продлить его можно в панели команды.', '/team-panel/?tab=roster');
      end if;
      update public.contracts set expiry_warned_at = now() where id = c.id;
    end loop;
  end if;

  -- закрыть истёкшие контракты и сообщить об этом
  for c in
    select k.id, k.profile_id, t.name as team, t.owner_id, public.pname(p) as pilot
      from public.contracts k join public.teams t on t.id = k.team_id join public.profiles p on p.id = k.profile_id
     where k.status = 'active' and k.ends_at is not null and k.ends_at <= now()
  loop
    update public.contracts set status = 'ended', ended_at = now(), ended_reason = 'expired' where id = c.id and status = 'active';
    perform public.notify(c.profile_id, 'team', 'Контракт с ' || c.team || ' завершён',
      'Срок контракта истёк. Теперь вы свободный агент и можете принимать предложения других команд.', '/settings/');
    if c.owner_id is distinct from c.profile_id then
      perform public.notify(c.owner_id, 'team', 'Контракт пилота ' || c.pilot || ' завершён',
        'Срок контракта истёк, пилот покинул состав.', '/team-panel/?tab=roster');
    end if;
  end loop;

  -- закрыть протоколы этапов, по которым прошёл срок протестов и нет открытых протестов
  if lock_days > 0 then
    update public.events e set results_locked_at = now()
     where e.status = 'finished' and e.results_locked_at is null
       and e.results_published_at is not null and e.results_published_at <= now() - make_interval(days => lock_days)
       and not exists (select 1 from public.protests pr where pr.event_id = e.id and pr.status in ('open','reviewing'));
  end if;
end $$;
revoke execute on function public.nightly_tick() from public, anon, authenticated;

-- ============================================================
-- 7. Сводка недели в Discord
-- ============================================================
create or replace function public.weekly_digest()
returns void language plpgsql security definer set search_path = public as $$
declare s uuid; races text; moves text; pens int; top text; body text := '';
begin
  if public.rule('weekly_digest', 1) = 0 then return; end if;
  select id into s from public.seasons where is_active order by starts_on desc nulls last limit 1;

  select string_agg('Этап ' || e.round || ', ' || e.title || coalesce(': победа ' || w.name, ''), E'\n' order by e.starts_at) into races
    from public.events e
    left join lateral (
      select public.pname(p) as name from public.results r join public.profiles p on p.id = r.profile_id
       where r.event_id = e.id and r.finish_position = 1 and r.status = 'finished'
      union all
      select c.name from public.crew_results cr join public.crews c on c.id = cr.crew_id
       where cr.event_id = e.id and cr.finish_position = 1 and cr.status = 'finished'
      limit 1) w on true
   where e.status = 'finished' and e.starts_at > now() - interval '7 days';

  select string_agg(line, E'\n') into moves from (
    select public.pname(p) || ' подписал контракт с ' || t.name as line
      from public.contracts k join public.profiles p on p.id = k.profile_id join public.teams t on t.id = k.team_id
     where k.starts_at > now() - interval '7 days'
    union all
    select public.pname(p) || ' покинул ' || t.name
      from public.contracts k join public.profiles p on p.id = k.profile_id join public.teams t on t.id = k.team_id
     where k.status = 'ended' and k.ended_at > now() - interval '7 days'
    limit 12) x;

  select count(*) into pens from public.penalties where created_at > now() - interval '7 days';

  select string_agg(t.n || '. ' || public.pname(p) || ', ' || to_char(t.pts, 'FM9990.##') || ' очк.', E'\n' order by t.n) into top
    from (select dp.profile_id, sum(dp.points) as pts, row_number() over (order by sum(dp.points) desc) as n
            from public.driver_points dp where dp.season_id = s
           group by dp.profile_id having sum(dp.points) > 0
           order by sum(dp.points) desc limit 3) t
    join public.profiles p on p.id = t.profile_id;

  if races is null and moves is null and pens = 0 then return; end if;
  if races is not null then body := body || E'Гонки недели\n' || races || E'\n\n'; end if;
  if moves is not null then body := body || E'Трансферы\n' || moves || E'\n\n'; end if;
  if pens > 0 then body := body || 'Стюарды вынесли решений: ' || pens || E'.\n\n'; end if;
  if top is not null then body := body || E'Лидеры чемпионата\n' || top; end if;

  perform public.discord_post('news', jsonb_build_object(
    'title', 'Неделя в IMF',
    'description', trim(body),
    'link', '/', 'color', '#dc2626'));
end $$;
revoke execute on function public.weekly_digest() from public, anon, authenticated;

-- расписание: ночью в 04:00 МСК, сводка по понедельникам в 12:00 МСК
do $$
begin
  perform cron.unschedule('imf-nightly') where exists (select 1 from cron.job where jobname = 'imf-nightly');
  perform cron.schedule('imf-nightly', '0 1 * * *', 'select public.nightly_tick()');
  perform cron.unschedule('imf-weekly-digest') where exists (select 1 from cron.job where jobname = 'imf-weekly-digest');
  perform cron.schedule('imf-weekly-digest', '0 9 * * 1', 'select public.weekly_digest()');
end $$;

-- ============================================================
-- 8. Статистика
-- ============================================================
-- Рекорд круга каждой трассы
create or replace view public.track_records with (security_invoker = true) as
  select distinct on (e.track_id) e.track_id, r.best_lap_ms, r.profile_id, r.event_id, e.season_id, e.starts_at
    from public.results r join public.events e on e.id = r.event_id
   where r.best_lap_ms is not null and r.best_lap_ms > 0 and r.status <> 'dns' and e.track_id is not null
   order by e.track_id, r.best_lap_ms asc, e.starts_at asc;
grant select on public.track_records to anon, authenticated;

-- Очки пилота по этапам с накопительным итогом
create or replace view public.driver_points_progress with (security_invoker = true) as
  select dp.season_id, dp.profile_id, dp.event_id, e.round, e.starts_at, dp.points,
         sum(dp.points) over (partition by dp.season_id, dp.profile_id order by e.starts_at, e.round
                              rows between unbounded preceding and current row) as total
    from public.driver_points dp join public.events e on e.id = dp.event_id;
grant select on public.driver_points_progress to anon, authenticated;

