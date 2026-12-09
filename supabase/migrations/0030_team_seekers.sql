-- 0030: поиск команды через Discord. Пилот жмёт кнопку, заполняет форму, директора получают заявку.
create table if not exists public.team_seekers (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'Пилот',
  experience text,
  availability text,
  about text,
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists team_seekers_one_open on public.team_seekers(profile_id) where status = 'open';
alter table public.team_seekers enable row level security;
drop policy if exists team_seekers_read on public.team_seekers;
create policy team_seekers_read on public.team_seekers for select to authenticated using (true);
drop policy if exists team_seekers_admin on public.team_seekers;
create policy team_seekers_admin on public.team_seekers for all to authenticated
  using (public.is_admin() or profile_id = auth.uid()) with check (public.is_admin() or profile_id = auth.uid());

-- уведомление на сайте каждому директору команды
create or replace function public.team_seekers_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.profiles; o uuid;
begin
  if new.status <> 'open' then return null; end if;
  select * into p from public.profiles where id = new.profile_id;
  for o in select owner_id from public.teams where owner_id is not null loop
    perform public.notify(o, 'seeker', public.pname(p) || ' ищет команду',
      coalesce(new.role, 'Пилот') || '. ' || coalesce(left(new.about, 200), ''), '/team-panel/?tab=seekers');
  end loop;
  return null;
end $$;
drop trigger if exists team_seekers_notify on public.team_seekers;
create trigger team_seekers_notify after insert on public.team_seekers
  for each row execute function public.team_seekers_notify();

-- пилот попал в команду: заявка закрывается сама
create or replace function public.team_seekers_close() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.team_id is not null and old.team_id is distinct from new.team_id then
    update public.team_seekers set status = 'closed', updated_at = now() where profile_id = new.id and status = 'open';
  end if;
  return null;
end $$;
drop trigger if exists profiles_seekers_close on public.profiles;
create trigger profiles_seekers_close after update of team_id on public.profiles
  for each row execute function public.team_seekers_close();
