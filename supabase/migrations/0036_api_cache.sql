-- 0036: общий кэш публичного API. Один на все экземпляры функции; читает и пишет только сама функция.
create table if not exists public.api_cache (
  key text primary key,
  body text not null,
  etag text not null,
  created_at timestamptz not null default now()
);
create index if not exists api_cache_created on public.api_cache(created_at);
alter table public.api_cache enable row level security;   -- без политик: доступ только у сервисной роли
revoke all on public.api_cache from anon, authenticated;
