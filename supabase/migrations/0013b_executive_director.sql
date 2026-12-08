-- Шаг 2 из 2: исполнительный директор IMF имеет все права администратора.
create or replace function public.has_role(r text) returns boolean
language sql stable as $$
  select r = any(public.my_roles()::text[])
      or (r in ('admin', 'moderator') and 'executive_director' = any(public.my_roles()::text[]))
$$;

-- Выдать роль Stefan Kral (@hlqvxxp)
select set_config('imf.system', 'on', true);
update public.profiles
   set roles = array(select distinct unnest(roles || '{executive_director}'::user_role[]))
 where lower(username) = 'hlqvxxp'
returning id, username, display_name, roles;
