-- ЭТАП 3, часть 1 из 2. Запустить ОТДЕЛЬНО, до 0002b.
alter type user_role rename value 'team_manager' to 'team_owner';
alter type user_role add value if not exists 'moderator';
alter type user_role add value if not exists 'journalist';
alter type user_role add value if not exists 'race_director';
