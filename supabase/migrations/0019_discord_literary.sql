-- 0019: все сообщения лиги в Discord — в едином спокойном литературном стиле, без эмодзи и жирного.
-- Запускать после 0014–0017: переопределяет функции, на которые уже повешены триггеры.

create or replace function public.pname(p public.profiles) returns text
language sql immutable as $$
  select coalesce(nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.display_name, p.username)
$$;

-- ---------- Тест канала ----------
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
                when 'stewards' then 'решения стюардов' when 'info' then 'информация' else 'трансферы' end
      || '», будет появляться здесь само.',
    'link', '/', 'color', '#22c55e', 'banner', 'test'));
end $$;

-- ---------- Новости и итоги этапа ----------
create or replace function public.discord_news() returns trigger
language plpgsql security definer set search_path = public as $$
declare e public.events; trk public.tracks; r record; i int := 0; winner_avatar text; fl record; n int; author text;
  podium text := ''; win text; story text;
begin
  select null::text as who, null::bigint as best_lap_ms into fl;
  if new.kind = 'recap' and new.event_id is not null then
    select * into e from public.events where id = new.event_id;
    select * into trk from public.tracks where id = e.track_id;
    if e.race_type = 'sprint' then
      for r in
        select public.pname(p) as who, p.avatar_url, t.name as team, res.points
          from public.results res join public.profiles p on p.id = res.profile_id left join public.teams t on t.id = res.team_id
         where res.event_id = e.id and res.status = 'finished' and res.finish_position between 1 and 3 order by res.finish_position
      loop
        i := i + 1;
        if i = 1 then winner_avatar := r.avatar_url; win := r.who || coalesce(' (' || r.team || ')', ''); end if;
        podium := podium || i || '. ' || r.who || coalesce(', ' || r.team, '') || ' — ' || r.points::int || ' очк.' || E'\n';
      end loop;
      select public.pname(p) as who, res.best_lap_ms into fl
        from public.results res join public.profiles p on p.id = res.profile_id
       where res.event_id = e.id and res.best_lap_ms is not null order by res.best_lap_ms limit 1;
      select count(*) into n from public.results where event_id = e.id and status <> 'dns';
    else
      for r in
        select c.name as who, t.name as team, cr.points
          from public.crew_results cr join public.crews c on c.id = cr.crew_id left join public.teams t on t.id = cr.team_id
         where cr.event_id = e.id and cr.status = 'finished' and cr.finish_position between 1 and 3 order by cr.finish_position
      loop
        i := i + 1;
        if i = 1 then win := 'экипаж ' || r.who || coalesce(' (' || r.team || ')', ''); end if;
        podium := podium || i || '. ' || r.who || coalesce(', ' || r.team, '') || ' — ' || r.points::int || ' очк.' || E'\n';
      end loop;
      select count(*) into n from public.crew_results where event_id = e.id and status <> 'dns';
    end if;
    story := case when win is not null
      then 'На трассе ' || coalesce(trk.name, '') || ' стартовали ' || n || case when e.race_type = 'sprint' then ' пилотов' else ' экипажей' end
           || ', и победа досталась: ' || win || '. Поздравляем победителя и всех, кто поднялся на подиум.'
      else 'Этап завершён, результаты опубликованы на сайте.' end;
    perform public.discord_post('results', jsonb_build_object(
      'title', 'Итоги этапа ' || e.round || ': ' || e.title,
      'description', story,
      'link', '/events/view/?id=' || e.id, 'color', '#eab308', 'banner', 'results', 'thumb', winner_avatar,
      'fields', jsonb_build_array(
        public.discord_field('Подиум', nullif(rtrim(podium, E'\n'), ''), false),
        public.discord_field('Лучший круг', case when fl.who is not null then fl.who || ', ' || public.fmt_lap(fl.best_lap_ms) end),
        public.discord_field('Формат', case when e.race_type = 'endurance' then 'Выносливость' else 'Спринт' end),
        public.discord_field('Дата', public.ts(e.starts_at, 'D')))));
  else
    select public.pname(p) into author from public.profiles p where id = new.author_id;
    perform public.discord_post('news', jsonb_build_object(
      'title', new.title,
      'description', left(new.body, 1800) || case when length(new.body) > 1800 then '…' else '' end
        || E'\n\n[Читать на сайте](' || public.site_url('/news/view/?id=' || new.id) || ')',
      'link', '/news/view/?id=' || new.id, 'color', '#dc2626',
      'image', case when new.cover_url ~ '^https?://' then new.cover_url when coalesce(new.cover_url, '') <> '' then public.site_url('/' || ltrim(new.cover_url, '/')) end,
      'banner', 'news',
      'author', coalesce(author, 'Администрация лиги')));
  end if;
  return null;
