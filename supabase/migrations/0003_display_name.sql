-- Имя пилота из анкеты всегда становится отображаемым именем.
create or replace function public.sync_display_name() returns trigger
language plpgsql as $$
begin
  if coalesce(trim(new.first_name), '') <> '' and coalesce(trim(new.last_name), '') <> '' then
    new.display_name := trim(new.first_name) || ' ' || trim(new.last_name);
  end if;
  return new;
end $$;

drop trigger if exists profiles_sync_name on public.profiles;
-- имя "z..." — чтобы срабатывал после protect_profile_fields
create trigger z_profiles_sync_name before insert or update on public.profiles
  for each row execute function public.sync_display_name();

update public.profiles set display_name = trim(first_name) || ' ' || trim(last_name)
  where coalesce(trim(first_name), '') <> '' and coalesce(trim(last_name), '') <> '';
