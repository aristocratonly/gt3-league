-- ЭТАП 9: регламент (редактируется из админки), новости, итоги этапа, напоминания о старте.
-- Запускать после 0008.

-- ============================================================
-- 1. Регламент
-- ============================================================
-- Разделы регламента. body — простой текст:
--   «3.2. Текст»   — нумерованный пункт (на него можно сослаться: /rules/#p-3-2)
--   «- текст»      — пункт списка
--   «**жирный**»   — выделение
--   «{{points_sprint}}» отдельной строкой — живой блок с данными сайта
--     (points_sprint, points_endurance, penalties, licenses, sr_formula, rating_formula)
create table if not exists public.rule_sections (
  id uuid primary key default gen_random_uuid(),
  num int not null unique,
  title text not null,
  body text not null default '',
  updated_at timestamptz not null default now()
);

-- Опубликованные редакции: номер, что изменилось
create table if not exists public.rule_versions (
  id bigint generated always as identity primary key,
  version text not null,
  summary text not null,
  published_by uuid references public.profiles(id),
  published_at timestamptz not null default now()
);

alter table public.rule_sections enable row level security;
alter table public.rule_versions enable row level security;
drop policy if exists "rules read" on public.rule_sections;
create policy "rules read" on public.rule_sections for select using (true);
drop policy if exists "rules admin" on public.rule_sections;
create policy "rules admin" on public.rule_sections for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "rule_versions read" on public.rule_versions;
create policy "rule_versions read" on public.rule_versions for select using (true);
drop policy if exists "rule_versions admin" on public.rule_versions;
create policy "rule_versions admin" on public.rule_versions for all using (public.is_admin()) with check (public.is_admin());

create or replace function public.rule_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists rule_sections_touch on public.rule_sections;
create trigger rule_sections_touch before update on public.rule_sections for each row execute function public.rule_touch();

-- Опубликовать новую редакцию: запись в истории + уведомление всем пилотам
create or replace function public.publish_rules_version(ver text, summary text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  if coalesce(trim(ver), '') = '' or coalesce(trim(summary), '') = '' then raise exception 'Укажите номер редакции и что изменилось'; end if;
  insert into public.rule_versions(version, summary, published_by) values (trim(ver), trim(summary), auth.uid());
  insert into public.notifications(profile_id, kind, title, body, link)
    select id, 'system', 'Регламент обновлён: редакция ' || trim(ver), trim(summary), '/rules/#changes'
      from public.profiles where not is_banned;
end $$;

-- ============================================================
-- 2. Новости
-- ============================================================
alter table public.news
  add column if not exists event_id uuid references public.events(id) on delete set null,
  add column if not exists kind text not null default 'post' check (kind in ('post','recap','rules'));
create unique index if not exists news_one_recap on public.news(event_id) where kind = 'recap';

-- ============================================================
-- 3. Итоги этапа — автоматически при первой публикации результатов
-- ============================================================
create or replace function public.make_event_recap(ev uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e public.events; trk text; body text := ''; r record; fl record; i int := 0;
begin
  select * into e from public.events where id = ev;
  select name into trk from public.tracks where id = e.track_id;

  if e.race_type = 'sprint' then
    for r in
      select coalesce(p.display_name, p.username) as who, t.name as team, res.points
        from public.results res join public.profiles p on p.id = res.profile_id left join public.teams t on t.id = res.team_id
       where res.event_id = ev and res.status = 'finished' and res.finish_position between 1 and 3
       order by res.finish_position
    loop
      i := i + 1;
      body := body || case i when 1 then '🥇 ' when 2 then '🥈 ' else '🥉 ' end || r.who || coalesce(' (' || r.team || ')', '') || ' — ' || r.points::int || ' очк.' || E'\n';
    end loop;
    select coalesce(p.display_name, p.username) as who, res.best_lap_ms into fl
      from public.results res join public.profiles p on p.id = res.profile_id
     where res.event_id = ev and res.best_lap_ms is not null order by res.best_lap_ms limit 1;
    if fl.who is not null then
      body := body || E'\n⏱ Лучший круг: ' || fl.who || ' — ' || to_char((fl.best_lap_ms / 1000.0) * interval '1 second', 'MI:SS.MS') || E'\n';
    end if;
  else
    for r in
      select c.name as who, t.name as team, cr.points
        from public.crew_results cr join public.crews c on c.id = cr.crew_id left join public.teams t on t.id = cr.team_id
       where cr.event_id = ev and cr.status = 'finished' and cr.finish_position between 1 and 3
       order by cr.finish_position
    loop
      i := i + 1;
      body := body || case i when 1 then '🥇 ' when 2 then '🥈 ' else '🥉 ' end || r.who || coalesce(' (' || r.team || ')', '') || ' — ' || r.points::int || ' очк.' || E'\n';
    end loop;
  end if;

  if i = 0 then return; end if;
  insert into public.news(title, body, kind, event_id, author_id)
    values ('Итоги R' || e.round || ': ' || e.title, coalesce(trk || E'\n\n', '') || body, 'recap', ev, auth.uid())
  on conflict (event_id) where kind = 'recap' do update set body = excluded.body, title = excluded.title;
end $$;

-- Встраиваем итоги в публикацию результатов (после основной логики из 0007)
create or replace function public.publish_event_results_with_recap(ev uuid, finish boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  res := public.publish_event_results(ev, finish);
  if finish then perform public.make_event_recap(ev); end if;
  return res;
end $$;

-- ============================================================
-- 4. Напоминание за час до старта
-- ============================================================
alter table public.events add column if not exists reminded_at timestamptz;

create or replace function public.send_race_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare e record; n int := 0;
begin
  for e in
    select ev.id, ev.title, ev.starts_at from public.events ev
     where ev.status = 'scheduled' and ev.reminded_at is null
       and ev.starts_at between now() and now() + interval '65 minutes'
  loop
    perform public.notify(x.pid, 'entry', 'Старт через час: ' || e.title,
      'Заходите на сервер заранее. Ссылка — на странице этапа.', '/events/view/?id=' || e.id)
      from (select profile_id as pid from public.event_entries where event_id = e.id and status = 'confirmed'
            union select profile_id from public.crew_entry_drivers where event_id = e.id) x;
    update public.events set reminded_at = now() where id = e.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.send_race_reminders() from public, anon, authenticated;

-- Запуск каждые 10 минут (нужно расширение pg_cron: Database → Extensions → pg_cron).
do $$ begin
  create extension if not exists pg_cron;
  perform cron.unschedule('imf-race-reminders') where exists (select 1 from cron.job where jobname = 'imf-race-reminders');
  perform cron.schedule('imf-race-reminders', '*/10 * * * *', 'select public.send_race_reminders()');
exception when others then
  raise notice 'pg_cron недоступен — напоминания не запланированы: %', sqlerrm;
end $$;

-- ============================================================
-- 5. Черновик регламента (редакция 1.0)
-- ============================================================
insert into public.rule_sections(num, title, body) values
(1, 'Общие положения', $r$
1.1. Регламент определяет правила чемпионата IMF GT3 — гоночной федерации в Roblox. Участвуя в этапах, пилот принимает этот регламент.

1.2. Чемпионат проводится по сезонам. Сезон состоит из этапов двух типов: **спринт** (каждый пилот выступает сам за себя) и **гонка на выносливость** (экипаж из нескольких пилотов одной команды на одной машине).

1.3. Календарь, трассы и время старта публикуются в разделе «Календарь». Время указано по часовому поясу вашего устройства.

1.4. Организаторы:
- **Администрация** — ведёт лигу, утверждает команды и лицензии, меняет регламент.
- **Директор гонки** — допускает участников на этап и публикует результаты.
- **Стюарды** — рассматривают протесты и назначают штрафы.

1.5. Ситуации, которые регламент не описывает, решает администрация. Её решение окончательное.
$r$),
(2, 'Участие и запись на этап', $r$
2.1. Чтобы участвовать, пилот входит на сайт через Roblox и заполняет профиль: имя, фамилию, национальность и гоночный номер.

2.2. Гоночный номер — от 1 до 999, у каждого пилота свой. Номер можно сменить в настройках, если новый свободен.

2.3. На спринт пилот записывается сам кнопкой «Записаться» на странице этапа. Запись закрывается в момент старта. Если у этапа есть лимит участников, записаться можно только пока есть места.

2.4. После записи заявка ждёт допуска. Директор гонки допускает или отклоняет участников; о решении приходит уведомление.

2.5. Ссылка на сервер Roblox видна только допущенным пилотам. За час до старта им приходит напоминание.

2.6. На гонку на выносливость экипаж заявляет владелец команды в кабинете команды.

2.7. Пилот, который записался, но не может приехать, должен отменить запись до старта. Систематические неявки без отмены — повод для предупреждения.
$r$),
(3, 'Лицензии и рейтинги', $r$
3.1. У каждого пилота есть лицензия. Новые пилоты получают Bronze.
{{licenses}}

3.2. Повышение лицензии — по заявке в настройках (вкладка «Лицензия»). Администрация смотрит на результаты, Safety Rating и опыт. Решение приходит уведомлением.

3.3. **Safety Rating (SR)** показывает, насколько чисто пилот гоняется. Шкала от 0.00 до 4.99, стартовое значение — 2.50. SR пересчитывается автоматически после публикации результатов каждого этапа:
{{sr_formula}}

3.4. **Рейтинг** показывает скорость относительно соперников. Стартовое значение — 1500. Меняется после каждого этапа:
{{rating_formula}}

3.5. Штраф «Минус Safety Rating» уменьшает SR сразу (см. раздел 7).
$r$),
(4, 'Формат гонок и начисление очков', $r$
4.1. **Спринт.** Очки получают финишировавшие пилоты по таблице сезона:
{{points_sprint}}

4.2. Сошедшие (DNF), не стартовавшие (DNS) и дисквалифицированные (DSQ) очков не получают.

4.3. **Гонка на выносливость.** Экипаж — от 2 пилотов одной команды; точный состав и минимальная доля времени за рулём для каждого пилота указаны на странице этапа. Очки экипажу:
{{points_endurance}}

4.4. Пилот получает очки экипажа, только если провёл за рулём не меньше нормы этапа. Не выполнивший норму пилот очков в личный зачёт не получает.

4.5. **Зачёты сезона:**
- личный — сумма очков пилота за спринты и гонки на выносливость;
- Кубок конструкторов — сумма очков всех пилотов и экипажей команды.

4.6. При равенстве очков выше тот, у кого больше побед, затем больше подиумов.

4.7. Результаты публикует директор гонки. Очки, SR и рейтинг начисляются автоматически, участники получают уведомление. Если результаты исправлены после публикации, всё пересчитывается без двойного начисления.
$r$),
(5, 'Поведение на трассе', $r$
5.1. Пилот обязан гоняться чисто и уважать соперников. Цель — честная борьба, а не победа любой ценой.

5.2. При обгоне атакующий отвечает за контакт, если к точке торможения его машина не поравнялась с машиной соперника хотя бы передним колесом.

5.3. Защищаясь, можно сменить траекторию один раз. Перестроения в зоне торможения и выталкивание за пределы трассы запрещены.

5.4. Пилот, вылетевший или развернувшийся, возвращается на трассу безопасно, не мешая другим.

5.5. Отставание на круг и более: пилот уступает дорогу лидерам, не создавая помех.

5.6. Срезка трассы с выигрышем времени запрещена. Выигранное время нужно вернуть сразу.

5.7. Запрещены: намеренные контакты, езда против движения, оскорбления в чате и голосе, использование читов и багов игры.

5.8. Каждый контакт, вылет и срезка считаются инцидентом. Инциденты вносятся в результаты и снижают Safety Rating.
$r$),
(6, 'Протесты', $r$
6.1. Протест может подать только участник этапа — через блок «Протест» на странице этапа после гонки.

6.2. В протесте указываются: пилот, против которого он подан, круг и время инцидента, описание и ссылка на видео. Без видео протест может быть отклонён.

6.3. Срок подачи — 24 часа после окончания гонки.

6.4. Стюарды рассматривают протест и выносят решение: принять или отклонить. Автор протеста и обвиняемый получают уведомление с решением.

6.5. Стюард может назначить штраф и без протеста, если сам увидел нарушение.

6.6. Решения стюардов окончательные. Оспорить можно только при новых доказательствах — через администрацию.
$r$),
(7, 'Штрафы', $r$
7.1. Стюарды назначают штрафы из списка ниже. Каждый штраф применяется на сайте сразу:
{{penalties}}

7.2. Ориентиры для стюардов:
- лёгкий контакт без последствий — предупреждение;
- контакт, из-за которого соперник потерял позицию, — штраф 5–10 секунд;
- контакт, из-за которого соперник сошёл, — штраф времени и минус Safety Rating;
- намеренный контакт, читы, оскорбления — дисквалификация на этапе или бан.

7.3. Три предупреждения за сезон приравниваются к штрафу «Минус Safety Rating».

7.4. Все штрафы видны на странице этапа в блоке «Решения стюардов». Наказанный пилот получает уведомление.
$r$),
(8, 'Команды и контракты', $r$
8.1. Создать команду можно по анкете — её утверждает администрация. У команды один владелец.

8.2. Владелец управляет командой в кабинете: приглашает пилотов, принимает заявки, собирает экипажи на гонки на выносливость.

8.3. Пилот может состоять только в одной команде. Вступление оформляется контрактом: основной пилот или резервный, срок действия и право досрочного ухода.

8.4. Если в контракте нет права досрочного ухода, пилот покидает команду только по окончании контракта или с согласия владельца.

8.5. Число пилотов в команде ограничено лимитом команды.

8.6. Очки пилота идут в Кубок конструкторов той команды, за которую он выступал на этапе.
$r$),
(9, 'Изменения регламента', $r$
9.1. Регламент может меняться между этапами. Каждая редакция получает номер; список изменений — в конце страницы.

9.2. О новой редакции все пилоты получают уведомление. Изменения действуют со следующего этапа.

9.3. Незнание регламента не освобождает от ответственности.
$r$)
on conflict (num) do nothing;

insert into public.rule_versions(version, summary)
select '1.0', 'Первая редакция регламента'
where not exists (select 1 from public.rule_versions);
