-- ЭТАП 4: команды, контракты, заявки/приглашения, экипажи, спринт/выносливость.
-- Запускать после 0003. Все изменения состава идут через RPC-функции ниже,
-- а не прямыми update из браузера.

-- ============================================================
-- 0. Системный обход защиты профиля (для триггеров этой миграции)
-- ============================================================
-- Функции-триггеры ставят imf.system = on, и protect_profile_fields
-- пропускает изменение team_id/roles, даже если вызвал не админ.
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
    new.personality := old.personality; new.traits := old.traits;
    new.past_results := old.past_results; new.onboarded := true;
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

create or replace function public.sys_on() returns void language sql as
$$ select set_config('imf.system', 'on', true) $$;

-- ============================================================
-- 1. Команды: владелец, статус, лимит состава
-- ============================================================
alter table public.teams rename column manager_id to owner_id;
alter table public.teams
  add column if not exists status text not null default 'active' check (status in ('active','disbanded')),
  add column if not exists max_drivers int not null default 4 check (max_drivers between 1 and 20),
  add column if not exists description text;
-- один человек — одна команда
create unique index if not exists teams_one_per_owner on public.teams(owner_id) where owner_id is not null;

create or replace function public.is_team_owner(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.teams where id = t and owner_id = auth.uid())
$$;

create or replace function public.can_manage_team(t uuid) returns boolean
language sql stable as $$ select public.is_admin() or public.is_team_owner(t) $$;

-- Кто видит кабинет команды целиком (заявки, черновики экипажей)
create or replace function public.can_view_team_panel(t uuid) returns boolean
language sql stable as $$
  select public.can_manage_team(t) or public.is_moderator() or public.is_staff()
$$;

-- Смена владельца сама выдаёт/снимает роль team_owner
create or replace function public.sync_owner_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.sys_on();
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) then
    update public.profiles set roles = array_append(roles, 'team_owner')
      where id = new.owner_id and not ('team_owner' = any(roles));
  end if;
  if tg_op = 'UPDATE' and old.owner_id is not null and old.owner_id is distinct from new.owner_id then
    update public.profiles set roles = array_remove(roles, 'team_owner')
      where id = old.owner_id and not exists (select 1 from public.teams where owner_id = old.owner_id);
  end if;
  return new;
end $$;
drop trigger if exists teams_owner_role on public.teams;
create trigger teams_owner_role after insert or update of owner_id on public.teams
  for each row execute function public.sync_owner_role();

-- Владелец правит оформление своей команды (owner_id/status — только админ)
create or replace function public.protect_team_fields() returns trigger
language plpgsql as $$
begin
  if not public.is_admin() then
    new.owner_id := old.owner_id; new.status := old.status; new.max_drivers := old.max_drivers; new.name := old.name;
  end if;
  return new;
end $$;
drop trigger if exists teams_protect on public.teams;
create trigger teams_protect before update on public.teams
  for each row execute function public.protect_team_fields();
create policy "teams owner update" on public.teams for update
  using (public.is_team_owner(id)) with check (public.is_team_owner(id));

