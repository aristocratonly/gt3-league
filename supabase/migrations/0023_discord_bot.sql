-- 0023: Discord-бот IMF — привязка аккаунтов, роли и ники по данным сайта.
-- Бот живёт в edge-функции discord-bot. База сообщает ей, когда у пилота что-то поменялось.

-- ============================================================
-- 1. Привязка Discord к профилю
-- ============================================================
alter table public.profiles add column if not exists discord_id text unique;
alter table public.profiles add column if not exists discord_synced_at timestamptz;

-- discord_id меняет только сам сайт (через привязку) или админ
create or replace function public.protect_discord_id() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.discord_id is distinct from old.discord_id
     and not (auth.uid() is null or public.is_admin() or current_setting('imf.system', true) = 'on') then
    new.discord_id := old.discord_id;
  end if;
  return new;
end $$;
drop trigger if exists profiles_protect_discord on public.profiles;
create trigger profiles_protect_discord before update on public.profiles
  for each row execute function public.protect_discord_id();

-- Одноразовые коды: бот выдаёт по команде /привязать, пилот вводит на сайте
create table if not exists public.discord_link_codes (
  code text primary key,
  discord_id text not null,
  discord_name text,
  expires_at timestamptz not null default now() + interval '15 minutes'
);
alter table public.discord_link_codes enable row level security;   -- только сервис-ключ

create or replace function public.claim_discord_link(c text)
returns text language plpgsql security definer set search_path = public as $$
declare r public.discord_link_codes;
begin
  if auth.uid() is null then raise exception 'Войдите на сайт'; end if;
  select * into r from public.discord_link_codes where code = upper(trim(c)) and expires_at > now();
  if r.code is null then raise exception 'Код не найден или устарел. Запросите новый командой /привязать'; end if;
  perform public.sys_on();
  update public.profiles set discord_id = null where discord_id = r.discord_id and id <> auth.uid();
  update public.profiles set discord_id = r.discord_id where id = auth.uid();
  delete from public.discord_link_codes where discord_id = r.discord_id;
  return r.discord_name;
end $$;

create or replace function public.discord_unlink()
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.sys_on();
  update public.profiles set discord_id = null where id = auth.uid();
end $$;
grant execute on function public.claim_discord_link(text), public.discord_unlink() to authenticated;

-- ============================================================
-- 2. Карта ролей: ключ сайта → роль на сервере (заполняет бот кнопкой «Создать роли»)
-- ============================================================
create table if not exists public.discord_role_map (
  key text primary key,
  role_id text not null,
  name text not null,
  updated_at timestamptz not null default now()
);
alter table public.discord_role_map enable row level security;
drop policy if exists "drm admin" on public.discord_role_map;
create policy "drm admin" on public.discord_role_map for select using (public.is_admin());

-- ============================================================
-- 3. Сигнал боту: «у пилота поменялись данные — обнови роли и ник»
-- ============================================================
create table if not exists public.bot_private (key text primary key, value text not null);
alter table public.bot_private enable row level security;           -- без политик: читают только функции
insert into public.bot_private(key, value) values
  ('bot_url', 'https://otlxsjejgpqekjnjiqay.supabase.co/functions/v1/discord-bot'),
  ('sync_secret', md5(random()::text || clock_timestamp()::text) || md5(random()::text))
on conflict (key) do nothing;

create or replace function public.discord_bot_sync(p uuid)
returns void language plpgsql security definer set search_path = public as $$
declare u text; s text;
begin
  if not exists (select 1 from public.profiles where id = p and discord_id is not null) then return; end if;
  select value into u from public.bot_private where key = 'bot_url';
  select value into s from public.bot_private where key = 'sync_secret';
  perform net.http_post(url := u || '?action=sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', s),
    body := jsonb_build_object('profile_id', p));
exception when others then
  raise warning 'discord bot sync: %', sqlerrm;
end $$;
revoke execute on function public.discord_bot_sync(uuid) from public, anon, authenticated;

create or replace function public.profiles_bot_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and row(new.first_name, new.last_name, new.display_name, new.license, new.team_id, new.roles, new.discord_id)
     is not distinct from row(old.first_name, old.last_name, old.display_name, old.license, old.team_id, old.roles, old.discord_id) then
    return null;
  end if;
  perform public.discord_bot_sync(new.id);
  return null;
end $$;
drop trigger if exists profiles_bot_sync on public.profiles;
create trigger profiles_bot_sync after update on public.profiles
  for each row execute function public.profiles_bot_sync();

create or replace function public.contracts_bot_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform public.discord_bot_sync(new.profile_id); return null; end $$;
drop trigger if exists contracts_bot_sync on public.contracts;
create trigger contracts_bot_sync after insert or update of status, role on public.contracts
  for each row execute function public.contracts_bot_sync();

create or replace function public.awards_bot_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform public.discord_bot_sync(coalesce(new.profile_id, old.profile_id)); return null; end $$;
drop trigger if exists awards_bot_sync on public.profile_awards;
create trigger awards_bot_sync after insert or delete on public.profile_awards
  for each row execute function public.awards_bot_sync();

notify pgrst, 'reload schema';

-- Секрет для edge-функции (скопируйте в supabase secrets как SYNC_SECRET):
-- select value from public.bot_private where key = 'sync_secret';
