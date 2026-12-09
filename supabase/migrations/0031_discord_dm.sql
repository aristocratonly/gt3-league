-- 0031: самые важные уведомления сайта бот дублирует пилоту в личные сообщения Discord.
-- Отключается в настройках: «Дублировать важное в Discord» (prefs.discord_dm).
create or replace function public.notifications_discord_dm() returns trigger
language plpgsql security definer set search_path = public as $$
declare u text; s text;
begin
  if new.kind not in ('team','entry','penalty','protest','license') then return null; end if;
  if new.title like 'Финансы за этап%' then return null; end if;   -- отчёт о деньгах после каждого этапа не дёргаем
  if not exists (select 1 from public.profiles where id = new.profile_id and discord_id is not null
                 and coalesce((prefs ->> 'discord_dm')::boolean, true)) then return null; end if;
  select value into u from public.bot_private where key = 'bot_url';
  select value into s from public.bot_private where key = 'sync_secret';
  perform net.http_post(url := u || '?action=dm',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', s),
    body := jsonb_build_object('notification_id', new.id));
  return null;
exception when others then
  raise warning 'discord dm: %', sqlerrm;
  return null;
end $$;
drop trigger if exists notifications_discord_dm on public.notifications;
create trigger notifications_discord_dm after insert on public.notifications
  for each row execute function public.notifications_discord_dm();
