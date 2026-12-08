-- 0016: назначение директора команды → торжественное объявление в Discord (канал «news») + уведомление
-- Поздравление, пожелание, текущее положение команды: место и очки в сезоне, состав, титулы, бюджет, спонсоры.
-- Если данных нет — красивые заглушки.
create or replace function public.teams_director_discord() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  d public.profiles; prev public.profiles; s public.seasons;
  banner text; dname text; roster text; titles text; sponsors text; standing text; record text;
  budget numeric; place int; pts numeric; nteams int; wins_all int; podiums_all int; nroster int;
  wish text; hello text;
begin
  if new.owner_id is null or (tg_op = 'UPDATE' and new.owner_id is not distinct from old.owner_id) then
    return null;
  end if;
  select * into d from public.profiles where id = new.owner_id;
  if tg_op = 'UPDATE' and old.owner_id is not null then
    select * into prev from public.profiles where id = old.owner_id;
  end if;
  select * into s from public.seasons where is_active limit 1;
  dname := coalesce(nullif(trim(coalesce(d.first_name, '') || ' ' || coalesce(d.last_name, '')), ''), d.display_name, d.username);
  banner := case when new.slug in ('mustang','mclaren','corvette','mercedes','lamborghini','ferrari','bmw','porsche')
                 then 'director-' || new.slug else 'director' end;

  -- Состав
  select count(*), string_agg(
           public.flag_emoji(p.country) || ' **' || coalesce(nullif(trim(coalesce(p.first_name,'') || ' ' || coalesce(p.last_name,'')), ''), p.display_name, p.username) || '**'
           || case when p.race_number is not null then ' `#' || p.race_number || '`' else '' end
           || case when c.role = 'reserve' then ' · резерв' else '' end,
           E'\n' order by c.role, c.created_at)
    into nroster, roster
    from public.contracts c join public.profiles p on p.id = c.profile_id
   where c.team_id = new.id and c.status = 'active';
  roster := coalesce(roster, '*Кокпиты свободны — директор собирает состав с чистого листа. Пилоты, ваш час!*');

  -- Положение в сезоне
  if s.id is not null then
    with t as (
      select team_id, total_points, rank() over (order by total_points desc) as rk
        from public.constructors_standings where season_id = s.id
    ) select rk, total_points into place, pts from t where team_id = new.id;
    select count(*) into nteams from public.teams where status = 'active';
    standing := case when place is not null
      then (case place when 1 then '🥇 ' when 2 then '🥈 ' when 3 then '🥉 ' else '' end)
           || '**P' || place || '** из ' || nteams || ' · **' || trim(to_char(pts, 'FM999990.#')) || '** очк.'
           || E'\n' || s.name
      else '*' || s.name || ' — команда ещё не открыла счёт. Всё впереди.*' end;
    select balance into budget from public.team_balances where team_id = new.id and season_id = s.id;
    select string_agg(sp.name, ' · ') into sponsors
      from public.team_sponsors ts join public.sponsors sp on sp.id = ts.sponsor_id
     where ts.team_id = new.id and ts.season_id = s.id;
  else
    standing := '*Межсезонье — идеальное время строить чемпионскую команду.*';
  end if;

  -- Рекорд за всю историю
  select coalesce(sum(wins), 0), coalesce(sum(podiums), 0) into wins_all, podiums_all
    from public.constructors_standings where team_id = new.id;
  record := case when wins_all + podiums_all > 0
    then '🏆 Побед: **' || wins_all || '** · 🍾 Подиумов: **' || podiums_all || '**'
    else '*Первая победа ещё не завоёвана — и именно её будут помнить вечно.*' end;

  -- Титулы (Кубки конструкторов, выданные пилотам команды)
  select string_agg(distinct '🏆 Кубок конструкторов · ' || se.name, E'\n') into titles
    from public.profile_awards pa
    join public.team_history th on th.profile_id = pa.profile_id and th.team_id = new.id
    join public.seasons se on se.id = pa.season_id
   where pa.award_code = 'team_champion';
  titles := coalesce(titles, '*Витрина пуста — место для первого кубка уже готово.*');

  hello := (array[
    'Встречайте нового человека у руля!',
    'Новая эпоха начинается сегодня.',
    'Паддок, внимание: у команды новый лидер.',
    'Смена командования. История продолжается.'
  ])[1 + floor(random() * 4)::int];
  wish := (array[
    'Пусть пит-стопы будут быстрыми, стратегия — безошибочной, а шампанское на подиуме — частым. 🍾',
    'Желаем сильного состава, чистых гонок и кубков в витрине. Вперёд, к титулу! 🏆',
    'Пусть каждый поворот приближает к чемпионству, а соперники видят только задний антикрыло. 🏁',
    'Удачи на трассе и за стеной боксов. Пусть этот сезон станет легендарным! 🔥'
  ])[1 + floor(random() * 4)::int];

  perform public.notify(new.owner_id, 'team', '👔 Вы назначены директором ' || new.name,
    'Поздравляем! Кабинет команды открыт: состав, экипажи, финансы и заявки.', '/team-panel/');

  perform public.discord_post('news', jsonb_build_object(
    'author', 'IMF · ОФИЦИАЛЬНОЕ ОБЪЯВЛЕНИЕ',
    'author_icon', public.discord_banner('icon'),
    'title', '👔  ' || upper(new.name) || '  ·  НОВЫЙ ДИРЕКТОР КОМАНДЫ',
    'description',
      '## ' || hello || E'\n'
      || 'International Motorsport Federation с гордостью объявляет: **' || dname || '** '
      || public.flag_emoji(d.country) || ' назначен директором команды **' || new.name || '**'
      || coalesce(' (' || new.car_brand || ')', '') || '.'
      || case when prev.id is not null
           then E'\n\nЭстафету принимает у **' || coalesce(prev.display_name, prev.username) || '** — спасибо за работу на этом посту! 🤝'
           else '' end
      || E'\n\n> ' || wish
      || E'\n\n🎉 **Поздравляем, ' || dname || '!**',
    'thumb', d.avatar_url,
    'link', '/teams/view/?id=' || new.id,
    'color', new.color_primary,
    'banner', banner,
    'fields', jsonb_build_array(
      public.discord_field('👔 Директор', dname || E'\n@' || d.username),
      public.discord_field('🏎️ Машина', coalesce(new.car_brand, '—')),
      public.discord_field('📊 Положение', standing),
      public.discord_field('👥 Состав' || case when nroster > 0 then ' · ' || nroster || '/' || coalesce(new.max_drivers, 4) else '' end, roster, false),
      public.discord_field('📜 Достижения', record, false),
      public.discord_field('🏆 Титулы', titles, false),
      public.discord_field('💶 Бюджет', case when budget is not null then public.fmt_eur(budget) else '*Ожидает старта сезона*' end),
      public.discord_field('🤝 Спонсоры', coalesce(sponsors, '*Открыты к партнёрству*'))
    )));
  return null;
end $$;

drop trigger if exists teams_director_discord on public.teams;
create trigger teams_director_discord after insert or update of owner_id on public.teams
  for each row execute function public.teams_director_discord();
