-- 0025: канал «лицензии» — повышение и понижение лицензии пилота, с баннером на каждый случай.
alter table public.discord_webhooks drop constraint if exists discord_webhooks_kind_check;
alter table public.discord_webhooks add constraint discord_webhooks_kind_check
  check (kind in ('news','calendar','results','stewards','transfers','info','licenses'));
insert into public.discord_webhooks(kind) values ('licenses') on conflict do nothing;

-- тест канала знает новое имя
create or replace function public.discord_test(k text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  if not exists (select 1 from public.discord_webhooks where kind = k and coalesce(url, '') <> '') then
    raise exception 'Для этого канала не указана ссылка вебхука';
  end if;
  perform public.discord_post(k, jsonb_build_object(
    'title', 'Канал на связи',
    'description', 'Этот канал подключён к сайту IMF. Отныне всё, что касается раздела «'
      || case k when 'news' then 'объявления' when 'calendar' then 'календарь' when 'results' then 'результаты'
                when 'stewards' then 'решения стюардов' when 'info' then 'информация' when 'licenses' then 'лицензии'
                else 'трансферы' end
      || '», будет появляться здесь само.',
    'link', '/', 'color', '#22c55e', 'banner', 'test'));
end $$;

create or replace function public.discord_license_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  up boolean := new.license > old.license;   -- порядок enum: bronze < silver < gold < platinum
  lic text := initcap(new.license::text);
  was text := initcap(old.license::text);
  col text := case new.license when 'platinum' then '#e5e7eb' when 'gold' then '#eab308' when 'silver' then '#94a3b8' else '#b45309' end;
  team text; starts int; story text;
begin
  if new.license is not distinct from old.license or not coalesce(new.onboarded, false) then return null; end if;
  select t.name into team from public.teams t where t.id = new.team_id;
  select count(*) into starts from public.results r where r.profile_id = new.id and r.status <> 'dns';

  if up then
    story := case new.license
      when 'silver' then 'Первая ступень позади. Чистая езда и уважение к соперникам принесли ' || public.pname(new) || ' лицензию Silver. Впереди более быстрые гонки и более плотные пелотоны.'
      when 'gold' then 'Золото не выдают за красивые глаза. ' || public.pname(new) || ' получает лицензию Gold: стабильный темп, чистые обгоны и холодная голова в борьбе сделали своё дело. Теперь пилот среди тех, на кого равняются.'
      else 'Выше уже некуда. ' || public.pname(new) || ' получает лицензию Platinum, высшую в федерации. Таких пилотов немного, и каждый из них заслужил это право круг за кругом.'
    end;
  else
    story := 'Лицензия ' || public.pname(new) || ' понижена с ' || was || ' до ' || lic || '. '
      || 'Решение принято по итогам выступлений и Safety Rating. Это не приговор: путь наверх открыт, и вернуть прежний класс можно чистой и ровной ездой.';
  end if;

  perform public.discord_post('licenses', jsonb_build_object(
    'title', public.pname(new) || case when up then ' — лицензия ' || lic else ' — лицензия понижена до ' || lic end,
    'description', story,
    'link', '/drivers/view/?id=' || new.id,
    'color', case when up then col else '#ef4444' end,
    'banner', case when up then 'license-up-' else 'license-down-' end || new.license::text,
    'thumb', new.avatar_url,
    'author', coalesce(team, 'Свободный агент'),
    'fields', jsonb_build_array(
      public.discord_field('Было', was),
      public.discord_field('Стало', lic),
      public.discord_field('Safety Rating', to_char(new.safety_rating, 'FM0.00')),
      public.discord_field('Рейтинг', new.rating::text),
      public.discord_field('Стартов в лиге', starts::text))));
  return null;
end $$;

drop trigger if exists profiles_license_discord on public.profiles;
create trigger profiles_license_discord after update of license on public.profiles
  for each row execute function public.discord_license_change();