-- ============================================================
-- 2. Анкета на создание команды
-- ============================================================
create table if not exists public.team_applications (
  id bigint generated always as identity primary key,
  applicant_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  short_name text,
  car_brand text,
  color_primary text not null default '#e10600',
  color_secondary text not null default '#111111',
  logo_url text,
  motivation text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  decision_note text,
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  team_id uuid references public.teams(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists team_app_one_pending on public.team_applications(applicant_id) where status = 'pending';

alter table public.team_applications enable row level security;
create policy "ta read" on public.team_applications for select
  using (auth.uid() = applicant_id or public.is_moderator());
create policy "ta self insert" on public.team_applications for insert
  with check (auth.uid() = applicant_id and status = 'pending');
create policy "ta self cancel" on public.team_applications for update
  using (auth.uid() = applicant_id and status = 'pending') with check (status = 'cancelled');
create policy "ta admin" on public.team_applications for all using (public.is_admin()) with check (public.is_admin());

create or replace function public.approve_team_application(app_id bigint, owner uuid, note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare a public.team_applications; t uuid;
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  select * into a from public.team_applications where id = app_id for update;
  if a is null or a.status <> 'pending' then raise exception 'Анкета уже рассмотрена'; end if;
  if exists (select 1 from public.teams where owner_id = owner) then
    raise exception 'Этот человек уже владеет командой';
  end if;
  insert into public.teams (name, short_name, car_brand, color_primary, color_secondary, logo_url, description, owner_id)
    values (a.name, a.short_name, a.car_brand, a.color_primary, a.color_secondary, a.logo_url, a.motivation, coalesce(owner, a.applicant_id))
    returning id into t;
  update public.team_applications set status = 'approved', team_id = t, decision_note = note,
    decided_by = auth.uid(), decided_at = now() where id = app_id;
  insert into public.admin_log (actor_id, action, target, details)
    values (auth.uid(), 'team_application.approve', t::text, jsonb_build_object('application', app_id, 'owner', coalesce(owner, a.applicant_id)));
  return t;
end $$;

create or replace function public.reject_team_application(app_id bigint, note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  update public.team_applications set status = 'rejected', decision_note = note, decided_by = auth.uid(), decided_at = now()
    where id = app_id and status = 'pending';
  if not found then raise exception 'Анкета уже рассмотрена'; end if;
end $$;

-- ============================================================
-- 3. Контракты
-- ============================================================
create table if not exists public.contracts (
  id bigint generated always as identity primary key,
  team_id uuid not null references public.teams(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'driver' check (role in ('driver','reserve')),
  can_leave boolean not null default false,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,                     -- null = бессрочно
  status text not null default 'active' check (status in ('active','ended')),
  ended_at timestamptz,
  ended_reason text check (ended_reason in ('expired','driver_left','released','admin','team_disbanded')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create unique index if not exists contracts_one_active on public.contracts(profile_id) where status = 'active';
create index if not exists contracts_team on public.contracts(team_id) where status = 'active';

alter table public.contracts enable row level security;
create policy "contracts read" on public.contracts for select using (true);
create policy "contracts admin" on public.contracts for all using (public.is_admin()) with check (public.is_admin());

-- Контракт — источник правды; profiles.team_id и team_history ведёт триггер
create or replace function public.contracts_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.sys_on();
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    update public.profiles set team_id = new.team_id where id = new.profile_id;
    update public.team_history set left_at = now() where profile_id = new.profile_id and left_at is null;
    insert into public.team_history (profile_id, team_id) values (new.profile_id, new.team_id);
  elsif tg_op = 'UPDATE' and old.status = 'active' and new.status = 'ended' then
    update public.profiles set team_id = null where id = new.profile_id and team_id = new.team_id;
    update public.team_history set left_at = coalesce(new.ended_at, now())
      where profile_id = new.profile_id and team_id = new.team_id and left_at is null;
    -- уходит из экипажей команды (гостем в чужих экипажах остаётся)
    delete from public.crew_members cm using public.crews c
      where cm.crew_id = c.id and c.team_id = new.team_id and cm.profile_id = new.profile_id and not cm.is_guest;
  end if;
  return new;
end $$;

-- Истёкшие контракты закрываются при любом действии с составом
create or replace function public.expire_contracts() returns void
language sql security definer set search_path = public as $$
  update public.contracts set status = 'ended', ended_at = ends_at, ended_reason = 'expired'
    where status = 'active' and ends_at is not null and ends_at <= now()
$$;

create or replace function public.end_contract_row(c_id bigint, reason text)
returns void language sql security definer set search_path = public as $$
  update public.contracts set status = 'ended', ended_at = now(), ended_reason = reason
    where id = c_id and status = 'active'
$$;

-- ============================================================
-- 4. Заявки пилотов и приглашения владельцев
-- ============================================================
drop policy if exists "requests self insert" on public.team_requests;
drop policy if exists "requests manager update" on public.team_requests;
drop policy if exists "team_requests read" on public.team_requests;

alter table public.team_requests drop constraint if exists team_requests_status_check;
alter table public.team_requests
  add column if not exists direction text not null default 'application' check (direction in ('application','invite')),
  add column if not exists offer_role text not null default 'driver' check (offer_role in ('driver','reserve')),
  add column if not exists offer_can_leave boolean not null default false,
  add column if not exists offer_ends_at timestamptz,
  add column if not exists message text,
  add column if not exists created_by uuid references public.profiles(id),
  add column if not exists decided_at timestamptz;
alter table public.team_requests add constraint team_requests_status_check
  check (status in ('pending','accepted','rejected','cancelled'));
create unique index if not exists team_requests_one_pending on public.team_requests(profile_id, team_id) where status = 'pending';

create policy "team_requests read" on public.team_requests for select
  using (auth.uid() = profile_id or public.can_view_team_panel(team_id));

create or replace function public.team_has_slot(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (select count(*) from public.contracts where team_id = t and status = 'active')
         < (select max_drivers from public.teams where id = t)
$$;

create or replace function public.apply_to_team(t uuid, msg text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare r bigint;
begin
  perform public.expire_contracts();
  if auth.uid() is null then raise exception 'Войдите на сайт'; end if;
  if exists (select 1 from public.contracts where profile_id = auth.uid() and status = 'active') then
    raise exception 'У вас уже есть контракт с командой';
  end if;
  if not exists (select 1 from public.teams where id = t and status = 'active') then raise exception 'Команда не найдена'; end if;
  insert into public.team_requests (profile_id, team_id, direction, message, created_by)
    values (auth.uid(), t, 'application', msg, auth.uid()) returning id into r;
  return r;
exception when unique_violation then
  raise exception 'Заявка в эту команду уже отправлена';
end $$;

create or replace function public.invite_driver(t uuid, driver uuid, role text default 'driver',
  can_leave boolean default false, ends_at timestamptz default null, msg text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare r bigint;
begin
  perform public.expire_contracts();
  if not public.can_manage_team(t) then raise exception 'Только владелец команды'; end if;
  if not public.team_has_slot(t) then raise exception 'В команде нет свободных мест'; end if;
  if exists (select 1 from public.contracts where profile_id = driver and status = 'active' and team_id = t) then
    raise exception 'Пилот уже в вашей команде';
  end if;
  -- владелец приглашает сам себя: контракт сразу
  if driver = auth.uid() then
    if exists (select 1 from public.contracts where profile_id = driver and status = 'active') then
      raise exception 'У вас уже есть контракт с другой командой';
    end if;
    insert into public.contracts (team_id, profile_id, role, can_leave, ends_at, created_by)
      values (t, driver, role, true, ends_at, auth.uid());
    return null;
  end if;
  insert into public.team_requests (profile_id, team_id, direction, offer_role, offer_can_leave, offer_ends_at, message, created_by)
    values (driver, t, 'invite', role, can_leave, ends_at, msg, auth.uid()) returning id into r;
  return r;
exception when unique_violation then
  raise exception 'Пилоту уже отправлено приглашение или от него есть заявка';
end $$;

-- accept: для заявки решает владелец (можно задать условия), для приглашения — пилот
create or replace function public.respond_team_request(req bigint, accept boolean,
  role text default null, can_leave boolean default null, ends_at timestamptz default null)
returns void language plpgsql security definer set search_path = public as $$
declare q public.team_requests;
begin
  perform public.expire_contracts();
  select * into q from public.team_requests where id = req for update;
  if q is null or q.status <> 'pending' then raise exception 'Заявка уже закрыта'; end if;

  if q.direction = 'application' and not public.can_manage_team(q.team_id) then
    raise exception 'Решение по заявке принимает владелец команды';
  end if;
  if q.direction = 'invite' and q.profile_id <> auth.uid() and not public.is_admin() then
    raise exception 'Ответить на приглашение может только пилот';
  end if;

  if not accept then
    update public.team_requests set status = 'rejected', decided_at = now() where id = req;
    return;
  end if;

  if exists (select 1 from public.contracts where profile_id = q.profile_id and status = 'active') then
    raise exception 'У пилота уже есть действующий контракт';
  end if;
  if not public.team_has_slot(q.team_id) then raise exception 'В команде нет свободных мест'; end if;

  insert into public.contracts (team_id, profile_id, role, can_leave, ends_at, created_by)
  values (q.team_id, q.profile_id,
          coalesce(case when q.direction = 'application' then role end, q.offer_role),
          coalesce(case when q.direction = 'application' then can_leave end, q.offer_can_leave),
          case when q.direction = 'application' then coalesce(ends_at, q.offer_ends_at) else q.offer_ends_at end,
          auth.uid());
  update public.team_requests set status = 'accepted', decided_at = now() where id = req;
  -- остальные заявки/приглашения пилота закрываются
  update public.team_requests set status = 'cancelled', decided_at = now()
    where profile_id = q.profile_id and status = 'pending' and id <> req;
end $$;

create or replace function public.cancel_team_request(req bigint)
returns void language plpgsql security definer set search_path = public as $$
declare q public.team_requests;
begin
  select * into q from public.team_requests where id = req;
  if q is null or q.status <> 'pending' then raise exception 'Заявка уже закрыта'; end if;
  if not ((q.direction = 'application' and q.profile_id = auth.uid())
       or (q.direction = 'invite' and public.can_manage_team(q.team_id))) then
    raise exception 'Нет прав';
  end if;
  update public.team_requests set status = 'cancelled', decided_at = now() where id = req;
end $$;

create or replace function public.leave_team()
returns void language plpgsql security definer set search_path = public as $$
declare c public.contracts;
begin
  perform public.expire_contracts();
  select * into c from public.contracts where profile_id = auth.uid() and status = 'active';
  if c is null then raise exception 'У вас нет действующего контракта'; end if;
  if not c.can_leave then
    raise exception 'Контракт не даёт права ухода. Договоритесь с владельцем команды о расторжении.';
  end if;
  perform public.end_contract_row(c.id, 'driver_left');
end $$;

create or replace function public.release_driver(c_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare c public.contracts;
begin
  select * into c from public.contracts where id = c_id and status = 'active';
  if c is null then raise exception 'Контракт не найден'; end if;
  if not public.can_manage_team(c.team_id) then raise exception 'Только владелец команды'; end if;
  perform public.end_contract_row(c_id, case when public.is_team_owner(c.team_id) then 'released' else 'admin' end);
end $$;

create or replace function public.update_contract(c_id bigint, new_role text, new_can_leave boolean, new_ends_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare c public.contracts;
begin
  select * into c from public.contracts where id = c_id and status = 'active';
  if c is null then raise exception 'Контракт не найден'; end if;
  if not public.can_manage_team(c.team_id) then raise exception 'Только владелец команды'; end if;
  update public.contracts set role = new_role, can_leave = new_can_leave, ends_at = new_ends_at where id = c_id;
end $$;

-- ============================================================
-- 5. Спринт / выносливость
-- ============================================================
alter table public.events
  add column if not exists race_type text not null default 'sprint' check (race_type in ('sprint','endurance')),
  add column if not exists crew_min int not null default 2 check (crew_min between 1 and 6),
  add column if not exists crew_max int not null default 3 check (crew_max between 1 and 6),
  add column if not exists min_drive_pct int not null default 25 check (min_drive_pct between 0 and 100),
  add column if not exists duration_min int;
alter table public.seasons
  add column if not exists points_table_endurance int[] not null default '{30,24,20,16,13,11,9,7,5,3}';

-- Экипаж команды на сезон
create table if not exists public.crews (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  name text not null,
  car_number int check (car_number between 1 and 999),
  status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now(),
  unique (season_id, name),
  unique (season_id, car_number)
);

-- Состав экипажа. is_guest — пилот не из команды (приглашён при нехватке)
create table if not exists public.crew_members (
  crew_id uuid not null references public.crews(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  is_lead boolean not null default false,
  is_guest boolean not null default false,
  status text not null default 'active' check (status in ('pending','active')),
  created_at timestamptz not null default now(),
  primary key (crew_id, profile_id)
);
-- пилот входит максимум в один экипаж за сезон
create unique index if not exists crew_members_one_per_season on public.crew_members(season_id, profile_id);

-- Заявка экипажа на гонку на выносливость
create table if not exists public.crew_entries (
  event_id uuid not null references public.events(id) on delete cascade,
  crew_id uuid not null references public.crews(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, crew_id)
);
-- Состав на конкретную гонку (владелец может менять от гонки к гонке)
create table if not exists public.crew_entry_drivers (
  event_id uuid not null references public.events(id) on delete cascade,
  crew_id uuid not null references public.crews(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  primary key (event_id, crew_id, profile_id),
  unique (event_id, profile_id),
  foreign key (event_id, crew_id) references public.crew_entries(event_id, crew_id) on delete cascade
);

-- Результат экипажа (ввод — этап 5)
create table if not exists public.crew_results (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  crew_id uuid not null references public.crews(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  grid_position int,
  finish_position int,
  status text not null default 'finished' check (status in ('finished','dnf','dns','dsq')),
  laps int,
  total_time_ms bigint,
  best_lap_ms int,
  points numeric(5,1) not null default 0,
  unique (event_id, crew_id)
);
create table if not exists public.crew_result_drivers (
  crew_result_id bigint not null references public.crew_results(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  drive_time_ms bigint,
  qualified boolean not null default true,   -- выполнил норму времени за рулём → получает очки экипажа
  primary key (crew_result_id, profile_id)
);

do $$
declare t text;
begin
  foreach t in array array['crews','crew_members','crew_entries','crew_entry_drivers','crew_results','crew_result_drivers']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "%s read" on public.%I for select using (true)', t, t);
    execute format('create policy "%s admin" on public.%I for all using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

create policy "crews owner write" on public.crews for all
  using (public.is_team_owner(team_id)) with check (public.is_team_owner(team_id));

-- Сам пилот регистрируется только на спринт; на выносливость заявляет владелец экипаж
create or replace function public.check_sprint_entry() returns trigger
language plpgsql as $$
begin
  if exists (select 1 from public.events where id = new.event_id and race_type = 'endurance') then
    raise exception 'На гонку на выносливость заявляется экипаж — через владельца команды';
  end if;
  return new;
end $$;
drop trigger if exists event_entries_sprint_only on public.event_entries;
create trigger event_entries_sprint_only before insert on public.event_entries
  for each row execute function public.check_sprint_entry();

-- ----- RPC: экипажи -----
create or replace function public.add_crew_member(c uuid, driver uuid, lead boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare cr public.crews; in_team boolean;
begin
  perform public.expire_contracts();
  select * into cr from public.crews where id = c;
  if cr is null then raise exception 'Экипаж не найден'; end if;
  if not public.can_manage_team(cr.team_id) then raise exception 'Только владелец команды'; end if;
  in_team := exists (select 1 from public.contracts where profile_id = driver and team_id = cr.team_id and status = 'active');
  if lead then update public.crew_members set is_lead = false where crew_id = c; end if;
  -- свой пилот — сразу в составе; чужой — гостем, ждёт согласия
  insert into public.crew_members (crew_id, profile_id, season_id, is_lead, is_guest, status)
    values (c, driver, cr.season_id, lead and in_team, not in_team, case when in_team then 'active' else 'pending' end);
exception when unique_violation then
  raise exception 'Пилот уже состоит в экипаже в этом сезоне';
end $$;

create or replace function public.remove_crew_member(c uuid, driver uuid)
returns void language plpgsql security definer set search_path = public as $$
declare cr public.crews;
begin
  select * into cr from public.crews where id = c;
  if cr is null then raise exception 'Экипаж не найден'; end if;
  if not (public.can_manage_team(cr.team_id) or driver = auth.uid()) then raise exception 'Нет прав'; end if;
  delete from public.crew_members where crew_id = c and profile_id = driver;
end $$;

create or replace function public.respond_crew_invite(c uuid, accept boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if accept then
    update public.crew_members set status = 'active' where crew_id = c and profile_id = auth.uid() and status = 'pending';
  else
    delete from public.crew_members where crew_id = c and profile_id = auth.uid() and status = 'pending';
  end if;
  if not found then raise exception 'Приглашение не найдено'; end if;
end $$;

-- Заявить экипаж на гонку (или поменять состав на неё)
create or replace function public.enter_crew(ev uuid, c uuid, drivers uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare e public.events; cr public.crews; n int; bad int;
begin
  select * into e from public.events where id = ev;
  select * into cr from public.crews where id = c;
  if e is null or cr is null then raise exception 'Этап или экипаж не найден'; end if;
  if not public.can_manage_team(cr.team_id) then raise exception 'Только владелец команды'; end if;
  if e.race_type <> 'endurance' then raise exception 'Это спринт — пилоты регистрируются сами'; end if;
  if e.status <> 'scheduled' then raise exception 'Регистрация на этап закрыта'; end if;
  if cr.season_id <> e.season_id then raise exception 'Экипаж из другого сезона'; end if;
  n := coalesce(array_length(drivers, 1), 0);
  if n < e.crew_min or n > e.crew_max then
    raise exception 'В экипаже на эту гонку должно быть от % до % пилотов', e.crew_min, e.crew_max;
  end if;
  select count(*) into bad from unnest(drivers) d
    where not exists (select 1 from public.crew_members m where m.crew_id = c and m.profile_id = d and m.status = 'active');
  if bad > 0 then raise exception 'Все пилоты должны быть подтверждёнными членами экипажа'; end if;

  insert into public.crew_entries (event_id, crew_id) values (ev, c) on conflict do nothing;
  delete from public.crew_entry_drivers where event_id = ev and crew_id = c;
  insert into public.crew_entry_drivers (event_id, crew_id, profile_id) select ev, c, unnest(drivers);
exception when unique_violation then
  raise exception 'Кто-то из пилотов уже заявлен на эту гонку в другом экипаже';
end $$;

create or replace function public.withdraw_crew(ev uuid, c uuid)
returns void language plpgsql security definer set search_path = public as $$
declare cr public.crews;
begin
  select * into cr from public.crews where id = c;
  if cr is null or not public.can_manage_team(cr.team_id) then raise exception 'Только владелец команды'; end if;
  delete from public.crew_entries where event_id = ev and crew_id = c;
end $$;

-- ============================================================
-- 6. Зачёты (вью)
-- ============================================================
-- Очки пилотов: спринт + выносливость (если выполнил норму), отдельно и вместе
create or replace view public.driver_points with (security_invoker = true) as
  select e.season_id, r.profile_id, r.team_id, 'sprint'::text as race_type, r.event_id,
         r.points, r.finish_position, r.status
    from public.results r join public.events e on e.id = r.event_id
   where e.race_type = 'sprint'
  union all
  select e.season_id, d.profile_id, cr.team_id, 'endurance', cr.event_id,
         case when d.qualified then cr.points else 0 end, cr.finish_position, cr.status
    from public.crew_result_drivers d
    join public.crew_results cr on cr.id = d.crew_result_id
    join public.events e on e.id = cr.event_id;

-- Кубок конструкторов: спринт, выносливость и общий
create or replace view public.constructors_standings with (security_invoker = true) as
  with pts as (
    select e.season_id, r.team_id, 'sprint'::text as race_type, r.points, r.finish_position
      from public.results r join public.events e on e.id = r.event_id
     where e.race_type = 'sprint' and r.team_id is not null
    union all
    select e.season_id, cr.team_id, 'endurance', cr.points, cr.finish_position
      from public.crew_results cr join public.events e on e.id = cr.event_id
     where cr.team_id is not null
  )
  select season_id, team_id,
         coalesce(sum(points) filter (where race_type = 'sprint'), 0)    as sprint_points,
         coalesce(sum(points) filter (where race_type = 'endurance'), 0) as endurance_points,
         coalesce(sum(points), 0)                                        as total_points,
         count(*) filter (where finish_position = 1)                     as wins,
         count(*) filter (where finish_position between 1 and 3)         as podiums
    from pts group by season_id, team_id;

grant select on public.driver_points, public.constructors_standings to anon, authenticated;

-- Необязательно: ежедневно закрывать истёкшие контракты (нужен pg_cron)
-- select cron.schedule('imf-expire-contracts', '0 4 * * *', 'select public.expire_contracts()');

-- ============================================================
-- 7. Перенос текущих составов в контракты и включение синхронизации
-- ============================================================
-- Уже состоящие в командах получают бессрочный контракт с правом ухода
insert into public.contracts (team_id, profile_id, role, can_leave)
  select team_id, id, 'driver', true from public.profiles p
   where team_id is not null
     and not exists (select 1 from public.contracts c where c.profile_id = p.id and c.status = 'active');

drop trigger if exists contracts_sync on public.contracts;
create trigger contracts_sync after insert or update of status on public.contracts
  for each row execute function public.contracts_sync();

-- Служебные функции нельзя вызывать из браузера (иначе любой мог бы расторгнуть чужой контракт)
revoke execute on function public.sys_on() from public, anon, authenticated;
revoke execute on function public.end_contract_row(bigint, text) from public, anon, authenticated;
revoke execute on function public.expire_contracts() from public, anon, authenticated;
