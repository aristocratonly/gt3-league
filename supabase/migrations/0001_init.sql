-- GT3 League: базовая схема (этап 1)

create type user_role as enum ('guest', 'driver', 'team_manager', 'steward', 'admin');
create type license_class as enum ('bronze', 'silver', 'gold', 'platinum');

-- Команды
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  short_name text,
  car_brand text,
  color_primary text default '#e10600',
  color_secondary text default '#111111',
  logo_url text,
  manager_id uuid,
  created_at timestamptz not null default now()
);

-- Профили (1:1 с auth.users)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  roblox_id bigint not null unique,
  username text not null,
  display_name text,
  avatar_url text,
  role user_role not null default 'driver',
  license license_class not null default 'bronze',
  race_number int check (race_number between 0 and 999),
  country text,
  team_id uuid references public.teams(id) on delete set null,
  safety_rating numeric(3,2) not null default 2.50 check (safety_rating between 0 and 4.99),
  rating int not null default 1500,
  -- ручные правки характеристик карточки (null = считать автоматически)
  stat_overrides jsonb not null default '{}'::jsonb,
  is_banned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_race_number_uq on public.profiles(race_number) where race_number is not null;

alter table public.teams
  add constraint teams_manager_fk foreign key (manager_id) references public.profiles(id) on delete set null;

-- История переходов
create table public.team_history (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  joined_at timestamptz not null default now(),
  left_at timestamptz
);

-- Заявки в команду
create table public.team_requests (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  created_at timestamptz not null default now()
);

-- Сезоны, трассы, этапы
create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  is_active boolean not null default false,
  points_table int[] not null default '{25,18,15,12,10,8,6,4,2,1}',
  starts_on date,
  ends_on date
);

create table public.tracks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  country text,
  length_km numeric(5,3),
  image_url text
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  track_id uuid references public.tracks(id) on delete set null,
  round int not null,
  title text not null,
  starts_at timestamptz not null,
  format text,              -- напр. "Практика 20' / Квала 15' / Гонка 60'"
  max_entries int default 30,
  server_link text,
  status text not null default 'scheduled' check (status in ('scheduled','live','finished','cancelled')),
  unique (season_id, round)
);

create table public.event_entries (
  event_id uuid references public.events(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, profile_id)
);

-- Результаты (вводит админ)
create table public.results (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  grid_position int,
  quali_time_ms int,
  finish_position int,      -- null = DNF/DNS
  status text not null default 'finished' check (status in ('finished','dnf','dns','dsq')),
  total_time_ms bigint,
  best_lap_ms int,
  laps int,
  incidents int not null default 0,
  points numeric(5,1) not null default 0,
  unique (event_id, profile_id)
);

-- Штрафы и протесты
create table public.protests (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  accused_id uuid references public.profiles(id) on delete set null,
  description text not null,
  video_url text,
  status text not null default 'open' check (status in ('open','reviewing','accepted','rejected')),
  decision text,
  steward_id uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.penalties (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  protest_id bigint references public.protests(id) on delete set null,
  kind text not null check (kind in ('warning','time','points','sr','dsq','ban')),
  value numeric,
  reason text not null,
  issued_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- Новости
create table public.news (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  cover_url text,
  author_id uuid references public.profiles(id),
  published_at timestamptz not null default now()
);

-- Лог действий админов
create table public.admin_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id),
  action text not null,
  target text,
  details jsonb,
  created_at timestamptz not null default now()
);

-- ===== Роли =====
create or replace function public.current_role() returns user_role
language sql stable security definer set search_path = public as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'guest'::user_role)
$$;

create or replace function public.is_admin() returns boolean
language sql stable as $$ select public.current_role() = 'admin' $$;

create or replace function public.is_staff() returns boolean
language sql stable as $$ select public.current_role() in ('admin','steward') $$;

-- Пользователь не может сам менять себе роль, лицензию, рейтинги, бан
create or replace function public.protect_profile_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.role := old.role;
    new.license := old.license;
    new.safety_rating := old.safety_rating;
    new.rating := old.rating;
    new.stat_overrides := old.stat_overrides;
    new.is_banned := old.is_banned;
    new.team_id := old.team_id;
    new.roblox_id := old.roblox_id;
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_protect before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- ===== RLS: всё читается публично, пишут админы =====
do $$
declare t text;
begin
  foreach t in array array['teams','profiles','team_history','seasons','tracks','events',
                           'event_entries','results','penalties','news','team_requests','protests']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "%s read" on public.%I for select using (true)', t, t);
    execute format('create policy "%s admin write" on public.%I for all using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

alter table public.admin_log enable row level security;
create policy "admin_log admin" on public.admin_log for all using (public.is_admin()) with check (public.is_admin());

-- Пилот правит свой профиль (защищённые поля откатит триггер)
create policy "profiles self update" on public.profiles for update
  using (auth.uid() = id) with check (auth.uid() = id);

-- Пилот регистрируется/снимается с этапа сам
create policy "entries self insert" on public.event_entries for insert
  with check (auth.uid() = profile_id);
create policy "entries self delete" on public.event_entries for delete
  using (auth.uid() = profile_id);

-- Заявки в команду: создаёт пилот, решает менеджер команды
create policy "requests self insert" on public.team_requests for insert
  with check (auth.uid() = profile_id);
create policy "requests manager update" on public.team_requests for update
  using (exists (select 1 from public.teams t where t.id = team_id and t.manager_id = auth.uid()));

-- Протесты: подаёт пилот, рассматривают стюарды
create policy "protests self insert" on public.protests for insert
  with check (auth.uid() = author_id);
create policy "protests staff update" on public.protests for update
  using (public.is_staff());
create policy "penalties staff write" on public.penalties for all
  using (public.is_staff()) with check (public.is_staff());
