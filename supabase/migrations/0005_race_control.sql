-- ЭТАП 5: календарь (правит админ), допуск участников директором гонки,
-- ввод результатов, протесты и штрафы. Запускать после 0004.

create or replace function public.is_race_director() returns boolean
language sql stable as $$ select public.has_role('admin') or public.has_role('race_director') $$;

-- ============================================================
-- 1. Допуск участников
-- ============================================================
alter table public.event_entries
  add column if not exists status text not null default 'pending' check (status in ('pending','confirmed','rejected')),
  add column if not exists note text,
  add column if not exists decided_by uuid references public.profiles(id),
  add column if not exists decided_at timestamptz;
-- уже записавшиеся до этой миграции считаются допущенными
update public.event_entries set status = 'confirmed' where status = 'pending';

alter table public.crew_entries
  add column if not exists status text not null default 'pending' check (status in ('pending','confirmed','rejected')),
  add column if not exists note text,
  add column if not exists decided_by uuid references public.profiles(id),
  add column if not exists decided_at timestamptz;
update public.crew_entries set status = 'confirmed' where status = 'pending';

-- Пилот не может сам себя допустить
create or replace function public.protect_entry_status() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if not public.is_race_director() then new.status := 'pending'; new.decided_by := null; new.decided_at := null; end if;
  elsif new.status is distinct from old.status then
    if not public.is_race_director() then raise exception 'Допуск на этап выдаёт директор гонки'; end if;
    new.decided_by := auth.uid(); new.decided_at := now();
  end if;
  return new;
end $$;
drop trigger if exists event_entries_status on public.event_entries;
create trigger event_entries_status before insert or update on public.event_entries
  for each row execute function public.protect_entry_status();
drop trigger if exists crew_entries_status on public.crew_entries;
create trigger crew_entries_status before insert or update on public.crew_entries
  for each row execute function public.protect_entry_status();

-- Лимит мест: отклонённые не считаются
create or replace function public.check_entry_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim int; n int;
begin
  select max_entries into lim from public.events where id = new.event_id;
  if lim is null then return new; end if;
  select count(*) into n from public.event_entries where event_id = new.event_id and status <> 'rejected';
  if n >= lim then raise exception 'Мест на этап больше нет'; end if;
  return new;
end $$;
drop trigger if exists event_entries_limit on public.event_entries;
create trigger event_entries_limit before insert on public.event_entries
  for each row execute function public.check_entry_limit();

create policy "entries rd update" on public.event_entries for update
  using (public.is_race_director()) with check (public.is_race_director());
create policy "crew_entries rd update" on public.crew_entries for update
  using (public.is_race_director()) with check (public.is_race_director());

-- ============================================================
-- 2. Результаты: вводит директор гонки (или админ)
-- ============================================================
do $$
declare t text;
begin
  foreach t in array array['results','crew_results','crew_result_drivers']
  loop
    execute format('drop policy if exists "%s rd write" on public.%I', t, t);
    execute format('create policy "%s rd write" on public.%I for all using (public.is_race_director()) with check (public.is_race_director())', t, t);
  end loop;
end $$;
create policy "events rd update" on public.events for update
  using (public.is_race_director()) with check (public.is_race_director());

-- Очки по таблице сезона; штрафы очками применяются поверх
create or replace function public.recalc_event_points(ev uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e public.events; tbl int[];
begin
  if not (public.is_race_director() or public.is_staff()) then raise exception 'Только директор гонки или стюард'; end if;
  select * into e from public.events where id = ev;
  if e is null then raise exception 'Этап не найден'; end if;

  if e.race_type = 'sprint' then
    select points_table into tbl from public.seasons where id = e.season_id;
    update public.results r set points = greatest(0,
        case when r.status = 'finished' and r.finish_position between 1 and coalesce(array_length(tbl,1),0)
             then tbl[r.finish_position] else 0 end
        - coalesce((select sum(p.value) from public.penalties p
                     where p.event_id = ev and p.profile_id = r.profile_id and p.kind = 'points'), 0))
      where r.event_id = ev;
  else
    select points_table_endurance into tbl from public.seasons where id = e.season_id;
    update public.crew_results r set points =
        case when r.status = 'finished' and r.finish_position between 1 and coalesce(array_length(tbl,1),0)
             then tbl[r.finish_position] else 0 end
      where r.event_id = ev;
    -- норма времени за рулём
    update public.crew_result_drivers d set qualified =
        coalesce(d.drive_time_ms, 0) * 100 >= e.min_drive_pct * coalesce(
          (select sum(coalesce(x.drive_time_ms, 0)) from public.crew_result_drivers x where x.crew_result_id = d.crew_result_id), 0)
      from public.crew_results r where r.id = d.crew_result_id and r.event_id = ev;
  end if;
end $$;

-- ============================================================
-- 3. Протесты
-- ============================================================
alter table public.protests
  add column if not exists lap int,
  add column if not exists race_time text,
  add column if not exists decided_at timestamptz;

drop policy if exists "protests self insert" on public.protests;
create policy "protests self insert" on public.protests for insert
  with check (auth.uid() = author_id and status = 'open'
    and exists (select 1 from public.results r where r.event_id = protests.event_id and r.profile_id = auth.uid()
                union all
                select 1 from public.crew_result_drivers d join public.crew_results c on c.id = d.crew_result_id
                 where c.event_id = protests.event_id and d.profile_id = auth.uid()));

create or replace function public.protest_touch() returns trigger
language plpgsql as $$
begin
  if new.status is distinct from old.status then
    new.steward_id := coalesce(new.steward_id, auth.uid());
    if new.status in ('accepted','rejected') then new.decided_at := now(); end if;
  end if;
  return new;
end $$;
drop trigger if exists protests_touch on public.protests;
create trigger protests_touch before update on public.protests
  for each row execute function public.protest_touch();

-- ============================================================
-- 4. Штрафы применяются сразу
-- ============================================================
-- time — секунды к времени гонки, points — минус очки, sr — минус Safety Rating,
-- dsq — дисквалификация на этапе, ban — бан в лиге, warning — только запись.
create or replace function public.apply_penalty() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('imf.system', 'on', true);
  new.issued_by := coalesce(new.issued_by, auth.uid());
  if new.kind = 'time' then
    update public.results set total_time_ms = total_time_ms + (coalesce(new.value,0) * 1000)::bigint
      where event_id = new.event_id and profile_id = new.profile_id and total_time_ms is not null;
  elsif new.kind = 'points' then
    update public.results set points = greatest(0, points - coalesce(new.value,0))
      where event_id = new.event_id and profile_id = new.profile_id;
  elsif new.kind = 'sr' then
    update public.profiles set safety_rating = greatest(0, safety_rating - coalesce(new.value,0)) where id = new.profile_id;
  elsif new.kind = 'dsq' then
    update public.results set status = 'dsq', points = 0 where event_id = new.event_id and profile_id = new.profile_id;
  elsif new.kind = 'ban' then
    update public.profiles set is_banned = true where id = new.profile_id;
  end if;
  return new;
end $$;
drop trigger if exists penalties_apply on public.penalties;
create trigger penalties_apply before insert on public.penalties
  for each row execute function public.apply_penalty();
