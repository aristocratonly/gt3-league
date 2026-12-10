-- Судебный кодекс, п. 22.10: ссылка «ст. 20.3 и 21» осталась от регламента 1.0,
-- в версии 1.2 этих статей нет. Меры по SR и PP теперь в разделах 3 и 4 кодекса.
update public.rule_sections
   set body = replace(body,
                      'меры по ст. 20.3 и 21.',
                      'меры по разделам 3 и 4 этого кодекса (Safety Rating и Penalty Points).')
 where doc = 'judicial'
   and body like '%меры по ст. 20.3 и 21.%';
