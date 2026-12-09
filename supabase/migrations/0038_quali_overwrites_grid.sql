-- 0038: решётка из квалификации всегда перезаписывает старт в результатах этапа.
-- Раньше старт подставлялся только в пустые ячейки, и вписанные заранее позиции расходились с квалификацией.
create or replace function public.publish_qualifying(ev uuid, rows jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare e public.events; trk public.tracks; first_pub boolean; pole record; grid text := ''; gr record; n int;
begin
  if not public.is_race_director() then raise exception 'Только директор гонки'; end if;
  select * into e from public.events where id = ev;
  if e.race_type <> 'sprint' then raise exception 'Квалификация проводится только на спринте'; end if;
  first_pub := e.quali_published_at is null;
  delete from public.qualifying where event_id = ev;
  insert into public.qualifying (event_id, profile_id, lap_ms, position)
    select ev, (x ->> 'profile_id')::uuid, nullif(x ->> 'lap_ms', '')::int,
           row_number() over (order by nullif(x ->> 'lap_ms', '')::int nulls last)
      from jsonb_array_elements(rows) x;
  update public.events set quali_published_at = now() where id = ev;
  -- стартовая решётка из квалификации — источник правды для старта в результатах
  update public.results r set grid_position = q.position from public.qualifying q
   where r.event_id = ev and q.event_id = ev and q.profile_id = r.profile_id and r.grid_position is distinct from q.position;

  if not first_pub then return; end if;
  select * into trk from public.tracks where id = e.track_id;
  select public.pname(p) as who, p.avatar_url, t.name as team, q.lap_ms into pole
    from public.qualifying q join public.profiles p on p.id = q.profile_id left join public.teams t on t.id = p.team_id
   where q.event_id = ev and q.position = 1 and q.lap_ms is not null;
  for gr in
    select q.position, public.pname(p) as who, q.lap_ms from public.qualifying q join public.profiles p on p.id = q.profile_id
     where q.event_id = ev and q.lap_ms is not null order by q.position limit 10
  loop
    grid := grid || gr.position || '. ' || gr.who || ' — ' || public.fmt_lap(gr.lap_ms) || E'\n';
  end loop;
  select count(*) into n from public.qualifying where event_id = ev and lap_ms is not null;
  if pole.who is null then return; end if;
  perform public.notify(x.profile_id, 'entry', 'Квалификация: P' || x.position, e.title || ' — ваша стартовая позиция определена.', '/events/view/?id=' || ev)
    from public.qualifying x where x.event_id = ev;
  perform public.discord_post('results', jsonb_build_object(
    'title', 'Квалификация этапа ' || e.round || ': поул у ' || pole.who,
    'description', 'Квалификация на трассе ' || coalesce(trk.name, '') || ' завершена. Быстрее всех круг прошёл '
      || pole.who || coalesce(' (' || pole.team || ')', '') || ' — ' || public.fmt_lap(pole.lap_ms)
      || '. С первой позиции стартует тот, кто обошёл весь пелотон из ' || n || ' машин.'
      || E'\n\nСтартовая решётка:\n' || rtrim(grid, E'\n')
      || E'\n\nСтарт гонки ' || public.ts(e.starts_at, 'R') || '.',
    'link', '/events/view/?id=' || ev, 'color', '#a855f7', 'banner', 'quali', 'thumb', pole.avatar_url));
end $$;
grant execute on function public.publish_qualifying(uuid, jsonb) to authenticated;

-- уже опубликованные этапы: выровнять старт по квалификации
update public.results r set grid_position = q.position
  from public.qualifying q
 where q.event_id = r.event_id and q.profile_id = r.profile_id and r.grid_position is distinct from q.position;
