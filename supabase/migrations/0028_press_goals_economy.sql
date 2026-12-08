-- 0028: пресс-релизы команд, цели команды на сезон, развитие экономики (инвестиции, бонусы, долги).

-- ============================================================
-- 0. Новые виды операций
-- ============================================================
alter table public.team_transactions drop constraint if exists team_transactions_kind_check;
alter table public.team_transactions add constraint team_transactions_kind_check
  check (kind in ('start','salary','entry_fee','prize','sponsor','fine','manual','investment','bonus','goal'));

alter table public.seasons add column if not exists goal_reward numeric not null default 50000;

create or replace function public.team_balance(t uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(x.amount), 0) from public.team_transactions x
    join public.seasons s on s.id = x.season_id and s.is_active where x.team_id = t
$$;

create or replace function public.can_manage_team(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from public.teams where id = t and owner_id = auth.uid())
$$;

-- ============================================================
-- 1. Пресс-релизы команд
-- ============================================================
create table if not exists public.team_press (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  title text not null check (char_length(title) between 5 and 120),
  body text not null check (char_length(body) between 30 and 4000),
  cover_url text,
  created_at timestamptz not null default now()
);
create index if not exists team_press_team on public.team_press(team_id, created_at desc);
create index if not exists team_press_created on public.team_press(created_at desc);
alter table public.team_press enable row level security;
drop policy if exists "press read" on public.team_press;
create policy "press read" on public.team_press for select using (true);
drop policy if exists "press admin" on public.team_press;
create policy "press admin" on public.team_press for delete using (public.is_admin());

