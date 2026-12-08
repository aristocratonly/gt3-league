-- 0014: трансферное окно и награды пилотов
-- ============================================================
-- 1. Трансферное окно
-- ============================================================
-- Правило: во время сезона пилот, уже стартовавший в этом сезоне, может подписать
-- новый контракт только в открытое окно. Новички (без стартов в сезоне) — в любое время.
-- До первой гонки сезона и между сезонами рынок открыт. Админ может всё.
create table if not exists public.transfer_windows (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  title text not null default 'Трансферное окно',
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  check (closes_at > opens_at)
);
alter table public.transfer_windows enable row level security;
drop policy if exists "tw read" on public.transfer_windows;
drop policy if exists "tw admin" on public.transfer_windows;
create policy "tw read" on public.transfer_windows for select using (true);
create policy "tw admin" on public.transfer_windows for all using (public.is_admin()) with check (public.is_admin());

-- Статус рынка: open + причина + ближайшее окно
create or replace function public.transfer_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.seasons; w public.transfer_windows; nxt public.transfer_windows;
begin
  select * into s from public.seasons where is_active limit 1;
  if s.id is null then return jsonb_build_object('open', true, 'reason', 'offseason'); end if;
  select * into w from public.transfer_windows
    where season_id = s.id and now() between opens_at and closes_at order by closes_at limit 1;
  if w.id is not null then
    return jsonb_build_object('open', true, 'reason', 'window', 'title', w.title, 'closes_at', w.closes_at);
  end if;
  select * into nxt from public.transfer_windows
    where season_id = s.id and opens_at > now() order by opens_at limit 1;
  if not exists (select 1 from public.events where season_id = s.id and status = 'finished') then
    return jsonb_build_object('open', true, 'reason', 'preseason',
      'next_title', nxt.title, 'next_opens_at', nxt.opens_at);
  end if;
  return jsonb_build_object('open', false, 'reason', 'closed',
    'next_title', nxt.title, 'next_opens_at', nxt.opens_at, 'next_closes_at', nxt.closes_at);
end $$;
grant execute on function public.transfer_status() to anon, authenticated;

create or replace function public.contracts_transfer_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare st jsonb; s uuid;
begin
  if public.is_admin() then return new; end if;
  st := public.transfer_status();
  if (st ->> 'open')::boolean then return new; end if;
  select id into s from public.seasons where is_active limit 1;
  -- новичок сезона: ещё не стартовал — можно подписать
  if not exists (
    select 1 from public.results r join public.events e on e.id = r.event_id
      where r.profile_id = new.profile_id and e.season_id = s
    union all
    select 1 from public.crew_result_drivers d join public.crew_results cr on cr.id = d.crew_result_id
      join public.events e on e.id = cr.event_id
      where d.profile_id = new.profile_id and e.season_id = s
  ) then return new; end if;
  raise exception 'Трансферное окно закрыто%', coalesce('. Следующее открывается ' ||
    to_char((st ->> 'next_opens_at')::timestamptz at time zone 'Europe/Moscow', 'DD.MM.YYYY HH24:MI') || ' МСК', '');
end $$;
drop trigger if exists contracts_transfer_guard on public.contracts;
create trigger contracts_transfer_guard before insert on public.contracts
  for each row execute function public.contracts_transfer_guard();

-- ============================================================
-- 2. Награды
-- ============================================================
create table if not exists public.awards (
  code text primary key,
  title text not null,
  description text not null,
  icon text not null,
  tier text not null default 'bronze' check (tier in ('bronze','silver','gold','legend')),
  manual boolean not null default false,   -- выдаёт админ (чемпион, MVP…)
  sort int not null default 100
);
create table if not exists public.profile_awards (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  award_code text not null references public.awards(code) on delete cascade,
  season_id uuid references public.seasons(id) on delete set null,
  event_id uuid references public.events(id) on delete set null,
  note text,
  awarded_at timestamptz not null default now()
);
create unique index if not exists profile_awards_uniq
  on public.profile_awards(profile_id, award_code, coalesce(season_id, '00000000-0000-0000-0000-000000000000'::uuid));

alter table public.awards enable row level security;
alter table public.profile_awards enable row level security;
drop policy if exists "awards read" on public.awards;
drop policy if exists "awards admin" on public.awards;
drop policy if exists "pa read" on public.profile_awards;
drop policy if exists "pa admin" on public.profile_awards;
create policy "awards read" on public.awards for select using (true);
create policy "awards admin" on public.awards for all using (public.is_admin()) with check (public.is_admin());
create policy "pa read" on public.profile_awards for select using (true);
create policy "pa admin" on public.profile_awards for all using (public.is_admin()) with check (public.is_admin());

