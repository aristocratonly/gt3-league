-- 0029: отдельный канал «пресс-релизы», надёжная отправка, удаление тестового релиза.
alter table public.discord_webhooks drop constraint if exists discord_webhooks_kind_check;
alter table public.discord_webhooks add constraint discord_webhooks_kind_check
  check (kind in ('news','calendar','results','stewards','transfers','info','licenses','press'));
insert into public.discord_webhooks(kind) values ('press') on conflict do nothing;

create or replace function public.discord_test(k text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  if not exists (select 1 from public.discord_webhooks where kind = k and coalesce(url, '') <> '') then
    raise exception 'Для этого канала не указана ссылка вебхука';
  end if;
  perform public.discord_post(k, jsonb_build_object(
    'title', 'Канал на связи',
    'description', 'Этот канал подключён к сайту IMF. Отныне всё, что касается раздела «'
      || case k when 'news' then 'объявления' when 'calendar' then 'календарь' when 'results' then 'результаты'
                when 'stewards' then 'решения стюардов' when 'info' then 'информация' when 'licenses' then 'лицензии'
                when 'press' then 'пресс-релизы' else 'трансферы' end
      || '», будет появляться здесь само.',
    'link', '/', 'color', '#22c55e', 'banner', 'test'));
end $$;

-- Discord отклоняет всю карточку, если иконка или картинка не https-ссылка: такие поля не отправляем.
create or replace function public.team_press_discord() returns trigger
language plpgsql security definer set search_path = public as $$
declare tm public.teams; a public.profiles; e jsonb;
begin
  select * into tm from public.teams where id = new.team_id;
  select * into a from public.profiles where id = new.author_id;
  e := jsonb_build_object(
    'author', 'Пресс-служба ' || tm.name,
    'title', new.title,
    'description', left(new.body, 1800) || case when char_length(new.body) > 1800 then '…' else '' end
      || E'\n\n— ' || coalesce(public.pname(a), 'пресс-служба') || ', ' || tm.name,
    'link', '/teams/view/?id=' || tm.id,
    'color', case when tm.color_primary ~ '^#[0-9A-Fa-f]{6}$' then tm.color_primary else '#dc2626' end);
  if tm.logo_url ~ '^https://' then e := e || jsonb_build_object('author_icon', tm.logo_url); end if;
  if new.cover_url ~ '^https://' then e := e || jsonb_build_object('image', new.cover_url);
  else e := e || jsonb_build_object('banner', 'press'); end if;
  perform public.discord_post('press', e);
  return null;
end $$;

delete from public.team_press where title ~ '^А+$' or title ~ '^A+$';
