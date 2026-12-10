-- Уход пилота из команды публикуется в Discord и тогда, когда контракт расторг администратор лиги
-- (ended_reason = 'admin'), а не только директор команды или сам пилот.
create or replace function public.discord_contract_end() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.profiles; tm public.teams;
begin
  if not (old.status = 'active' and new.status = 'ended' and new.ended_reason in ('driver_left','released','admin')) then return null; end if;
  select * into p from public.profiles where id = new.profile_id;
  select * into tm from public.teams where id = new.team_id;
  perform public.discord_post('transfers', jsonb_build_object(
    'title', public.pname(p) || ' покидает ' || tm.name,
    'description', case new.ended_reason
        when 'driver_left' then public.pname(p) || ' покидает ' || tm.name || ' по собственному решению.'
        when 'admin' then tm.name || ' и ' || public.pname(p) || ' расстаются: контракт расторгнут решением лиги.'
        else tm.name || ' и ' || public.pname(p) || ' расстаются: команда расторгла контракт.' end
      || ' Совместный путь длился с ' || to_char(new.starts_at, 'DD.MM.YYYY') || ' по ' || to_char(coalesce(new.ended_at, now()), 'DD.MM.YYYY') || '.'
      || E'\n\nТеперь пилот — свободный агент и открыт для предложений других команд.',
    'link', '/drivers/view/?id=' || new.profile_id, 'color', '#71717a', 'banner', 'leave', 'thumb', p.avatar_url));
  return null;
end $$;
