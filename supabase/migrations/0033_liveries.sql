  -- 0033: ливреи команд. Директор загружает раскраску, она видна на странице команды и у пилотов, а в Discord выходит пост.
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('liveries', 'liveries', true, 6291456, array['image/png','image/jpeg','image/webp'])
  on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  
  -- файлы лежат в папке с id команды: liveries/<team_id>/<файл>
  drop policy if exists liveries_read on storage.objects;
  create policy liveries_read on storage.objects for select using (bucket_id = 'liveries');
  drop policy if exists liveries_write on storage.objects;
  create policy liveries_write on storage.objects for insert to authenticated with check (
    bucket_id = 'liveries' and exists (select 1 from public.teams t
      where t.id::text = (storage.foldername(objects.name))[1] and public.can_manage_team(t.id)));
  drop policy if exists liveries_delete on storage.objects;
  create policy liveries_delete on storage.objects for delete to authenticated using (
    bucket_id = 'liveries' and exists (select 1 from public.teams t
      where t.id::text = (storage.foldername(objects.name))[1] and public.can_manage_team(t.id)));
  
  create table if not exists public.team_liveries (
    id bigint generated always as identity primary key,
    team_id uuid not null references public.teams(id) on delete cascade,
    season_id uuid references public.seasons(id) on delete set null,
    name text not null check (char_length(name) between 2 and 80),
    car text check (char_length(car) <= 80),
    description text check (char_length(description) <= 600),
    image_url text not null check (image_url ~ '^https://'),
    storage_path text,
    is_primary boolean not null default false,
    created_by uuid references public.profiles(id) on delete set null default auth.uid(),
    created_at timestamptz not null default now()
  );
  create unique index if not exists team_liveries_one_primary on public.team_liveries(team_id) where is_primary;
  alter table public.team_liveries enable row level security;
  drop policy if exists team_liveries_read on public.team_liveries;
  create policy team_liveries_read on public.team_liveries for select using (true);
  drop policy if exists team_liveries_write on public.team_liveries;
  create policy team_liveries_write on public.team_liveries for all to authenticated
    using (public.can_manage_team(team_id)) with check (public.can_manage_team(team_id));
  
  -- сделать ливрею основной (снимает отметку с прежней)
  create or replace function public.set_primary_livery(l bigint) returns void
  language plpgsql security definer set search_path = public as $$
  declare t uuid;
  begin
    select team_id into t from public.team_liveries where id = l;
    if t is null then raise exception 'Ливрея не найдена'; end if;
    if not public.can_manage_team(t) then raise exception 'Только директор команды'; end if;
    update public.team_liveries set is_primary = false where team_id = t and is_primary and id <> l;
    update public.team_liveries set is_primary = true where id = l;
  end $$;
  grant execute on function public.set_primary_livery(bigint) to authenticated;
  
  -- первая ливрея команды сразу становится основной
  create or replace function public.team_liveries_first() returns trigger
  language plpgsql security definer set search_path = public as $$
  begin
    if not exists (select 1 from public.team_liveries where team_id = new.team_id and is_primary) then
      new.is_primary := true;
    end if;
    return new;
  end $$;
  drop trigger if exists team_liveries_first on public.team_liveries;
  create trigger team_liveries_first before insert on public.team_liveries
    for each row execute function public.team_liveries_first();
  
  -- пост в Discord, в канал пресс-релизов
  create or replace function public.team_liveries_discord() returns trigger
  language plpgsql security definer set search_path = public as $$
  declare tm public.teams; e jsonb;
  begin
    select * into tm from public.teams where id = new.team_id;
    e := jsonb_build_object(
      'author', 'Пресс-служба ' || tm.name,
      'title', tm.name || ' представляет ливрею «' || new.name || '»',
      'description', coalesce(nullif(new.description, ''), 'Команда показала новую раскраску.')
        || case when coalesce(new.car, '') <> '' then E'\n\nМашина: ' || new.car else '' end,
      'link', '/teams/view/?id=' || tm.id,
      'color', case when tm.color_primary ~ '^#[0-9A-Fa-f]{6}$' then tm.color_primary else '#dc2626' end,
      'image', new.image_url);
    if tm.logo_url ~ '^https://' then e := e || jsonb_build_object('author_icon', tm.logo_url); end if;
    perform public.discord_post('press', e);
    return null;
  end $$;
  drop trigger if exists team_liveries_discord on public.team_liveries;
  create trigger team_liveries_discord after insert on public.team_liveries
    for each row execute function public.team_liveries_discord();
  
  do $$ begin
    if exists (select 1 from pg_proc where proname = 'audit_row') then
      drop trigger if exists team_liveries_audit on public.team_liveries;
      create trigger team_liveries_audit after insert or update or delete on public.team_liveries
        for each row execute function public.audit_row();
    end if;
  end $$;
