-- ПОЛНЫЙ СБРОС ПОЛЬЗОВАТЕЛЕЙ. Запустить один раз в Supabase → SQL Editor. Отменить нельзя.
--
-- Удаляет: всех пользователей и пилотов (включая администраторов!), их результаты, записи на этапы,
-- протесты, штрафы, контракты, экипажи, заявки, уведомления, финансы команд,
-- ВСЕ новости, ВСЕ сезоны и ВСЕ этапы.
-- Оставляет: команды (марки, цвета, логотипы, описания), трассы, регламент, спонсоров.
-- После создания нового сезона: Админка → Экономика → «Начислить стартовый бюджет».
--
-- После сброса все регистрируются заново через Roblox. Админку вернуть — см. конец файла.

begin;

-- защита полей команды и профиля пропускает изменения только от админа сайта — на время сброса выключаем
alter table public.teams disable trigger teams_protect;
select set_config('imf.system', 'on', true);

-- 1. Данные гонок и участия
delete from public.crew_result_drivers;
delete from public.crew_results;
delete from public.crew_entry_drivers;
delete from public.crew_entries;
delete from public.crew_members;
delete from public.crews;
delete from public.results;
delete from public.event_entries;
delete from public.penalties;
delete from public.protests;

-- 2. Команды: составы, заявки, финансы, спонсоры
delete from public.contracts;
delete from public.team_requests;
delete from public.team_applications;
delete from public.team_history;
delete from public.team_sponsors;
delete from public.team_transactions;
update public.teams set owner_id = null;

-- 3. Личное
delete from public.notifications;
delete from public.license_requests;
delete from public.admin_log;

-- 4. Все новости, этапы и сезоны
delete from public.news;
delete from public.events;
delete from public.seasons;
update public.rule_versions set published_by = null;

-- 6. Все пользователи (профили удаляются каскадом)
delete from auth.users;

-- Проверка: profiles и users = 0
select (select count(*) from auth.users) as users,
       (select count(*) from public.profiles) as profiles,
       (selecct count(*) from public.teams) as teams_kept,
       (select count(*) from public.events) as events,
       (select count(*) from public.seasons) as seasons,
       (select count(*) from public.news) as news;

alter table public.teams enable trigger teams_protect;

commit;

-- ============================================================
-- ВЕРНУТЬ СЕБЕ АДМИНКУ: сначала заново войдите на сайт через Roblox,
-- затем выполните отдельно, подставив свой ник в Roblox:
--
-- update public.profiles set roles = array['admin','driver']::user_role[]
--  where username = 'ВАШ_НИК_В_ROBLOX';
-- ============================================================
