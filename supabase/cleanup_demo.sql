-- Очистка перед открытием регистрации. Запустить ОДИН раз в SQL Editor.
-- Удаляет ВСЕ команды и ВСЕХ пилотов, кроме аккаунтов kirill456745 и prosrochenyi.
-- Отменить нельзя.
begin;

-- 0. Проверка: оба аккаунта должны существовать, иначе ничего не удаляем
do $$
begin
  if (select count(*) from public.profiles where lower(username) in ('kirill456745','prosrochenyi')) <> 2 then
    raise exception 'Не найдены оба аккаунта kirill456745 и prosrochenyi — очистка отменена';
  end if;
end $$;

-- 1. Все команды (контракты, заявки, экипажи и анкеты удалятся каскадом)
delete from public.teams;
delete from public.team_applications;

-- 2. Все пользователи, кроме двух (профили, результаты, заявки удалятся каскадом)
delete from auth.users u
 where not exists (select 1 from public.profiles p
                    where p.id = u.id and lower(p.username) in ('kirill456745','prosrochenyi'));

-- 3. Демо-сезон с его этапами
delete from public.seasons where name = 'Сезон 1 · 2026/27';

-- 4. У оставшихся снимаем роль владельца команды (команд больше нет) и сбрасываем историю
update public.profiles set roles = array_remove(roles, 'team_owner') where 'team_owner' = any(roles);
delete from public.team_history;

-- Трассы оставлены для календаря. Чтобы удалить и их:
-- delete from public.tracks;

-- Проверка: должно остаться 2 профиля и 0 команд
select (select count(*) from public.profiles) as profiles, (select count(*) from public.teams) as teams;
commit;
