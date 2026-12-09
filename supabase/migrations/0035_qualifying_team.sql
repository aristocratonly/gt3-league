-- 0035: квалификация запоминает команду пилота на момент заезда, чтобы история не менялась после трансфера.
alter table public.qualifying add column if not exists team_id uuid references public.teams(id) on delete set null;

create or replace function public.qualifying_team() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.team_id is null then
    select team_id into new.team_id from public.profiles where id = new.profile_id;
  end if;
  return new;
end $$;
drop trigger if exists qualifying_team on public.qualifying;
create trigger qualifying_team before insert on public.qualifying
  for each row execute function public.qualifying_team();

-- уже записанные квалификации: команда из результата той же гонки, иначе текущая
update public.qualifying q set team_id = r.team_id
  from public.results r where q.team_id is null and r.event_id = q.event_id and r.profile_id = q.profile_id;
update public.qualifying q set team_id = p.team_id
  from public.profiles p where q.team_id is null and p.id = q.profile_id;
