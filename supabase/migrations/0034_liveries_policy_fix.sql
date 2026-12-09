-- 0034: в политике хранилища name подхватывал название команды (teams.name), а не путь файла. Указываем явно.
drop policy if exists liveries_write on storage.objects;
create policy liveries_write on storage.objects for insert to authenticated with check (
  bucket_id = 'liveries' and exists (select 1 from public.teams t
    where t.id::text = (storage.foldername(objects.name))[1] and public.can_manage_team(t.id)));
drop policy if exists liveries_delete on storage.objects;
create policy liveries_delete on storage.objects for delete to authenticated using (
  bucket_id = 'liveries' and exists (select 1 from public.teams t
    where t.id::text = (storage.foldername(objects.name))[1] and public.can_manage_team(t.id)));
