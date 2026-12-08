-- 0017: оформление канала «информация о лиге» — одно сообщение из 7 карточек с баннерами
-- Отправляется кнопкой в «Админка → Discord». Повторная отправка публикует новое сообщение.
alter table public.discord_webhooks drop constraint if exists discord_webhooks_kind_check;
alter table public.discord_webhooks add constraint discord_webhooks_kind_check
  check (kind in ('news','calendar','results','stewards','transfers','info'));
insert into public.discord_webhooks(kind) values ('info') on conflict do nothing;

create or replace function public.discord_publish_info()
returns void language plpgsql security definer set search_path = public as $$
declare u text; site text := public.site_url(''); e jsonb;
begin
  if not public.is_admin() then raise exception 'Только администратор'; end if;
  select url into u from public.discord_webhooks where kind = 'info' and coalesce(url, '') <> '';
  if u is null then raise exception 'Укажите вебхук канала «информация»'; end if;

  e := jsonb_build_array(
    -- 1. Обложка
    jsonb_build_object('color', public.hex_color('#dc2626'),
      'image', jsonb_build_object('url', public.discord_banner('info-hero')),
      'title', '🏁  INTERNATIONAL MOTORSPORT FEDERATION',
      'url', site,
      'description', E'# Добро пожаловать в IMF\n'
        || E'**Гоночная федерация GT3 в Roblox.** Настоящие машины класса GT3, настоящие команды, сезоны, контракты, стюарды и борьба за титул — всё как в большом автоспорте.\n\n'
        || E'> *Здесь не просто катаются. Здесь пишут историю — круг за кругом.*'),
    -- 2. О лиге
    jsonb_build_object('color', public.hex_color('#dc2626'),
      'image', jsonb_build_object('url', public.discord_banner('info-about')),
      'description', E'## 🏎️ Что такое IMF\n'
        || E'🏆 **Чемпионат по сезонам** — личный зачёт и Кубок конструкторов\n'
        || E'🛠️ **8 заводских команд** — Ferrari, Porsche, BMW, Mercedes-AMG, Lamborghini, McLaren, Ford, Chevrolet\n'
        || E'📝 **Контракты и трансферы** — переходы только в трансферные окна\n'
        || E'💶 **Экономика** — бюджеты команд, зарплаты, спонсоры и призовые\n'
        || E'⚖️ **Стюарды** — протесты, штрафы и честная борьба\n'
        || E'🎖️ **Награды** — от первого старта до титула чемпиона'),
    -- 3. Как начать
    jsonb_build_object('color', public.hex_color('#22c55e'),
      'image', jsonb_build_object('url', public.discord_banner('info-join')),
      'description', E'## 🚦 Как попасть на старт\n'
        || E'**1 ·** Зайди на [сайт лиги](' || site || E'/) и войди через **Roblox**\n'
        || E'**2 ·** Заполни профиль: имя, страна, гоночный номер\n'
        || E'**3 ·** Открой [календарь](' || site || E'/calendar/) и нажми **«Записаться»** на этап\n'
        || E'**4 ·** Получи допуск — ссылка на сервер и напоминание придут за час до старта\n\n'
        || E'💡 Хочешь в команду? Подай заявку на странице [команд](' || site || E'/teams/) или дождись приглашения директора.'),
    -- 4. Формат
    jsonb_build_object('color', public.hex_color('#eab308'),
      'image', jsonb_build_object('url', public.discord_banner('info-format')),
      'description', E'## ⏱️ Формат гонок\n'
        || E'**🔴 Спринт** — каждый сам за себя. Короткая гонка, максимум атаки, личные очки.\n\n'
        || E'**🔵 Выносливость** — экипажи из нескольких пилотов одной команды. Смены за рулём, стратегия и пит-стопы. Очки получают пилоты, выполнившие норму времени за рулём.\n\n'
        || E'Очки, штрафы и подробности — в [регламенте](' || site || E'/rules/).'),
    -- 5. Лицензии
    jsonb_build_object('color', public.hex_color('#a78bfa'),
      'image', jsonb_build_object('url', public.discord_banner('info-license')),
      'description', E'## 📈 Лицензии и рейтинги\n'
        || E'🟫 **Bronze** → ⬜ **Silver** → 🟨 **Gold** → 💎 **Platinum**\n'
        || E'Каждый начинает с Bronze. Повышение — по заявке в настройках профиля.\n\n'
        || E'🛡️ **Safety Rating** (0.00–4.99) — насколько чисто ты гоняешься. Старт: **2.50**\n'
        || E'⚡ **Рейтинг** — твоя скорость против соперников. Старт: **1500**\n\n'
        || E'> *Быстрый и чистый — вот кто становится чемпионом.*'),
    -- 6. Каналы
    jsonb_build_object('color', public.hex_color('#5865f2'),
      'image', jsonb_build_object('url', public.discord_banner('info-channels')),
      'description', E'## 🧭 Навигация\n'
        || E'📢 **#объявления** — новости лиги, регламент, новые директора\n'
        || E'📅 **#календарь** — новые этапы и напоминания перед стартом\n'
        || E'🏁 **#результаты** — итоги этапов, подиумы, титулы\n'
        || E'⚖️ **#решения-стюардов** — штрафы и протесты\n'
        || E'🔁 **#трансферы** — контракты, уходы и трансферные окна\n\n'
        || E'Все публикации приходят **автоматически с сайта** — ничего не пропустишь.'),
    -- 7. Ссылки
    jsonb_build_object('color', public.hex_color('#dc2626'),
      'image', jsonb_build_object('url', public.discord_banner('info-links')),
      'description', E'## 🔗 Всё о лиге — на сайте\n'
        || '🏠 [Главная](' || site || E'/) · 📅 [Календарь](' || site || E'/calendar/) · 🏆 [Таблицы](' || site || E'/standings/)\n'
        || '📊 [Статистика](' || site || E'/stats/) · 🛠️ [Команды](' || site || E'/teams/) · 🔁 [Трансферы](' || site || E'/transfers/)\n'
        || '📘 [Регламент](' || site || E'/rules/) · 📰 [Новости](' || site || E'/news/)\n\n'
        || E'**Увидимся на стартовой решётке. 🏁**',
      'footer', jsonb_build_object('text', 'IMF GT3 · International Motorsport Federation', 'icon_url', public.discord_banner('icon')))
  );

  perform net.http_post(
    url := u,
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('username', 'IMF GT3', 'avatar_url', public.discord_banner('icon'), 'embeds', e));
end $$;
revoke execute on function public.discord_publish_info() from public, anon;
grant execute on function public.discord_publish_info() to authenticated;
