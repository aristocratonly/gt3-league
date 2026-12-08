-- 0020: титулы сезона
-- Чемпион, вице-чемпион, третий призёр и новичок года — по одному на сезон.
-- Объявления о титулах уходят в канал «объявления» с собственным баннером и торжественным текстом.

-- Если один титул вручён в сезоне дважды, оставляем самый ранний
delete from public.profile_awards a using public.profile_awards b
 where a.award_code = b.award_code and a.season_id = b.season_id and a.id > b.id
   and a.award_code in ('champion','vice_champion','third_place','rookie');

create unique index if not exists profile_awards_one_per_season
  on public.profile_awards(award_code, season_id)
  where award_code in ('champion','vice_champion','third_place','rookie') and season_id is not null;

create or replace function public.profile_awards_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare a public.awards; pr public.profiles; se public.seasons; tm public.teams;
  nm text; pts numeric; wins int; podiums int; starts int; poles int; banner text; body text; stats text; kicker text;
begin
  select * into a from public.awards where code = new.award_code;
  perform public.notify(new.profile_id, 'system', 'Новая награда: ' || a.title, a.description, '/drivers/view/?id=' || new.profile_id);
  if not a.manual then return new; end if;

  select * into pr from public.profiles where id = new.profile_id;
  select * into se from public.seasons where id = new.season_id;
  select * into tm from public.teams where id = pr.team_id;
  nm := public.pname(pr);

  if se.id is not null then
    select coalesce(sum(points), 0), count(*) filter (where finish_position = 1 and status = 'finished'),
           count(*) filter (where finish_position <= 3 and status = 'finished'), count(*) filter (where status <> 'dns')
      into pts, wins, podiums, starts
      from public.driver_points where profile_id = pr.id and season_id = se.id;
    select count(*) into poles from public.results r join public.events e on e.id = r.event_id
     where r.profile_id = pr.id and e.season_id = se.id and r.grid_position = 1;
    stats := case when starts > 0 then
        'За сезон — ' || starts || ' стартов, ' || trim(to_char(pts, 'FM999990.#')) || ' очков'
        || case when wins > 0 then ', ' || wins || ' побед' else '' end
        || case when podiums > 0 then ', ' || podiums || ' подиумов' else '' end
        || case when poles > 0 then ', ' || poles || ' поул-позиций' else '' end || '.'
      end;
  end if;

  banner := case a.code when 'champion' then 'title-champion' when 'vice_champion' then 'title-vice'
                        when 'third_place' then 'title-third' when 'team_champion' then 'title-constructors' else 'title-award' end;

  body := case a.code
    when 'champion' then
      'Сезон ' || coalesce('«' || se.name || '» ', '') || 'окончен, и у International Motorsport Federation есть чемпион.'
      || E'\n\n' || nm || coalesce(', пилот команды ' || tm.name || ',', '') || ' завоёвывает титул чемпиона IMF в личном зачёте. '
      || 'Это имя навсегда входит в историю лиги: оно будет стоять в списке чемпионов, пока существует федерация, '
      || 'и каждый, кто выйдет на старт после, будет гнаться именно за ним.'
      || coalesce(E'\n\n' || stats, '')
      || E'\n\n*Долгий сезон, десятки кругов и одна вершина. Её взял тот, кто был быстрее, точнее и твёрже всех.*'
      || E'\n\nСлава чемпиону.'
    when 'vice_champion' then
      nm || coalesce(' (' || tm.name || ')', '') || ' завершает сезон ' || coalesce('«' || se.name || '» ', '')
      || 'вторым в личном зачёте и становится вице-чемпионом IMF. Борьба за титул шла до последнего, и этот результат заслуживает уважения.'
      || coalesce(E'\n\n' || stats, '')
      || E'\n\nСледующий сезон — новый шанс подняться на самую вершину.'
    when 'third_place' then
      nm || coalesce(' (' || tm.name || ')', '') || ' замыкает тройку сильнейших сезона ' || coalesce('«' || se.name || '»', '')
      || ' и получает бронзу чемпионата.'
      || coalesce(E'\n\n' || stats, '')
      || E'\n\nМесто на пьедестале сезона — всегда результат большой работы. Поздравляем.'
    when 'team_champion' then
      coalesce(tm.name || ' выигрывает', 'Команда выигрывает') || ' Кубок конструкторов сезона ' || coalesce('«' || se.name || '»', '')
      || '. Трофей получает каждый, кто внёс вклад в победу, и среди них — ' || nm || '.'
      || coalesce(E'\n\n' || stats, '')
      || E'\n\nКомандная победа — самая честная: её нельзя выиграть в одиночку.'
    when 'rookie' then
      nm || ' признан лучшим новичком сезона ' || coalesce('«' || se.name || '»', '') || '. Первый год в лиге — и уже такое начало.'
      || coalesce(E'\n\n' || stats, '')
      || E'\n\nЗа этим именем стоит следить.'
    else
      'Лига вручает награду «' || a.title || '» пилоту ' || nm || coalesce(' (' || tm.name || ')', '') || '. ' || a.description || '.'
      || coalesce(E'\n\n' || stats, '')
    end
    || coalesce(E'\n\nСлово лиги: ' || new.note, '');

  perform public.discord_post('news', jsonb_build_object(
    'author', 'IMF · Официальное объявление', 'author_icon', public.discord_banner('icon'),
    'title', case a.code when 'champion' then nm || ' — чемпион IMF' || coalesce(' ' || se.name, '')
                         else a.title || coalesce(' · ' || se.name, '') || ': ' || nm end,
    'description', body,
    'thumb', pr.avatar_url, 'link', '/drivers/view/?id=' || new.profile_id,
    'color', case a.code when 'champion' then '#f5b301' when 'vice_champion' then '#cbd5e1' when 'third_place' then '#d97706' else coalesce(tm.color_primary, '#a78bfa') end,
    'banner', banner));
  return new;
end $$;
