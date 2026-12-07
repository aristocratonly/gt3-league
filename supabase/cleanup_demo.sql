-- Очистка перед открытием регистрации. Запустить ОДИН раз в SQL Editor.
-- Удаляет ВСЕ команды и ВСЕХ пилотов, кроме двух аккаунтов (по Roblox ID):
--   487766237  — kirill456745 (Antonio Lesso)
--   3250858989 — hlqvxxp (prosrochenyi)
-- Отменить нельзя.
begin;

-- 0. Проверка: оба аккаунта должны существовать, иначе ничего не удаляем
do $$
begin
  if (select count(*) from public.profiles where roblox_id in (487766237, 3250858989)) <> 2 then
    raise exception 'Не найдены оба оставляемых аккаунта — очистка отменена';
  end if;
end $$;

-- 1. Все команды (контракты, заявки, экипажи и анкеты удалятся каскадом)
delete from public.teams;
delete from public.team_applications;

-- 2. Все пользователи, кроме двух (профили, результаты, заявки удалятся каскадом)
delete from auth.users u
 where not exists (select 1 from public.profiles p
                    where p.id = u.id and p.roblox_id in (487766237, 3250858989));

-- 3. Демо-сезон с его этапами
delete from public.seasons where name = 'Сезон 1 · 2026/27';

-- 4. У оставшихся снимаем роль владельца команды (команд больше нет) и сбрасываем историю
update public.profiles set roles = array_remove(roles::text[], 'team_owner')::user_role[]
 where 'team_owner' = any(roles::text[]);
delete from public.team_history;

-- Трассы оставлены для календаря. Чтобы удалить и их:
-- delete from public.tracks;

-- Проверка: должно остаться 2 профиля и 0 команд
select (select count(*) from public.profiles) as profiles, (select count(*) from public.teams) as teams;
commit;
