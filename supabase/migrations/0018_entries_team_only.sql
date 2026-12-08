-- 0018: на этап записываются только пилоты с действующим контрактом в команде.
-- Гости и свободные пилоты записаться не могут. Директор гонки и админ могут добавить кого угодно.
create or replace function public.check_sprint_entry() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.events where id = new.event_id and race_type = 'endurance') then
    raise exception 'На гонку на выносливость заявляется экипаж — через владельца команды';
  end if;
  if public.is_admin() or public.has_role('race_director') then return new; end if;
  if not exists (select 1 from public.contracts where profile_id = new.profile_id and status = 'active') then
    raise exception 'Участвовать в гонках могут только пилоты команд. Подпишите контракт с одной из команд лиги';
  end if;
  return new;
end $$;

-- Создание своей команды пока закрыто: новые анкеты не принимаются
drop policy if exists "team_applications closed" on public.team_applications;
create policy "team_applications closed" on public.team_applications as restrictive for insert
  with check (public.is_admin());
