-- ЭТАП 3, часть 2 из 2. Запускать после 0002a.

-- ===== Несколько ролей у одного человека (владелец может быть и пилотом) =====
alter table public.profiles add column if not exists roles user_role[] not null default '{driver}';
update public.profiles set roles = array[role] where role is not null;
-- старые политики зависят от функций, функции — от role; пересоздаём
alter table public.profiles drop column role cascade;

-- ===== Анкета пилота =====
alter table public.profiles
  add column if not exists first_name text,
  add column if not exists last_name text,
  add column if not exists personality text,
  add column if not exists traits text[] not null default '{}',
  add column if not exists past_results jsonb not null default '[]'::jsonb,  -- [{league, season, achievement}]
  add column if not exists onboarded boolean not null default false;

alter table public.profiles drop constraint if exists profiles_race_number_check;
alter table public.profiles add constraint profiles_race_number_check check (race_number between 1 and 999);

-- ===== Права =====
create or replace function public.my_roles() returns user_role[]
language sql stable security definer set search_path = public as $$
  select coalesce((select roles from public.profiles where id = auth.uid()), '{guest}'::user_role[])
$$;

create or replace function public.has_role(r text) returns boolean
language sql stable as $$ select r = any(public.my_roles()::text[]) $$;

create or replace function public.is_admin() returns boolean
language sql stable as $$ select public.has_role('admin') $$;

create or replace function public.is_staff() returns boolean
language sql stable as $$ select public.has_role('admin') or public.has_role('steward') $$;

create or replace function public.is_moderator() returns boolean
language sql stable as $$ select public.has_role('admin') or public.has_role('moderator') $$;

drop function if exists public.current_role();

-- Номер свободен? (для формы)
create or replace function public.is_number_free(n int) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.profiles where race_number = n and id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'))
$$;

-- ===== Что кто может менять в профиле =====
create or replace function public.protect_profile_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;

  if public.is_moderator() and auth.uid() <> new.id then
    new.roles := old.roles; new.license := old.license; new.team_id := old.team_id;
    new.safety_rating := old.safety_rating; new.rating := old.rating;
    new.stat_overrides := old.stat_overrides; new.roblox_id := old.roblox_id;
    return new;
  end if;

  -- пилот правит себя: системные поля всегда защищены
  new.roles := old.roles; new.license := old.license; new.team_id := old.team_id;
  new.safety_rating := old.safety_rating; new.rating := old.rating;
  new.stat_overrides := old.stat_overrides; new.roblox_id := old.roblox_id;
  new.is_banned := old.is_banned; new.username := old.username; new.avatar_url := old.avatar_url;

  if old.onboarded then
    -- после анкеты — только номер
    new.first_name := old.first_name; new.last_name := old.last_name;
    new.display_name := old.display_name; new.country := old.country;
    new.personality := old.personality; new.traits := old.traits;
    new.past_results := old.past_results; new.onboarded := true;
  else
    -- при заполнении анкеты обязательны имя, фамилия, номер, страна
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

drop trigger if exists profiles_protect on public.profiles;
create trigger profiles_protect before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- ===== Политики (пересоздаём после cascade) =====
do $$
declare t text;
begin
  foreach t in array array['teams','profiles','team_history','seasons','tracks','events',
                           'event_entries','results','penalties','news','team_requests','protests']
  loop
    execute format('drop policy if exists "%s admin write" on public.%I', t, t);
    execute format('create policy "%s admin write" on public.%I for all using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

drop policy if exists "admin_log admin" on public.admin_log;
create policy "admin_log admin" on public.admin_log for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "profiles moderator update" on public.profiles;
create policy "profiles moderator update" on public.profiles for update using (public.is_moderator());

drop policy if exists "protests staff update" on public.protests;
create policy "protests staff update" on public.protests for update using (public.is_staff());
drop policy if exists "penalties staff write" on public.penalties;
create policy "penalties staff write" on public.penalties for all using (public.is_staff()) with check (public.is_staff());

-- ===== Заявки на повышение лицензии =====
create table if not exists public.license_requests (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  current_license license_class not null,
  requested_license license_class not null,
  message text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decision_note text,
  decided_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index if not exists license_requests_one_pending on public.license_requests(profile_id) where status = 'pending';

alter table public.license_requests enable row level security;
create policy "lr read own or admin" on public.license_requests for select
  using (auth.uid() = profile_id or public.is_moderator());
create policy "lr self insert" on public.license_requests for insert
  with check (auth.uid() = profile_id and status = 'pending');
create policy "lr admin update" on public.license_requests for update using (public.is_admin());

-- одобрение заявки сразу меняет лицензию
create or replace function public.apply_license_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and old.status <> 'approved' then
    update public.profiles set license = new.requested_license where id = new.profile_id;
  end if;
  if new.status <> old.status then
    new.decided_at := now();
    new.decided_by := auth.uid();
  end if;
  return new;
end $$;
create trigger license_requests_apply before update on public.license_requests
  for each row execute function public.apply_license_request();
