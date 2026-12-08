-- 0015: трансферные окна → Discord (канал «transfers»)
-- Анонс при создании окна, сообщение в момент открытия и в момент закрытия.
alter table public.transfer_windows
  add column if not exists open_posted boolean not null default false,
  add column if not exists close_posted boolean not null default false;

-- Уже прошедшие события не постим задним числом
update public.transfer_windows set open_posted = true where opens_at <= now();
update public.transfer_windows set close_posted = true where closes_at <= now();

create or replace function public.transfer_window_embed(w public.transfer_windows, stage text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s text;
begin
  select name into s from public.seasons where id = w.season_id;
  return jsonb_build_object(
    'title', case stage
      when 'announce' then '📅 Объявлено трансферное окно'
      when 'open'     then '🟢 Трансферное окно открыто'
      else                 '🔴 Трансферное окно закрыто' end,
    'description', case stage
      when 'announce' then '**' || w.title || '** — команды смогут подписывать пилотов в эти даты.'
      when 'open'     then '**' || w.title || '** — рынок открыт! Директора могут приглашать пилотов, пилоты — подавать заявки. Окно закроется ' || public.ts(w.closes_at, 'R') || '.'
      else                 '**' || w.title || '** завершено. Следующие переходы — в новое окно. Новички без стартов в сезоне могут подписаться в любое время.' end,
    'color', case stage when 'open' then '#10b981' when 'close' then '#6b7280' else '#f59e0b' end,
    'link', '/transfers/', 'banner', 'window-' || stage,
    'fields', jsonb_build_array(
      public.discord_field('Сезон', s),
      public.discord_field('Открытие', public.ts(w.opens_at, 'f')),
      public.discord_field('Закрытие', public.ts(w.closes_at, 'f'))
    ));
end $$;

-- Анонс при создании (если окно ещё не открылось) или сразу «открыто», если уже идёт
create or replace function public.transfer_windows_discord() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.closes_at <= now() then
    update public.transfer_windows set open_posted = true, close_posted = true where id = new.id;
  elsif new.opens_at <= now() then
    perform public.discord_post('transfers', public.transfer_window_embed(new, 'open'));
    update public.transfer_windows set open_posted = true where id = new.id;
  else
    perform public.discord_post('transfers', public.transfer_window_embed(new, 'announce'));
  end if;
  return null;
end $$;
drop trigger if exists transfer_windows_discord on public.transfer_windows;
create trigger transfer_windows_discord after insert on public.transfer_windows
  for each row execute function public.transfer_windows_discord();

-- Открытие/закрытие по расписанию (раз в минуту)
create or replace function public.transfer_windows_tick() returns void
language plpgsql security definer set search_path = public as $$
declare w public.transfer_windows;
begin
  for w in select * from public.transfer_windows where not open_posted and opens_at <= now() and closes_at > now() loop
    perform public.discord_post('transfers', public.transfer_window_embed(w, 'open'));
    update public.transfer_windows set open_posted = true where id = w.id;
  end loop;
  for w in select * from public.transfer_windows where not close_posted and closes_at <= now() loop
    if w.open_posted then perform public.discord_post('transfers', public.transfer_window_embed(w, 'close')); end if;
    update public.transfer_windows set open_posted = true, close_posted = true where id = w.id;
  end loop;
end $$;
revoke execute on function public.transfer_windows_tick() from public, anon, authenticated;

-- «Закрыть сейчас» в админке: закрытие уходит в Discord сразу, не дожидаясь расписания
create or replace function public.transfer_windows_closed_now() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.closes_at <= now() and old.closes_at > now() then perform public.transfer_windows_tick(); end if;
  return null;
end $$;
drop trigger if exists transfer_windows_closed_now on public.transfer_windows;
create trigger transfer_windows_closed_now after update of closes_at on public.transfer_windows
  for each row execute function public.transfer_windows_closed_now();

do $$
begin
  perform cron.unschedule('imf-transfer-windows') where exists (select 1 from cron.job where jobname = 'imf-transfer-windows');
  perform cron.schedule('imf-transfer-windows', '* * * * *', 'select public.transfer_windows_tick()');
exception when others then
  raise notice 'pg_cron недоступен — открытие/закрытие окон не будет публиковаться: %', sqlerrm;
end $$;