end $$;

-- ---------- Регламент ----------
create or replace function public.discord_rules() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.discord_post('news', jsonb_build_object(
    'title', 'Новая редакция регламента — ' || new.version,
    'description', 'Администрация лиги утвердила новую редакцию спортивного регламента. Вот что изменилось:'
      || E'\n\n' || new.summary
      || E'\n\nИзменения вступают в силу со следующего этапа. Полный текст — в [регламенте на сайте](' || public.site_url('/rules/') || ').',
    'link', '/rules/#changes', 'color', '#3b82f6', 'banner', 'rules'));
  return null;
end $$;

-- ---------- Стюарды ----------
create or replace function public.discord_penalty() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.profiles; ev public.events; tn text; lbl text;
begin
  select * into p from public.profiles where id = new.profile_id;
  select * into ev from public.events where id = new.event_id;
  select name into tn from public.teams where id = coalesce((select team_id from public.results where event_id = new.event_id and profile_id = new.profile_id), p.team_id);
  lbl := case new.kind when 'warning' then 'предупреждение' when 'time' then 'прибавку ' || coalesce(new.value,0) || ' с к времени гонки'
    when 'points' then 'снятие ' || coalesce(new.value,0) || ' очков' when 'sr' then 'снижение Safety Rating на ' || coalesce(new.value,0)
    when 'dsq' then 'дисквалификацию на этапе' when 'ban' then 'отстранение от лиги'
    when 'fine' then 'денежный штраф команде в размере ' || public.fmt_eur(coalesce(new.value,0)) else new.kind end;
  perform public.discord_post('stewards', jsonb_build_object(
    'title', 'Решение стюардов',
    'description', 'По итогам этапа ' || ev.round || ' «' || ev.title || '» стюарды назначили ' || public.pname(p)
      || coalesce(' (' || tn || ')', '') || ' ' || lbl || '.'
      || E'\n\nОснование: ' || new.reason
      || case when new.protest_id is not null then E'\n\nРешение принято по протесту № ' || new.protest_id || '.' else '' end,
    'link', '/events/view/?id=' || new.event_id, 'color', '#f59e0b', 'banner', 'stewards', 'thumb', p.avatar_url));
  return null;
end $$;

create or replace function public.discord_protest() returns trigger
language plpgsql security definer set search_path = public as $$
declare a public.profiles; b public.profiles; ev public.events; acc boolean;
begin
  if new.status is not distinct from old.status or new.status not in ('accepted','rejected') then return null; end if;
  acc := new.status = 'accepted';
  select * into a from public.profiles where id = new.author_id;
  select * into b from public.profiles where id = new.accused_id;
  select * into ev from public.events where id = new.event_id;
  perform public.discord_post('stewards', jsonb_build_object(
    'title', 'Протест № ' || new.id || case when acc then ' принят' else ' отклонён' end,
    'description', 'Протест от ' || public.pname(a) || coalesce(' в отношении ' || public.pname(b), '')
      || ' по эпизоду этапа ' || ev.round || ' «' || ev.title || '»' || coalesce(' на ' || new.lap || '-м круге', '') || '. '
      || case when acc then 'Рассмотрев материалы, стюарды признали протест обоснованным.' else 'Рассмотрев материалы, стюарды не нашли оснований для наказания.' end
      || coalesce(E'\n\nРешение: ' || new.decision, '')
      || case when new.video_url ~ '^https?://' then E'\n\n[Видео эпизода](' || new.video_url || ')' else '' end,
    'link', '/events/view/?id=' || new.event_id, 'color', case when acc then '#ef4444' else '#71717a' end, 'banner', 'protest',
    'thumb', b.avatar_url));
  return null;
end $$;

