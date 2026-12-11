-- Убираем из регламента документ «Журнал изменений и требования к сайту» (IMP).
-- Другие документы на него не ссылаются. Копия текста остаётся в таблице
-- rule_sections_backup_0046, чтобы при необходимости вернуть.
create table if not exists public.rule_sections_backup_0046 as
  select * from public.rule_sections where doc = 'implementation';
alter table public.rule_sections_backup_0046 enable row level security;

delete from public.rule_sections where doc = 'implementation';
delete from public.rule_docs where slug = 'implementation';