insert into public.awards (code, title, description, icon, tier, manual, sort) values
  ('debut',        'Дебют',              'Первый старт в лиге',                              '🏁', 'bronze', false, 10),
  ('first_points', 'Первые очки',        'Финиш в очковой зоне',                             '✨', 'bronze', false, 20),
  ('first_podium', 'Подиум',             'Первый финиш в тройке',                            '🥉', 'silver', false, 30),
  ('first_win',    'Победитель',         'Первая победа в гонке',                            '🏆', 'gold',   false, 40),
  ('first_pole',   'Поул-позиция',       'Старт с первого места',                            '⏱️', 'silver', false, 50),
  ('fastest_lap',  'Быстрейший круг',    'Лучший круг гонки',                                '🟣', 'silver', false, 60),
  ('hat_trick',    'Хет-трик',           'Поул, победа и быстрейший круг в одной гонке',     '🎩', 'legend', false, 70),
  ('charge',       'Прорыв',             'Отыграл 10+ позиций за гонку',                     '🚀', 'silver', false, 80),
  ('clean_5',      'Чистый пилот',       '5 финишей без инцидентов',                         '🕊️', 'silver', false, 90),
  ('starts_10',    'Ветеран',            '10 стартов',                                       '🔟', 'bronze', false, 100),
  ('starts_25',    'Железный',           '25 стартов',                                       '🛡️', 'silver', false, 110),
  ('starts_50',    'Легенда трассы',     '50 стартов',                                       '🏛️', 'gold',   false, 120),
  ('podiums_10',   'Завсегдатай подиума','10 подиумов',                                      '🍾', 'gold',   false, 130),
  ('wins_5',       'Серийный победитель','5 побед',                                          '🔥', 'gold',   false, 140),
  ('wins_10',      'Доминатор',          '10 побед',                                         '👑', 'legend', false, 150),
  ('champion',     'Чемпион IMF',        'Чемпион сезона в личном зачёте',                   '🏆', 'legend', true, 1),
  ('vice_champion','Вице-чемпион',       'Второе место в личном зачёте сезона',              '🥈', 'gold',   true, 2),
  ('third_place',  'Бронзовый призёр',   'Третье место в личном зачёте сезона',              '🥉', 'gold',   true, 3),
  ('team_champion','Кубок конструкторов','В составе команды-чемпиона сезона',                '🛠️', 'legend', true, 4),
  ('rookie',       'Новичок года',       'Лучший дебютант сезона',                           '🌱', 'gold',   true, 5),
  ('driver_of_day','Пилот дня',          'Выбор лиги за яркую гонку',                        '⭐', 'silver', true, 6),
  ('fair_play',    'Fair Play',          'За спортивное поведение',                          '🤝', 'silver', true, 7)
on conflict (code) do update set title = excluded.title, description = excluded.description,
  icon = excluded.icon, tier = excluded.tier, manual = excluded.manual, sort = excluded.sort;

-- Все финиши пилота: личные гонки + экипажи (выносливость)
create or replace view public.driver_finishes with (security_invoker = true) as
  select r.profile_id, r.event_id, r.finish_position, r.grid_position, r.status, r.incidents, r.points,
         (r.best_lap_ms is not null and r.best_lap_ms = (select min(x.best_lap_ms) from public.results x where x.event_id = r.event_id)) as fastest
    from public.results r
  union all
  select d.profile_id, cr.event_id, cr.finish_position, cr.grid_position, cr.status, 0,
         case when d.qualified then cr.points else 0 end, false
    from public.crew_result_drivers d join public.crew_results cr on cr.id = d.crew_result_id;

