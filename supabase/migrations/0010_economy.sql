-- ЭТАП 10: экономика команд — бюджет, зарплаты, взносы, призовые, спонсоры, денежные штрафы.
-- Запускать после 0009. Все суммы в евро.

-- ============================================================
-- 1. Настройки сезона
-- ============================================================
alter table public.seasons
  add column if not exists start_budget numeric not null default 100000,
  add column if not exists entry_fee numeric not null default 2000,          -- за каждую машину на старте
  add column if not exists prize_table numeric[] not null default '{20000,15000,12000,10000,8000,6000,5000,4000,3000,2000}',
  add column if not exists prize_table_endurance numeric[] not null default '{40000,30000,24000,18000,14000,10000,8000,6000}',
  add column if not exists max_sponsors int not null default 2;

-- Зарплата пилота за каждый этап, на котором он стартовал
alter table public.contracts add column if not exists salary numeric not null default 0 check (salary >= 0);

-- ============================================================
-- 2. Операции (журнал). Баланс = сумма операций команды за сезон.
-- ============================================================
create table if not exists public.team_transactions (
  id bigint generated always as identity primary key,
  team_id uuid not null references public.teams(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  amount numeric not null,                       -- + доход, − расход
  kind text not null check (kind in ('start','salary','entry_fee','prize','sponsor','fine','manual')),
  note text,
  event_id uuid references public.events(id) on delete cascade,
  penalty_id bigint references public.penalties(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists team_tx_team on public.team_transactions(team_id, season_id, created_at desc);
create unique index if not exists team_tx_one_start on public.team_transactions(team_id, season_id) where kind = 'start';

alter table public.team_transactions enable row level security;
drop policy if exists "tx read" on public.team_transactions;
create policy "tx read" on public.team_transactions for select using (true);   -- бюджеты открыты всем
drop policy if exists "tx admin" on public.team_transactions;
create policy "tx admin" on public.team_transactions for all using (public.is_admin()) with check (public.is_admin());

create or replace view public.team_balances with (security_invoker = true) as
  select t.team_id, t.season_id,
         sum(t.amount) as balance,
         coalesce(sum(t.amount) filter (where t.amount > 0 and t.kind <> 'start'), 0) as income,
         coalesce(-sum(t.amount) filter (where t.amount < 0), 0) as spent
    from public.team_transactions t group by t.team_id, t.season_id;
grant select on public.team_balances to anon, authenticated;

-- Стартовый бюджет: всем активным командам в сезоне (повторно не начисляется)
create or replace function public.grant_start_budgets(s uuid)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  insert into public.team_transactions(team_id, season_id, amount, kind, note)
    select t.id, s, se.start_budget, 'start', 'Стартовый бюджет сезона'
      from public.teams t, public.seasons se
     where se.id = s and t.status = 'active'
  on conflict (team_id, season_id) where kind = 'start' do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Новая команда в активном сезоне сразу получает бюджет
create or replace function public.team_start_budget() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.team_transactions(team_id, season_id, amount, kind, note)
    select new.id, s.id, s.start_budget, 'start', 'Стартовый бюджет сезона' from public.seasons s where s.is_active
  on conflict (team_id, season_id) where kind = 'start' do nothing;
  return null;
end $$;
drop trigger if exists teams_start_budget on public.teams;
create trigger teams_start_budget after insert on public.teams for each row execute function public.team_start_budget();

-- Ручная операция админа
create or replace function public.admin_adjust_balance(t uuid, amount numeric, note text)
returns void language plpgsql security definer set search_path = public as $$
declare s uuid;
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  if coalesce(trim(note), '') = '' then raise exception 'Укажите причину'; end if;
  select id into s from public.seasons where is_active limit 1;
  if s is null then raise exception 'Нет активного сезона'; end if;
  insert into public.team_transactions(team_id, season_id, amount, kind, note, created_by) values (t, s, amount, 'manual', trim(note), auth.uid());
end $$;

-- Зарплата в контракте: владелец команды или админ
create or replace function public.set_contract_salary(c_id bigint, s numeric)
returns void language plpgsql security definer set search_path = public as $$
declare c public.contracts;
begin
  select * into c from public.contracts where id = c_id;
  if c is null or not public.can_manage_team(c.team_id) then raise exception 'Только владелец команды'; end if;
  if s < 0 or s > 1000000 then raise exception 'Недопустимая сумма'; end if;
  update public.contracts set salary = s where id = c_id;
end $$;

-- ============================================================
-- 3. Спонсоры и их задания
-- ============================================================
create table if not exists public.sponsors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  logo_url text,
  description text,
  color text not null default '#ffffff',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Задание: если хотя бы один пилот/экипаж команды выполнил его на этапе — команде платят reward.
--   finish_top (param = N), podium, win, pole, clean (финиш без инцидентов), finish, gain (отыграть ≥ param позиций), fastest_lap
create table if not exists public.sponsor_goals (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.sponsors(id) on delete cascade,
  kind text not null check (kind in ('finish_top','podium','win','pole','clean','finish','gain','fastest_lap')),
  param int,
  reward numeric not null check (reward > 0),
  race_type text check (race_type in ('sprint','endurance'))  -- null = любые
);

create table if not exists public.team_sponsors (
  team_id uuid not null references public.teams(id) on delete cascade,
  sponsor_id uuid not null references public.sponsors(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  signed_at timestamptz not null default now(),
  primary key (team_id, sponsor_id, season_id)
);

alter table public.sponsors enable row level security;
alter table public.sponsor_goals enable row level security;
alter table public.team_sponsors enable row level security;
do $$ declare t text; begin
  foreach t in array array['sponsors','sponsor_goals','team_sponsors'] loop
    execute format('drop policy if exists "%s read" on public.%I', t, t);
    execute format('create policy "%s read" on public.%I for select using (true)', t, t);
    execute format('drop policy if exists "%s admin" on public.%I', t, t);
    execute format('create policy "%s admin" on public.%I for all using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

create or replace function public.sign_sponsor(t uuid, sp uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s public.seasons; n int;
begin
  if not public.can_manage_team(t) then raise exception 'Только владелец команды'; end if;
  select * into s from public.seasons where is_active limit 1;
  if s is null then raise exception 'Нет активного сезона'; end if;
  if not exists (select 1 from public.sponsors where id = sp and is_active) then raise exception 'Спонсор недоступен'; end if;
  select count(*) into n from public.team_sponsors where team_id = t and season_id = s.id;
  if n >= s.max_sponsors then raise exception 'Не больше % спонсоров за сезон', s.max_sponsors; end if;
  insert into public.team_sponsors(team_id, sponsor_id, season_id) values (t, sp, s.id) on conflict do nothing;
end $$;

-- Расторгнуть можно только пока спонсор ничего не выплатил
create or replace function public.drop_sponsor(t uuid, sp uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s uuid;
begin
  if not public.can_manage_team(t) then raise exception 'Только владелец команды'; end if;
  select id into s from public.seasons where is_active limit 1;
  if exists (select 1 from public.team_transactions x where x.team_id = t and x.season_id = s and x.kind = 'sponsor'
               and x.note like (select name from public.sponsors where id = sp) || ':%') then
    raise exception 'Спонсор уже платил — контракт действует до конца сезона';
  end if;
  delete from public.team_sponsors where team_id = t and sponsor_id = sp and season_id = s;
end $$;

-- ============================================================
-- 4. Денежный штраф (стюарды): kind = 'fine', value = евро, списывается с команды пилота
-- ============================================================
alter table public.penalties drop constraint if exists penalties_kind_check;
alter table public.penalties add constraint penalties_kind_check check (kind in ('warning','time','points','sr','dsq','ban','fine'));

create or replace function public.penalty_fine() returns trigger
language plpgsql security definer set search_path = public as $$
declare tm uuid; s uuid;
begin
  if new.kind <> 'fine' or coalesce(new.value, 0) <= 0 then return null; end if;
  select season_id into s from public.events where id = new.event_id;
  select coalesce((select team_id from public.results where event_id = new.event_id and profile_id = new.profile_id),
                  (select team_id from public.profiles where id = new.profile_id)) into tm;
  if tm is null or s is null then return null; end if;
  insert into public.team_transactions(team_id, season_id, amount, kind, note, event_id, penalty_id, profile_id, created_by)
    values (tm, s, -new.value, 'fine', 'Штраф: ' || new.reason, new.event_id, new.id, new.profile_id, auth.uid());
  return null;
end $$;
drop trigger if exists penalties_fine on public.penalties;
create trigger penalties_fine after insert on public.penalties for each row execute function public.penalty_fine();

-- ============================================================
-- 5. Расчёт денег за этап (при публикации результатов; повторно — пересчёт без дублей)
-- ============================================================
create or replace function public.settle_event_money(ev uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e public.events; s public.seasons; tm record; g record; ok boolean; fast_ms bigint; total numeric;
begin
  select * into e from public.events where id = ev;
  select * into s from public.seasons where id = e.season_id;
  delete from public.team_transactions where event_id = ev and kind in ('salary','entry_fee','prize','sponsor');

  -- «машины» этапа: в спринте пилот, в выносливости экипаж
  create temp table if not exists _cars (team_id uuid, profile_id uuid, status text, pos int, grid int, inc int, best bigint) on commit drop;
  truncate _cars;
  if e.race_type = 'sprint' then
    insert into _cars select team_id, profile_id, status, finish_position, grid_position, incidents, best_lap_ms
      from public.results where event_id = ev and team_id is not null;
  else
    insert into _cars select team_id, null, status, finish_position, grid_position, 0, best_lap_ms
      from public.crew_results where event_id = ev and team_id is not null;
  end if;
  select min(best) into fast_ms from _cars;

  -- взносы за стартовавшие машины
  insert into public.team_transactions(team_id, season_id, amount, kind, note, event_id, profile_id)
    select team_id, s.id, -s.entry_fee, 'entry_fee', 'Взнос за старт: ' || e.title, ev, profile_id
      from _cars where status <> 'dns' and s.entry_fee > 0;

  -- призовые за места
  insert into public.team_transactions(team_id, season_id, amount, kind, note, event_id, profile_id)
    select team_id, s.id,
           (case when e.race_type = 'sprint' then s.prize_table else s.prize_table_endurance end)[pos],
           'prize', 'Призовые P' || pos || ': ' || e.title, ev, profile_id
      from _cars
     where status = 'finished' and pos is not null
       and (case when e.race_type = 'sprint' then s.prize_table else s.prize_table_endurance end)[pos] is not null;

  -- зарплаты стартовавшим пилотам с действующим контрактом
  insert into public.team_transactions(team_id, season_id, amount, kind, note, event_id, profile_id)
    select c.team_id, s.id, -c.salary, 'salary', 'Зарплата: ' || coalesce(p.display_name, p.username) || ' · ' || e.title, ev, c.profile_id
      from public.contracts c join public.profiles p on p.id = c.profile_id
     where c.status = 'active' and c.salary > 0
       and c.profile_id in (
         select profile_id from public.results where event_id = ev and status <> 'dns'
         union
         select d.profile_id from public.crew_result_drivers d join public.crew_results r on r.id = d.crew_result_id
          where r.event_id = ev and r.status <> 'dns');

  -- задания спонсоров: по одной выплате за задание на этапе
  for tm in select ts.team_id, sp.id as sponsor_id, sp.name from public.team_sponsors ts join public.sponsors sp on sp.id = ts.sponsor_id
             where ts.season_id = s.id and ts.team_id in (select team_id from _cars) loop
    for g in select * from public.sponsor_goals where sponsor_id = tm.sponsor_id and (race_type is null or race_type = e.race_type) loop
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
          values (tm.team_id, s.id, g.reward, 'sponsor', tm.name || ': ' || public.goal_label(g.kind, g.param) || ' · ' || e.title, ev);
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

create or replace function public.goal_label(k text, p int) returns text language sql immutable as $$
  select case k when 'finish' then 'финиш' when 'finish_top' then 'финиш в топ-' || coalesce(p, 10)
    when 'podium' then 'подиум' when 'win' then 'победа' when 'pole' then 'поул'
    when 'clean' then 'чистая гонка' when 'gain' then 'отыграть ' || coalesce(p, 3) || '+ позиций'
    when 'fastest_lap' then 'лучший круг' else k end;
$$;

-- Публикация результатов теперь ещё и считает деньги
create or replace function public.publish_event_results_with_recap(ev uuid, finish boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  res := public.publish_event_results(ev, finish);
  if finish then
    perform public.make_event_recap(ev);
    perform public.settle_event_money(ev);
  end if;
  return res;
end $$;

-- ============================================================
-- 6. Стартовые данные
-- ============================================================
-- Бюджет командам активного сезона
insert into public.team_transactions(team_id, season_id, amount, kind, note)
  select t.id, s.id, s.start_budget, 'start', 'Стартовый бюджет сезона'
    from public.teams t, public.seasons s where s.is_active and t.status = 'active'
on conflict (team_id, season_id) where kind = 'start' do nothing;

-- Вымышленные спонсоры для примера (переименуйте или замените в админке)
do $$
declare a uuid; b uuid; c uuid; d uuid; f uuid;
begin
  if exists (select 1 from public.sponsors) then return; end if;
  insert into public.sponsors(name, description, color) values ('Apex Energy', 'Энергетик для тех, кто гоняется на грани', '#22c55e') returning id into a;
  insert into public.sponsors(name, description, color) values ('Northline Tyres', 'Шины, которые держат до финиша', '#eab308') returning id into b;
  insert into public.sponsors(name, description, color) values ('Velocity Watches', 'Платит за скорость и поулы', '#3b82f6') returning id into c;
  insert into public.sponsors(name, description, color) values ('Clean Lap Insurance', 'Страховая, которая любит чистые гонки', '#06b6d4') returning id into d;
  insert into public.sponsors(name, description, color) values ('Redline Motor Oil', 'Для команд, которые рвутся вперёд', '#ef4444') returning id into f;
  insert into public.sponsor_goals(sponsor_id, kind, param, reward) values
    (a, 'finish_top', 5, 6000), (a, 'podium', null, 8000),
    (b, 'finish', null, 3000), (b, 'clean', null, 4000),
    (c, 'pole', null, 7000), (c, 'fastest_lap', null, 5000),
    (d, 'clean', null, 6000), (d, 'finish_top', 10, 3000),
    (f, 'gain', 3, 5000), (f, 'win', null, 12000);
end $$;

-- Раздел регламента об экономике
insert into public.rule_sections(num, title, body)
select coalesce(max(num), 0) + 1, 'Экономика команд', $r$
10.1. В начале сезона каждая команда получает стартовый бюджет. Бюджеты, доходы и расходы всех команд открыты — их видно на странице команды.
{{economy}}

10.2. **Расходы команды:**
- взнос за каждую машину, вышедшую на старт этапа;
- зарплаты пилотов — сумма из контракта, за каждый этап, на котором пилот стартовал;
- денежные штрафы стюардов — списываются с команды наказанного пилота.

10.3. **Доходы команды:**
- призовые за места своих пилотов и экипажей;
- выплаты спонсоров за выполненные задания.

10.4. Владелец команды выбирает спонсоров в кабинете команды (вкладка «Финансы»). Если хотя бы один пилот или экипаж команды выполнил задание спонсора на этапе — команда получает выплату. Расторгнуть контракт со спонсором можно, только пока он ничего не выплатил.

10.5. Все начисления происходят автоматически после публикации результатов. Если результаты исправлены — деньги пересчитываются.

10.6. Бюджет может уйти в минус. Что делать с командой в минусе, решает администрация.
$r$
from public.rule_sections
where not exists (select 1 from public.rule_sections where title = 'Экономика команд');