-- ---------- Трансферы ----------
create or replace function public.discord_contract() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.profiles; tm public.teams; n int;
begin
  if new.status <> 'active' then return null; end if;
  select * into p from public.profiles where id = new.profile_id;
  select * into tm from public.teams where id = new.team_id;
  select count(*) into n from public.contracts where team_id = new.team_id and status = 'active';
  perform public.discord_post('transfers', jsonb_build_object(
    'title', public.pname(p) || ' — новый пилот ' || tm.name,
    'description', tm.name || ' объявляет о подписании контракта с ' || public.pname(p)
      || case when new.role = 'reserve' then ' на место резервного пилота' else ' в основной состав' end
      || case when new.ends_at is not null then '. Соглашение рассчитано до ' || to_char(new.ends_at, 'DD.MM.YYYY') || '.' else '. Контракт бессрочный.' end
      || E'\n\nПилот выступает с лицензией ' || initcap(p.license::text) || ', его Safety Rating — ' || to_char(p.safety_rating, 'FM0.00')
      || ', рейтинг — ' || p.rating || '. Теперь в команде ' || n || ' из ' || coalesce(tm.max_drivers, 4) || ' пилотов.'
      || E'\n\nДобро пожаловать в команду.',
    'link', '/drivers/view/?id=' || new.profile_id, 'color', tm.color_primary, 'banner', 'transfers',
    'author', tm.name, 'thumb', p.avatar_url));
  return null;
end $$;

create or replace function public.discord_contract_end() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.profiles; tm public.teams;
begin
  if not (old.status = 'active' and new.status = 'ended' and new.ended_reason in ('driver_left','released')) then return null; end if;
  select * into p from public.profiles where id = new.profile_id;
  select * into tm from public.teams where id = new.team_id;
  perform public.discord_post('transfers', jsonb_build_object(
    'title', public.pname(p) || ' покидает ' || tm.name,
    'description', case new.ended_reason
        when 'driver_left' then public.pname(p) || ' покидает ' || tm.name || ' по собственному решению.'
        else tm.name || ' и ' || public.pname(p) || ' расстаются: команда расторгла контракт.' end
      || ' Совместный путь длился с ' || to_char(new.starts_at, 'DD.MM.YYYY') || ' по ' || to_char(coalesce(new.ended_at, now()), 'DD.MM.YYYY') || '.'
      || E'\n\nТеперь пилот — свободный агент и открыт для предложений других команд.',
    'link', '/drivers/view/?id=' || new.profile_id, 'color', '#71717a', 'banner', 'leave', 'thumb', p.avatar_url));
  return null;
end $$;

-- ---------- Календарь ----------
create or replace function public.discord_event_new() returns trigger
language plpgsql security definer set search_path = public as $$
declare trk public.tracks; endu boolean := new.race_type = 'endurance';
begin
  select * into trk from public.tracks where id = new.track_id;
  perform public.discord_post('calendar', jsonb_build_object(
    'title', 'Этап ' || new.round || ': ' || new.title,
    'description', 'В календаре сезона новый этап. '
      || case when endu then 'Это гонка на выносливость: экипажи от ' || new.crew_min || ' до ' || new.crew_max || ' пилотов будут делить одну машину, а каждый должен провести за рулём не меньше ' || new.min_drive_pct || '% дистанции.'
              else 'Это спринт, где каждый пилот выступает сам за себя.' end
      || E'\n\nМесто действия — ' || coalesce(trk.name, 'трасса уточняется')
      || case when trk.length_km is not null then ', круг длиной ' || trk.length_km || ' км' else '' end || '. '
      || 'Старт ' || public.ts(new.starts_at, 'F') || ', то есть ' || public.ts(new.starts_at, 'R') || '.'
      || case when new.duration_min is not null then ' Продолжительность гонки — ' || new.duration_min || ' минут.' else '' end
      || E'\n\n' || case when endu then 'Экипаж заявляет директор команды в своём кабинете.'
                         else '[Записаться на этап](' || public.site_url('/events/view/?id=' || new.id) || ') могут пилоты команд лиги.' end,
    'link', '/events/view/?id=' || new.id, 'color', case when endu then '#0ea5e9' else '#dc2626' end, 'banner', 'calendar',
    'image', case when trk.image_url ~ '^https?://' then trk.image_url end));
  return null;
end $$;

create or replace function public.send_race_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare e record; n int := 0; cnt int; names text;
begin
  for e in
    select ev.*, t.name as track from public.events ev left join public.tracks t on t.id = ev.track_id
     where ev.status = 'scheduled' and ev.reminded_at is null
       and ev.starts_at between now() and now() + interval '65 minutes'
  loop
    perform public.notify(x.pid, 'entry', 'Старт через час: ' || e.title,
      'Заходите на сервер заранее. Ссылка — на странице этапа.', '/events/view/?id=' || e.id)
      from (select profile_id as pid from public.event_entries where event_id = e.id and status = 'confirmed'
            union select profile_id from public.crew_entry_drivers where event_id = e.id) x;
    select count(*), string_agg(public.pname(p), ', ' order by p.race_number)
      into cnt, names
      from (select profile_id from public.event_entries where event_id = e.id and status = 'confirmed'
            union select profile_id from public.crew_entry_drivers where event_id = e.id) y join public.profiles p on p.id = y.profile_id;
    perform public.discord_post('calendar', jsonb_build_object(
      'title', 'Через час — старт этапа ' || e.round,
      'description', e.title || coalesce(', ' || e.track, '') || '. Старт ' || public.ts(e.starts_at, 'R') || ', в ' || public.ts(e.starts_at, 't') || '.'
        || E'\n\nК гонке допущено ' || cnt || ' пилотов. Заходите на сервер заранее: ссылка ждёт вас на странице этапа.'
        || case when names is not null then E'\n\nНа старте: ' || left(names, 1500) || '.' else '' end,
      'link', '/events/view/?id=' || e.id, 'color', '#22c55e', 'banner', 'reminder'));
    update public.events set reminded_at = now() where id = e.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.send_race_reminders() from public, anon, authenticated;

