alter table public.teams add column if not exists logo_description text
  check (char_length(logo_description) <= 240);

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('team-logos','team-logos',true,2097152,array['image/png'])
on conflict (id) do update set public=true,file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists team_logo_admin on storage.objects;
create policy team_logo_admin on storage.objects for all to authenticated
  using (bucket_id='team-logos' and public.is_admin())
  with check (bucket_id='team-logos' and public.is_admin() and storage.extension(name)='png');
notify pgrst, 'reload schema';