create or replace function public.publish_press(t uuid, ttl text, txt text, cover text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid; last timestamptz;
begin
  if not public.can_manage_team(t) then raise exception 'Пресс-релизы публикует директор команды'; end if;
  select max(created_at) into last from public.team_press where team_id = t;
  if not public.is_admin() and last > now() - interval '6 hours' then
    raise exception 'Следующий релиз можно выпустить после %', to_char(last + interval '6 hours', 'DD.MM HH24:MI');
  end if;
  insert into public.team_press(team_id, author_id, title, body, cover_url)
    values (t, auth.uid(), trim(ttl), trim(txt), nullif(trim(coalesce(cover, '')), '')) returning team_press.id into new_id;
  return new_id;
end $$;
grant execute on function public.publish_press(uuid, text, text, text) to authenticated;

create or replace function public.team_press_discord() returns trigger
language plpgsql security definer set search_path = public as $$
declare tm public.teams; a public.profiles;
begin
  select * into tm from public.teams where id = new.team_id;
  select * into a from public.profiles where id = new.author_id;
  perform public.discord_post('news', jsonb_build_object(
    'author', 'Пресс-служба ' || tm.name,
    'author_icon', tm.logo_url,
    'title', new.title,
    'description', left(new.body, 1800) || case when char_length(new.body) > 1800 then '…' else '' end
      || E'\n\n— ' || coalesce(public.pname(a), 'пресс-служба') || ', ' || tm.name,
    'link', '/teams/view/?id=' || tm.id,
    'color', coalesce(tm.color_primary, '#dc2626'),
    'image', new.cover_url,
    'banner', case when new.cover_url is null then 'press' end));
  return null;
end $$;
drop trigger if exists team_press_discord on public.team_press;
create trigger team_press_discord after insert on public.team_press
  for each row execute function public.team_press_discord();

-- ============================================================
-- 2. Цели команды на сезон
-- ============================================================
create table if not exists public.team_goals (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  kind text not null check (kind in ('constructors_top','wins','podiums','points','avg_sr','clean_finishes','custom')),
  param numeric,
  title text,
  status text not null default 'active' check (status in ('active','achieved','failed')),
  rewarded boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists team_goals_team on public.team_goals(team_id, season_id);
alter table public.team_goals enable row level security;
drop policy if exists "goals read" on public.team_goals;
create policy "goals read" on public.team_goals for select using (true);

-- цели фиксируются, когда в сезоне опубликован первый результат
create or replace function public.goals_locked(s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.events where season_id = s and results_published_at is not null)
$$;

create or replace function public.set_team_goal(t uuid, k text, p numeric, ttl text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare s uuid; n int; new_id uuid;
begin
  if not public.can_manage_team(t) then raise exception 'Цели ставит директор команды'; end if;
  select se.id into s from public.seasons se where se.is_active;
  if s is null then raise exception 'Нет активного сезона'; end if;
  if public.goals_locked(s) and not public.is_admin() then raise exception 'Сезон уже начался, цели зафиксированы'; end if;
  select count(*) into n from public.team_goals where team_id = t and season_id = s;
  if n >= 5 then raise exception 'Не больше пяти целей на сезон'; end if;
  if k = 'custom' and coalesce(trim(ttl), '') = '' then raise exception 'Опишите цель'; end if;
  insert into public.team_goals(team_id, season_id, kind, param, title)
    values (t, s, k, p, nullif(trim(coalesce(ttl, '')), '')) returning team_goals.id into new_id;
  return new_id;
end $$;

create or replace function public.delete_team_goal(g uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.team_goals;
begin
  select * into r from public.team_goals where id = g;
  if r.id is null or not public.can_manage_team(r.team_id) then raise exception 'Нет доступа'; end if;
  if public.goals_locked(r.season_id) and not public.is_admin() then raise exception 'Сезон уже начался, цели зафиксированы'; end if;
  delete from public.team_goals where id = g;
end $$;
grant execute on function public.set_team_goal(uuid, text, numeric, text), public.delete_team_goal(uuid) to authenticated;

-- текущий прогресс каждой цели
create or replace view public.team_goal_progress with (security_invoker = true) as
with st as (
  select cs.season_id, cs.team_id, cs.total_points, cs.wins, cs.podiums,
         rank() over (partition by cs.season_id order by cs.total_points desc) as pos
    from public.constructors_standings cs
), clean as (
  select e.season_id, r.team_id, count(*) as n from public.results r join public.events e on e.id = r.event_id
   where r.status = 'finished' and r.incidents = 0 and r.team_id is not null group by 1, 2
)
select g.*,
  case g.kind
    when 'constructors_top' then st.pos
    when 'wins' then coalesce(st.wins, 0)
    when 'podiums' then coalesce(st.podiums, 0)
    when 'points' then coalesce(st.total_points, 0)
    when 'avg_sr' then (select avg_sr from public.team_safety ts where ts.team_id = g.team_id)
    when 'clean_finishes' then coalesce(clean.n, 0)
  end as current,
  case g.kind
    when 'constructors_top' then st.pos is not null and st.pos <= g.param
    when 'wins' then coalesce(st.wins, 0) >= g.param
    when 'podiums' then coalesce(st.podiums, 0) >= g.param
    when 'points' then coalesce(st.total_points, 0) >= g.param
    when 'avg_sr' then coalesce((select avg_sr from public.team_safety ts where ts.team_id = g.team_id), 0) >= g.param
    when 'clean_finishes' then coalesce(clean.n, 0) >= g.param
    else g.status = 'achieved'
  end as on_track
from public.team_goals g
left join st on st.season_id = g.season_id and st.team_id = g.team_id
left join clean on clean.season_id = g.season_id and clean.team_id = g.team_id;
grant select on public.team_goal_progress to anon, authenticated;

-- итог целей и премии за выполненные (один раз)
create or replace function public.settle_team_goals(s uuid)
returns int language plpgsql security definer set search_path = public as $$
declare g record; reward numeric; n int := 0; tm public.teams;
begin
  if auth.uid() is not null and not public.is_admin() then raise exception 'Только администратор'; end if;
  select goal_reward into reward from public.seasons where id = s;
  for g in select * from public.team_goal_progress where season_id = s and not rewarded loop
    if g.kind = 'custom' and g.status = 'active' then continue; end if;   -- особые цели отмечает администрация
    update public.team_goals set status = case when g.on_track then 'achieved' else 'failed' end, rewarded = true where id = g.id;
    if g.on_track and reward > 0 then
      insert into public.team_transactions(team_id, season_id, amount, kind, note)
        values (g.team_id, s, reward, 'goal', 'Премия лиги за выполненную цель сезона');
      n := n + 1;
    end if;
    select * into tm from public.teams where id = g.team_id;
    perform public.notify(tm.owner_id, 'team',
      case when g.on_track then 'Цель сезона выполнена' else 'Цель сезона не выполнена' end,
      coalesce(g.title, g.kind), '/team-panel/?tab=goals');
  end loop;
  return n;
end $$;
grant execute on function public.settle_team_goals(uuid) to authenticated;

create or replace function public.mark_custom_goal(g uuid, ok boolean)
returns void language plpgsql security definer set search_path = public as $$
declare r public.team_goals;
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  select * into r from public.team_goals where id = g;
  update public.team_goals set status = case when ok then 'achieved' else 'failed' end where id = g;
  if ok and not r.rewarded then
    insert into public.team_transactions(team_id, season_id, amount, kind, note)
      select r.team_id, r.season_id, goal_reward, 'goal', 'Премия лиги: ' || coalesce(r.title, 'цель сезона') from public.seasons where id = r.season_id;
  end if;
  update public.team_goals set rewarded = true where id = g;
end $$;
grant execute on function public.mark_custom_goal(uuid, boolean) to authenticated;

-- закрытие сезона подводит итоги целей само
create or replace function public.seasons_goals_close() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.is_active and not new.is_active then perform public.settle_team_goals(new.id); end if;
  return null;
end $$;
drop trigger if exists seasons_goals_close on public.seasons;
create trigger seasons_goals_close after update of is_active on public.seasons
  for each row execute function public.seasons_goals_close();

-- ============================================================
-- 3. Инвестиции: маркетинг, инженерный штаб, академия
-- ============================================================
create table if not exists public.team_investments (
  team_id uuid not null references public.teams(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  area text not null check (area in ('marketing','engineering','academy')),
  level int not null default 0 check (level between 0 and 3),
  primary key (team_id, season_id, area)
);
alter table public.team_investments enable row level security;
drop policy if exists "inv read" on public.team_investments;
create policy "inv read" on public.team_investments for select using (true);

-- цена следующего уровня; эффект: маркетинг +10% к спонсорским, инженеры +8% к призовым, академия −10% зарплат (за уровень)
create or replace function public.invest_cost(lvl int) returns numeric language sql immutable as $$
  select case lvl when 1 then 40000 when 2 then 80000 when 3 then 150000 end::numeric
$$;

create or replace function public.invest(t uuid, a text)
returns int language plpgsql security definer set search_path = public as $$
declare s uuid; cur int; cost numeric; label text;
begin
  if not public.can_manage_team(t) then raise exception 'Инвестирует директор команды'; end if;
  select id into s from public.seasons where is_active;
  if s is null then raise exception 'Нет активного сезона'; end if;
  select coalesce(level, 0) into cur from public.team_investments where team_id = t and season_id = s and area = a;
  cur := coalesce(cur, 0);
  if cur >= 3 then raise exception 'Направление уже развито до максимума'; end if;
  cost := public.invest_cost(cur + 1);
  if public.team_balance(t) < cost then raise exception 'Недостаточно средств: нужно % €', to_char(cost, 'FM999G999G990'); end if;
  label := case a when 'marketing' then 'Маркетинг' when 'engineering' then 'Инженерный штаб' else 'Академия пилотов' end;
  insert into public.team_investments(team_id, season_id, area, level) values (t, s, a, cur + 1)
    on conflict (team_id, season_id, area) do update set level = excluded.level;
  insert into public.team_transactions(team_id, season_id, amount, kind, note)
    values (t, s, -cost, 'investment', label || ': уровень ' || (cur + 1));
  return cur + 1;
end $$;
grant execute on function public.invest(uuid, text) to authenticated;

-- бонусы от инвестиций за этап (пересчёт без дублей)
create or replace function public.settle_investment_bonuses(ev uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e public.events; r record;
begin
  select * into e from public.events where id = ev;
  delete from public.team_transactions where event_id = ev and kind = 'bonus';
  for r in
    select x.team_id,
      coalesce(sum(x.amount) filter (where x.kind = 'sponsor'), 0) as sponsor,
      coalesce(sum(x.amount) filter (where x.kind = 'prize'), 0) as prize,
      coalesce(-sum(x.amount) filter (where x.kind = 'salary'), 0) as salary,
      coalesce(max(i.level) filter (where i.area = 'marketing'), 0) as mk,
      coalesce(max(i.level) filter (where i.area = 'engineering'), 0) as en,
      coalesce(max(i.level) filter (where i.area = 'academy'), 0) as ac
    from public.team_transactions x
    left join public.team_investments i on i.team_id = x.team_id and i.season_id = e.season_id
    where x.event_id = ev group by x.team_id
  loop
    if r.mk > 0 and r.sponsor > 0 then
      insert into public.team_transactions(team_id, season_id, amount, kind, note, event_id)
        values (r.team_id, e.season_id, round(r.sponsor * 0.10 * r.mk), 'bonus', 'Маркетинг: +' || (10 * r.mk) || '% к спонсорским · ' || e.title, ev);
    end if;
    if r.en > 0 and r.prize > 0 then
      insert into public.team_transactions(team_id, season_id, amount, kind, note, event_id)
        values (r.team_id, e.season_id, round(r.prize * 0.08 * r.en), 'bonus', 'Инженерный штаб: +' || (8 * r.en) || '% к призовым · ' || e.title, ev);
    end if;
    if r.ac > 0 and r.salary > 0 then
      insert into public.team_transactions(team_id, season_id, amount, kind, note, event_id)
        values (r.team_id, e.season_id, round(r.salary * 0.10 * r.ac), 'bonus', 'Академия: −' || (10 * r.ac) || '% к зарплатам · ' || e.title, ev);
    end if;
  end loop;
end $$;

create or replace function public.publish_event_results_with_recap(ev uuid, finish boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  res := public.publish_event_results(ev, finish);
  if finish then
    perform public.make_event_recap(ev);
    perform public.settle_event_money(ev);
    perform public.settle_investment_bonuses(ev);
  end if;
  return res;
end $$;

-- ============================================================
-- 4. Долги: команда в минусе не подписывает новых пилотов
-- ============================================================
create or replace function public.contracts_debt_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'active' and not public.is_admin() and public.team_balance(new.team_id) < 0 then
    raise exception 'Команда в долгах (% €). Пока бюджет в минусе, новые контракты не подписываются',
      to_char(public.team_balance(new.team_id), 'FM999G999G990');
  end if;
  return new;
end $$;
drop trigger if exists contracts_debt_guard on public.contracts;
create trigger contracts_debt_guard before insert on public.contracts
  for each row execute function public.contracts_debt_guard();

-- ============================================================
-- 5. Финансовая таблица лиги
-- ============================================================
create or replace view public.league_finances with (security_invoker = true) as
select t.id as team_id, t.name, t.slug, t.color_primary, t.logo_url,
  coalesce(b.balance, 0) as balance, coalesce(b.income, 0) as income, coalesce(b.spent, 0) as spent,
  coalesce((select sum(level) from public.team_investments i where i.team_id = t.id and i.season_id = s.id), 0)::int as invest_levels,
  (select count(*) from public.team_sponsors ts where ts.team_id = t.id and ts.season_id = s.id)::int as sponsors
from public.teams t
cross join (select id from public.seasons where is_active limit 1) s
left join public.team_balances b on b.team_id = t.id and b.season_id = s.id
where t.status = 'active';
grant select on public.league_finances to anon, authenticated;

-- журнал знает новые таблицы
do $$
declare t text;
begin
  foreach t in array array['team_press','team_goals','team_investments'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row()', t || '_audit', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
