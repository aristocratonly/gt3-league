-- Шаг 1 из 2: новая роль. Запустить ОТДЕЛЬНО, до 0013b (новое значение enum нельзя использовать в той же транзакции).
alter type user_role add value if not exists 'executive_director';