-- ---------- Трансферные окна ----------
create or replace function public.transfer_window_embed(w public.transfer_windows, stage text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s text;
begin
  select name into s from public.seasons where id = w.season_id;
  return jsonb_build_object(
    'title', case stage when 'announce' then 'Объявлено трансферное окно'
                        when 'open' then 'Трансферное окно открыто' else 'Трансферное окно закрыто' end,
    'description', case stage
      when 'announce' then 'Администрация лиги объявляет даты окна «' || w.title || '»' || coalesce(' в сезоне ' || s, '') || '. '
        || 'Оно откроется ' || public.ts(w.opens_at, 'f') || ' и продлится до ' || public.ts(w.closes_at, 'f') || '.'
        || E'\n\nВ эти дни директора смогут укреплять составы, а пилоты — менять команды. Самое время присмотреться к рынку.'
      when 'open' then 'Окно «' || w.title || '» открыто. С этой минуты директора могут приглашать пилотов, а пилоты — принимать предложения и подавать заявки.'
        || E'\n\nРынок закроется ' || public.ts(w.closes_at, 'R') || '. Успейте сделать свой ход.'
      else 'Окно «' || w.title || '» закрыто, составы команд зафиксированы. Следующие переходы станут возможны только в новое окно.'
        || E'\n\nПилоты, ещё не стартовавшие в этом сезоне, по-прежнему могут подписать контракт в любое время.' end,
    'color', case stage when 'open' then '#10b981' when 'close' then '#6b7280' else '#f59e0b' end,
    'link', '/transfers/', 'banner', 'window-' || stage);
end $$;

-- ---------- Награды, выданные лигой ----------
create or replace function public.profile_awards_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare a public.awards; pr public.profiles; s text;
begin
  select * into a from public.awards where code = new.award_code;
  perform public.notify(new.profile_id, 'system', 'Новая награда: ' || a.title, a.description,
    '/drivers/view/?id=' || new.profile_id);
  if a.manual then
    select * into pr from public.profiles where id = new.profile_id;
    select name into s from public.seasons where id = new.season_id;
    perform public.discord_post('results', jsonb_build_object(
      'title', a.title || coalesce(' — ' || s, ''),
      'description', 'Лига вручает награду «' || a.title || '» пилоту ' || public.pname(pr) || '. ' || a.description || '.'
        || coalesce(E'\n\n' || new.note, '')
        || E'\n\nПоздравляем.',
      'thumb', pr.avatar_url, 'link', '/drivers/view/?id=' || new.profile_id,
      'color', '#f5b301', 'banner', 'results'));
  end if;
  return new;
end $$;

-- ---------- Новый директор команды ----------
create or replace function public.teams_director_discord() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  d public.profiles; prev public.profiles; s public.seasons;
  banner text; dname text; roster text; nroster int; place int; pts numeric; nteams int;
  wins_all int; podiums_all int; titles text; sponsors text; budget numeric;
  hello text; wish text; state text;
begin
  if new.owner_id is null or (tg_op = 'UPDATE' and new.owner_id is not distinct from old.owner_id) then
    return null;
  end if;
  select * into d from public.profiles where id = new.owner_id;
  if tg_op = 'UPDATE' and old.owner_id is not null then
    select * into prev from public.profiles where id = old.owner_id;
  end if;
  select * into s from public.seasons where is_active limit 1;
  dname := public.pname(d);
  banner := case when new.slug in ('mustang','mclaren','corvette','mercedes','lamborghini','ferrari','bmw','porsche')
                 then 'director-' || new.slug else 'director' end;

  select count(*), string_agg(public.pname(p) || case when c.role = 'reserve' then ' (резерв)' else '' end, ', ' order by c.role, c.created_at)
    into nroster, roster
    from public.contracts c join public.profiles p on p.id = c.profile_id
   where c.team_id = new.id and c.status = 'active';

  if s.id is not null then
    with t as (select team_id, total_points, rank() over (order by total_points desc) as rk
                 from public.constructors_standings where season_id = s.id)
    select rk, total_points into place, pts from t where team_id = new.id;
    select count(*) into nteams from public.teams where status = 'active';
    select balance into budget from public.team_balances where team_id = new.id and season_id = s.id;
    select string_agg(sp.name, ', ') into sponsors
      from public.team_sponsors ts join public.sponsors sp on sp.id = ts.sponsor_id
     where ts.team_id = new.id and ts.season_id = s.id;
  end if;
  select coalesce(sum(wins), 0), coalesce(sum(podiums), 0) into wins_all, podiums_all
    from public.constructors_standings where team_id = new.id;
  select string_agg(distinct se.name, ', ') into titles
    from public.profile_awards pa
    join public.team_history th on th.profile_id = pa.profile_id and th.team_id = new.id
    join public.seasons se on se.id = pa.season_id
   where pa.award_code = 'team_champion';

  hello := (array[
    'В истории команды открывается новая глава.',
    'У команды новый человек у руля.',
    'Паддок встречает нового руководителя.',
    'Смена командования — и новый виток истории.'
  ])[1 + floor(random() * 4)::int];
  wish := (array[
    'Пусть пит-стопы будут быстрыми, стратегия — точной, а шампанское на подиуме — частым гостем.',
    'Желаем сильного состава, чистых гонок и первых строчек в таблице.',
    'Пусть каждый поворот приближает к титулу, а соперники чаще видят только задний антикрыло.',
    'Удачи на трассе и за стеной боксов. Пусть этот сезон запомнится надолго.'
  ])[1 + floor(random() * 4)::int];

  -- положение команды — прозой, с заменами, когда данных нет
  state := case
      when s.id is null then 'Сейчас межсезонье — лучшее время, чтобы спокойно собрать команду под будущие победы.'
      when place is not null then 'В сезоне «' || s.name || '» команда идёт ' || place || '-й из ' || nteams
        || ', набрав ' || trim(to_char(pts, 'FM999990.#')) || ' очков.'
      else 'В сезоне «' || s.name || '» команда ещё не открыла счёт, и вся борьба впереди.' end
    || ' ' || case when nroster > 0 then 'В составе ' || nroster || ' из ' || coalesce(new.max_drivers, 4) || ': ' || roster || '.'
                   else 'Кокпиты пока пустуют: новому директору предстоит собрать состав с чистого листа.' end
    || ' ' || case when wins_all > 0 then 'За плечами команды ' || wins_all || ' побед и ' || podiums_all || ' подиумов.'
                   when podiums_all > 0 then 'Побед пока нет, но ' || podiums_all || ' подиумов показывают, что она близко.'
                   else 'Первой победы команда ещё ждёт — и именно её будут помнить дольше всех.' end
    || ' ' || case when titles is not null then 'В витрине — Кубок конструкторов (' || titles || ').'
                   else 'Витрина с трофеями пока пуста, и место для первого кубка уже готово.' end
    || case when budget is not null then ' Бюджет команды — ' || public.fmt_eur(budget)
              || case when sponsors is not null then ', её поддерживают ' || sponsors || '.' else ', а места для спонсоров ещё свободны.' end
            else '' end;

  perform public.notify(new.owner_id, 'team', 'Вы назначены директором ' || new.name,
    'Поздравляем. Кабинет команды открыт: состав, экипажи, финансы и заявки.', '/team-panel/');

  perform public.discord_post('news', jsonb_build_object(
    'author', 'IMF · Официальное объявление',
    'author_icon', public.discord_banner('icon'),
    'title', new.name || ' — новый директор команды',
    'description',
      hello || E'\n\n'
      || 'International Motorsport Federation объявляет о назначении ' || dname || ' на пост директора команды ' || new.name
      || coalesce(', выступающей на ' || new.car_brand, '') || '.'
      || case when prev.id is not null then ' Эстафета переходит от ' || public.pname(prev) || ' — лига благодарит за проделанную работу.' else '' end
      || E'\n\n' || state
      || E'\n\n*' || wish || '*'
      || E'\n\nПоздравляем, ' || dname || '.',
    'thumb', d.avatar_url,
    'link', '/teams/view/?id=' || new.id,
    'color', new.color_primary,
    'banner', banner));
  return null;
end $$;
