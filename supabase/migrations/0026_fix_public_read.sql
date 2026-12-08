-- 0026: починка по итогам проверки сайта.
-- 1) Гости не видели этапы: в базе пропало публичное чтение events и event_entries.
-- 2) Не было колонки трансляций (0022 не запускалась) — без неё не сохраняется этап в календаре.

alter table public.events add column if not exists stream_url text;

do $$
declare t text;
begin
  foreach t in array array['events','event_entries','seasons','tracks','results'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s read" on public.%I', t, t);
    execute format('create policy "%s read" on public.%I for select using (true)', t, t);
  end loop;
end $$;

grant select on public.events, public.event_entries, public.seasons, public.tracks, public.results to anon, authenticated;

notify pgrst, 'reload schema';
