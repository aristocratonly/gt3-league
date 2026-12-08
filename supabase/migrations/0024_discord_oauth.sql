-- 0024: Подключение Discord прямо с сайта (OAuth2), без команды /привязать.
-- Пилот жмёт «Подключить Discord», подтверждает вход в Discord, бот сам добавляет его на сервер,
-- выдаёт роли и подписывает именем пилота.

create table if not exists public.discord_oauth_states (
  state text primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  return_to text not null default '/settings/?tab=discord',
  expires_at timestamptz not null default now() + interval '10 minutes'
);
alter table public.discord_oauth_states enable row level security;   -- только сервис-ключ

notify pgrst, 'reload schema';
