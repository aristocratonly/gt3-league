-- 0021: закрытие сезона, заявки на пост директора, квалификация, голосование «Пилот дня», прогнозы на подиум.
-- Запускать после 0020.

-- ============================================================
-- 1. Закрытие сезона
-- ============================================================
create or replace function public.season_close(s uuid, champion uuid, vice uuid, third uuid, team uuid, rookie uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  if not exists (select 1 from public.seasons where id = s) then raise exception 'Сезон не найден'; end if;
  -- Кубок конструкторов — всем, кто набирал очки за команду в этом сезоне
  if team is not null then
    insert into public.profile_awards (profile_id, award_code, season_id)
      select distinct profile_id, 'team_champion', s from public.driver_points
       where season_id = s and team_id = team and points > 0
      on conflict do nothing;
  end if;
  if rookie is not null then insert into public.profile_awards (profile_id, award_code, season_id) values (rookie, 'rookie', s) on conflict do nothing; end if;
  if third is not null then insert into public.profile_awards (profile_id, award_code, season_id) values (third, 'third_place', s) on conflict do nothing; end if;
  if vice is not null then insert into public.profile_awards (profile_id, award_code, season_id) values (vice, 'vice_champion', s) on conflict do nothing; end if;
  if champion is not null then insert into public.profile_awards (profile_id, award_code, season_id) values (champion, 'champion', s) on conflict do nothing; end if;
  update public.seasons set is_active = false, ends_on = coalesce(ends_on, current_date) where id = s;
end $$;
grant execute on function public.season_close(uuid, uuid, uuid, uuid, uuid, uuid) to authenticated;

-- ============================================================
-- 2. Заявки на пост директора существующей команды
-- ============================================================
create table if not exists public.director_applications (
  id bigint generated always as identity primary key,
  team_id uuid not null references public.teams(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  message text not null,
  status text not null default 'pending' check (status in ('pending','accepted','rejected','cancelled')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index if not exists director_apps_one_pending on public.director_applications(profile_id) where status = 'pending';
alter table public.director_applications enable row level security;
drop policy if exists "da read" on public.director_applications;
create policy "da read" on public.director_applications for select using (auth.uid() = profile_id or public.is_admin() or public.is_moderator());

create or replace function public.apply_director(t uuid, msg text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Войдите на сайт'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and onboarded) then raise exception 'Сначала заполните профиль'; end if;
  if exists (select 1 from public.teams where owner_id = auth.uid()) then raise exception 'Вы уже руководите командой'; end if;
  if not exists (select 1 from public.teams where id = t and status = 'active' and owner_id is null) then
    raise exception 'У этой команды уже есть директор';
  end if;
  if length(trim(coalesce(msg, ''))) < 20 then raise exception 'Расскажите о себе хотя бы в паре предложений'; end if;
  insert into public.director_applications (team_id, profile_id, message) values (t, auth.uid(), trim(msg));
exception when unique_violation then
  raise exception 'У вас уже есть заявка на рассмотрении';
end $$;

create or replace function public.cancel_director_application(a bigint)
returns void language sql security definer set search_path = public as $$
  update public.director_applications set status = 'cancelled', decided_at = now()
   where id = a and profile_id = auth.uid() and status = 'pending'
$$;

create or replace function public.decide_director_application(a bigint, accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare q public.director_applications; tn text;
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  select * into q from public.director_applications where id = a for update;
  if q.id is null or q.status <> 'pending' then raise exception 'Заявка уже рассмотрена'; end if;
  select name into tn from public.teams where id = q.team_id;
  if not accept then
    update public.director_applications set status = 'rejected', decided_at = now() where id = a;
    perform public.notify(q.profile_id, 'team', 'Заявка на пост директора отклонена', 'Команда ' || tn || ' пока остаётся без ответа на вашу заявку. Не опускайте руки.', '/teams/');
    return;
  end if;
  if exists (select 1 from public.teams where id = q.team_id and owner_id is not null) then raise exception 'У команды уже есть директор'; end if;
  update public.director_applications set status = 'accepted', decided_at = now() where id = a;
  -- остальные заявки в эту команду и другие заявки пилота закрываются
  update public.director_applications set status = 'rejected', decided_at = now()
   where status = 'pending' and (team_id = q.team_id or profile_id = q.profile_id);
  perform public.sys_on();
  update public.teams set owner_id = q.profile_id where id = q.team_id;   -- роль, уведомление и объявление — триггеры
end $$;
grant execute on function public.apply_director(uuid, text), public.cancel_director_application(bigint), public.decide_director_application(bigint, boolean) to authenticated;

-- ============================================================
-- 3. Квалификация (спринт)
-- ============================================================
create table if not exists public.qualifying (
  event_id uuid not null references public.events(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  lap_ms int,
  position int,
  primary key (event_id, profile_id)
);
alter table public.events add column if not exists quali_published_at timestamptz;
alter table public.qualifying enable row level security;
drop policy if exists "quali read" on public.qualifying;
create policy "quali read" on public.qualifying for select using (true);

create or replace function public.publish_qualifying(ev uuid, rows jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare e public.events; trk public.tracks; first_pub boolean; pole record; grid text := ''; r record; n int;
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
  -- стартовая решётка сразу видна в результатах, если они уже введены без решётки
  update public.results r set grid_position = q.position from public.qualifying q
   where r.event_id = ev and q.event_id = ev and q.profile_id = r.profile_id and r.grid_position is null;

  if not first_pub then return; end if;
  select * into trk from public.tracks where id = e.track_id;
  select public.pname(p) as who, p.avatar_url, t.name as team, q.lap_ms into pole
    from public.qualifying q join public.profiles p on p.id = q.profile_id left join public.teams t on t.id = p.team_id
   where q.event_id = ev and q.position = 1 and q.lap_ms is not null;
  for r in
    select q.position, public.pname(p) as who, q.lap_ms from public.qualifying q join public.profiles p on p.id = q.profile_id
     where q.event_id = ev and q.lap_ms is not null order by q.position limit 10
  loop
    grid := grid || r.position || '. ' || r.who || ' — ' || public.fmt_lap(r.lap_ms) || E'\n';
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

-- ============================================================
-- 4. Пилот дня — голосование болельщиков (48 часов после публикации результатов)
-- ============================================================
drop index if exists public.profile_awards_uniq;
create unique index if not exists profile_awards_uniq2 on public.profile_awards(profile_id, award_code,
  coalesce(season_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(event_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table if not exists public.dotd_votes (
  event_id uuid not null references public.events(id) on delete cascade,
  voter_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, voter_id)
);
alter table public.events add column if not exists dotd_awarded boolean not null default false;
alter table public.dotd_votes enable row level security;
drop policy if exists "dotd read" on public.dotd_votes;
create policy "dotd read" on public.dotd_votes for select using (true);

create or replace function public.dotd_open(ev uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.events where id = ev and status = 'finished' and not dotd_awarded
                   and results_published_at is not null and now() < results_published_at + interval '48 hours')
$$;

create or replace function public.vote_dotd(ev uuid, driver uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Войдите, чтобы голосовать'; end if;
  if not public.dotd_open(ev) then raise exception 'Голосование по этому этапу закрыто'; end if;
  if not exists (select 1 from public.driver_points where event_id = ev and profile_id = driver) then
    raise exception 'Этот пилот не участвовал в гонке';
  end if;
  insert into public.dotd_votes (event_id, voter_id, profile_id) values (ev, auth.uid(), driver)
    on conflict (event_id, voter_id) do update set profile_id = excluded.profile_id, created_at = now();
end $$;
grant execute on function public.vote_dotd(uuid, uuid) to authenticated;

create or replace function public.dotd_tick() returns void
language plpgsql security definer set search_path = public as $$
declare e public.events; w record;
begin
  for e in select * from public.events where status = 'finished' and not dotd_awarded
             and results_published_at is not null and now() >= results_published_at + interval '48 hours'
  loop
    select v.profile_id, count(*) as n into w
      from public.dotd_votes v left join public.driver_points d on d.event_id = v.event_id and d.profile_id = v.profile_id
     where v.event_id = e.id group by v.profile_id, d.finish_position
     order by count(*) desc, d.finish_position nulls last limit 1;
    if w.profile_id is not null then
      insert into public.profile_awards (profile_id, award_code, season_id, event_id, note)
        values (w.profile_id, 'driver_of_day', e.season_id, e.id,
                'Этап ' || e.round || ' «' || e.title || '»: ' || w.n || ' голосов болельщиков.')
        on conflict do nothing;
    end if;
    update public.events set dotd_awarded = true where id = e.id;
  end loop;
end $$;
revoke execute on function public.dotd_tick() from public, anon, authenticated;

-- ============================================================
-- 5. Прогнозы на подиум
-- ============================================================
create table if not exists public.predictions (
  event_id uuid not null references public.events(id) on delete cascade,
  profile_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  p1 uuid not null references public.profiles(id), p2 uuid not null references public.profiles(id), p3 uuid not null references public.profiles(id),
  points int,
  exact int,
  updated_at timestamptz not null default now(),
  primary key (event_id, profile_id),
  check (p1 <> p2 and p2 <> p3 and p1 <> p3)
);
alter table public.predictions enable row level security;
drop policy if exists "pred read" on public.predictions;
-- до старта свой прогноз видит только автор
create policy "pred read" on public.predictions for select
  using (auth.uid() = profile_id or exists (select 1 from public.events where id = event_id and starts_at <= now()));

create or replace function public.predict_podium(ev uuid, a uuid, b uuid, c uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Войдите, чтобы сделать прогноз'; end if;
  if not exists (select 1 from public.events where id = ev and status = 'scheduled' and starts_at > now() and race_type = 'sprint') then
    raise exception 'Прогнозы на этот этап уже не принимаются';
  end if;
  if a = b or b = c or a = c then raise exception 'Выберите трёх разных пилотов'; end if;
  insert into public.predictions (event_id, profile_id, p1, p2, p3) values (ev, auth.uid(), a, b, c)
    on conflict (event_id, profile_id) do update set p1 = a, p2 = b, p3 = c, updated_at = now();
end $$;
grant execute on function public.predict_podium(uuid, uuid, uuid, uuid) to authenticated;

-- Счёт: 3 очка за точное место, 1 — за пилота на подиуме не на своём месте
create or replace function public.score_predictions(ev uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t uuid[];
begin
  select array_agg(profile_id order by finish_position) into t
    from public.results where event_id = ev and status = 'finished' and finish_position between 1 and 3;
  if t is null or array_length(t, 1) < 3 then return; end if;
  update public.predictions set
    exact = (p1 = t[1])::int + (p2 = t[2])::int + (p3 = t[3])::int,
    points = (p1 = t[1])::int * 3 + (p2 = t[2])::int * 3 + (p3 = t[3])::int * 3
           + (p1 <> t[1] and p1 = any(t))::int + (p2 <> t[2] and p2 = any(t))::int + (p3 <> t[3] and p3 = any(t))::int
   where event_id = ev;
end $$;

create or replace function public.results_score_predictions() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev uuid;
begin
  for ev in select distinct event_id from nt loop perform public.score_predictions(ev); end loop;
  return null;
end $$;
drop trigger if exists results_pred_ins on public.results;
drop trigger if exists results_pred_upd on public.results;
create trigger results_pred_ins after insert on public.results referencing new table as nt
  for each statement execute function public.results_score_predictions();
create trigger results_pred_upd after update on public.results referencing new table as nt
  for each statement execute function public.results_score_predictions();

create or replace view public.prediction_table with (security_invoker = true) as
  select e.season_id, p.profile_id, sum(p.points) as points, sum(p.exact) as exact, count(*) as made
    from public.predictions p join public.events e on e.id = p.event_id
   where p.points is not null
   group by e.season_id, p.profile_id;
grant select on public.prediction_table to anon, authenticated;

-- ============================================================
-- 6. Расписание: итоги голосования раз в час
-- ============================================================
do $$
begin
  perform cron.unschedule('imf-dotd') where exists (select 1 from cron.job where jobname = 'imf-dotd');
  perform cron.schedule('imf-dotd', '7 * * * *', 'select public.dotd_tick()');
exception when others then
  raise notice 'pg_cron недоступен — пилот дня не будет выбираться автоматически: %', sqlerrm;
end $$;