create or replace function public.award_check(p uuid)
returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; code text; st record;
begin
  select count(*) filter (where status <> 'dns') as starts,
         count(*) filter (where points > 0) as scored,
         count(*) filter (where finish_position between 1 and 3 and status = 'finished') as podiums,
         count(*) filter (where finish_position = 1 and status = 'finished') as wins,
         count(*) filter (where grid_position = 1) as poles,
         count(*) filter (where fastest) as fastest,
         count(*) filter (where grid_position = 1 and finish_position = 1 and status = 'finished' and fastest) as hats,
         count(*) filter (where status = 'finished' and grid_position - finish_position >= 10) as charges,
         count(*) filter (where status = 'finished' and incidents = 0) as clean
    into st from public.driver_finishes where profile_id = p;

  for code in select c from (values
      ('debut', st.starts >= 1), ('first_points', st.scored >= 1), ('first_podium', st.podiums >= 1),
      ('first_win', st.wins >= 1), ('first_pole', st.poles >= 1), ('fastest_lap', st.fastest >= 1),
      ('hat_trick', st.hats >= 1), ('charge', st.charges >= 1), ('clean_5', st.clean >= 5),
      ('starts_10', st.starts >= 10), ('starts_25', st.starts >= 25), ('starts_50', st.starts >= 50),
      ('podiums_10', st.podiums >= 10), ('wins_5', st.wins >= 5), ('wins_10', st.wins >= 10)
    ) v(c, ok) where ok
  loop
    insert into public.profile_awards (profile_id, award_code) values (p, code) on conflict do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke execute on function public.award_check(uuid) from public, anon, authenticated;

-- Уведомление о новой награде (и в Discord — для наград, выданных лигой)
create or replace function public.profile_awards_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare a public.awards; pr public.profiles; s text;
begin
  select * into a from public.awards where code = new.award_code;
  perform public.notify(new.profile_id, 'system', a.icon || ' Новая награда: ' || a.title, a.description,
    '/drivers/view/?id=' || new.profile_id);
  if a.manual then
    select * into pr from public.profiles where id = new.profile_id;
    select name into s from public.seasons where id = new.season_id;
    perform public.discord_post('results', jsonb_build_object(
      'title', a.icon || ' ' || a.title || coalesce(' · ' || s, ''),
      'description', '**' || coalesce(pr.display_name, pr.username) || '** — ' || a.description || coalesce(E'\n> ' || new.note, ''),
      'thumb', pr.avatar_url, 'link', '/drivers/view/?id=' || new.profile_id,
      'color', '#f5b301', 'banner', 'results'));
  end if;
  return new;
end $$;
drop trigger if exists profile_awards_notify on public.profile_awards;
create trigger profile_awards_notify after insert on public.profile_awards
  for each row execute function public.profile_awards_notify();

-- Автовыдача после ввода результатов
create or replace function public.results_awards() returns trigger
language plpgsql security definer set search_path = public as $$
declare p uuid;
begin
  for p in select distinct profile_id from nt loop perform public.award_check(p); end loop;
  return null;
end $$;
drop trigger if exists results_awards_ins on public.results;
drop trigger if exists results_awards_upd on public.results;
drop trigger if exists crew_awards_ins on public.crew_result_drivers;
drop trigger if exists crew_awards_upd on public.crew_result_drivers;
create trigger results_awards_ins after insert on public.results referencing new table as nt
  for each statement execute function public.results_awards();
create trigger results_awards_upd after update on public.results referencing new table as nt
  for each statement execute function public.results_awards();
create trigger crew_awards_ins after insert on public.crew_result_drivers referencing new table as nt
  for each statement execute function public.results_awards();
create trigger crew_awards_upd after update on public.crew_result_drivers referencing new table as nt
  for each statement execute function public.results_awards();

-- Выдать награды за уже сыгранные гонки (без уведомлений-спама)
alter table public.profile_awards disable trigger profile_awards_notify;
select public.award_check(id) from public.profiles;
alter table public.profile_awards enable trigger profile_awards_notify;

-- Раздел регламента
insert into public.rule_sections(num, title, body)
select coalesce(max(num), 0) + 1, 'Трансферы и награды', $r$
11.1. До первой гонки сезона и между сезонами пилоты свободно переходят между командами.

11.2. После первой гонки сезона пилот, который уже стартовал в этом сезоне, может подписать новый контракт только в открытое трансферное окно. Даты окон — на странице «Трансферы».

11.3. Пилот без стартов в текущем сезоне может подписать контракт в любое время.

11.4. Награды за достижения (первая победа, подиум, поул, хет-трик и др.) выдаются автоматически после публикации результатов и видны в профиле пилота.

11.5. Титулы сезона (чемпион, вице-чемпион, Кубок конструкторов, новичок года, пилот дня, Fair Play) присуждает администрация лиги.
$r$ from public.rule_sections
where not exists (select 1 from public.rule_sections where title = 'Трансферы и награды');
