-- 0016: назначение директора команды → Discord (канал «news» — объявления) + уведомление
create or replace function public.teams_director_discord() returns trigger
language plpgsql security definer set search_path = public as $$
declare d public.profiles; prev public.profiles; banner text;
begin
  if new.owner_id is null or (tg_op = 'UPDATE' and new.owner_id is not distinct from old.owner_id) then
    return null;
  end if;
  select * into d from public.profiles where id = new.owner_id;
  if tg_op = 'UPDATE' and old.owner_id is not null then
    select * into prev from public.profiles where id = old.owner_id;
  end if;
  banner := case when new.slug in ('mustang','mclaren','corvette','mercedes','lamborghini','ferrari','bmw','porsche')
                 then 'director-' || new.slug else 'director' end;

  perform public.notify(new.owner_id, 'team', '👔 Вы назначены директором ' || new.name,
    'Кабинет команды открыт: состав, экипажи, финансы и заявки.', '/team-panel/');

  perform public.discord_post('news', jsonb_build_object(
    'author', new.name, 'author_icon', case when new.logo_url ~* '\.png$' then public.site_url('/' || new.logo_url) end,
    'title', '👔 Новый директор команды ' || new.name,
    'description', '**' || coalesce(d.display_name, d.username) || '** возглавил' ||
      ' команду **' || new.name || '**' ||
      case when prev.id is not null then ', сменив на посту **' || coalesce(prev.display_name, prev.username) || '**.' else '.' end ||
      E'\nУдачи в новом сезоне! 🏁',
    'thumb', d.avatar_url,
    'link', '/teams/view/?id=' || new.id,
    'color', new.color_primary,
    'banner', banner,
    'fields', jsonb_build_array(
      public.discord_field('Директор', public.flag_emoji(d.country) || ' ' || coalesce(d.display_name, d.username) || ' · @' || d.username),
      public.discord_field('Машина', new.car_brand),
      public.discord_field('Предшественник', coalesce(prev.display_name, prev.username))
    )));
  return null;
end $$;

drop trigger if exists teams_director_discord on public.teams;
create trigger teams_director_discord after insert or update of owner_id on public.teams
  for each row execute function public.teams_director_discord();
