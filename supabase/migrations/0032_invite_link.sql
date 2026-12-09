-- 0032: приглашение в команду ведёт пилота в его профиль, где его можно принять, а не в кабинет директора.
create or replace function public.notify_team_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare tn text; owner uuid;
begin
  select name, owner_id into tn, owner from public.teams where id = new.team_id;
  if tg_op = 'INSERT' then
    if new.direction = 'invite' then
      perform public.notify(new.profile_id, 'team', 'Приглашение в ' || tn, new.message, '/drivers/view/?id=' || new.profile_id);
    else
      perform public.notify(owner, 'team', 'Новая заявка в команду', new.message, '/team-panel/?tab=requests');
    end if;
  elsif new.status is distinct from old.status and new.direction = 'application' and new.status in ('accepted','rejected') then
    perform public.notify(new.profile_id, 'team',
      case when new.status = 'accepted' then 'Вас приняли в ' || tn else tn || ' отклонила заявку' end, null, '/teams/view/?id=' || new.team_id);
  end if;
  return null;
end $$;
update public.notifications set link = '/drivers/view/?id=' || profile_id
  where kind = 'team' and title like 'Приглашение в %' and link = '/team-panel/';
