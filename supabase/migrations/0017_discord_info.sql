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
    jsonb_build_object('color', public.hex_color('#dc2626'),
      'image', jsonb_build_object('url', public.discord_banner('info-hero')),
      'title', 'International Motorsport Federation',
      'url', site,
      'description',
        E'Добро пожаловать в IMF — гоночную федерацию класса GT3 в Roblox.\n\n'
        || E'Здесь всё устроено так, как в большом автоспорте: заводские команды и их директора, контракты и трансферные окна, стюарды, сезоны и чемпионский титул, ради которого всё это затевается. '
        || E'Каждый старт остаётся в истории лиги, каждое очко идёт в зачёт, и однажды чьё-то имя окажется первым в таблице.\n\n'
        || E'*Здесь не просто катаются. Здесь пишут историю — круг за кругом.*'),

    jsonb_build_object('color', public.hex_color('#dc2626'),
      'image', jsonb_build_object('url', public.discord_banner('info-about')),
      'title', 'О лиге',
      'description',
        E'Чемпионат проходит по сезонам. В нём два зачёта: личный, где решает мастерство пилота, и Кубок конструкторов, где побеждает команда целиком.\n\n'
        || E'На старт выходят восемь заводских команд — Ferrari, Porsche, BMW, Mercedes-AMG, Lamborghini, McLaren, Ford и Chevrolet. '
        || E'Каждой руководит директор: он собирает состав, подписывает контракты, ищет спонсоров и распоряжается бюджетом.\n\n'
        || E'За чистотой борьбы следят стюарды, а за каждую веху — первую победу, первый подиум, пятидесятый старт — лига вручает награды, которые навсегда остаются в профиле пилота.'),

    jsonb_build_object('color', public.hex_color('#22c55e'),
      'image', jsonb_build_object('url', public.discord_banner('info-join')),
      'title', 'Как попасть на старт',
      'description',
        E'В IMF гоняются только заводские пилоты — те, кто подписал контракт с одной из восьми команд лиги. Путь к стартовой решётке лежит через команду.\n\n'
        || E'Сначала зайдите на [сайт лиги](' || site || E'/) и войдите через Roblox. '
        || E'Затем заполните профиль: имя, страну и гоночный номер, под которым вас будут узнавать на трассе.\n\n'
        || E'Дальше главное — место в команде. На странице [команд](' || site || E'/teams/) можно подать заявку в любую из них или дождаться приглашения от директора. '
        || E'Помните, что после первой гонки сезона переходы между командами возможны только в трансферные окна, а новичкам без стартов двери открыты всегда.\n\n'
        || E'Когда контракт подписан, откройте [календарь](' || site || E'/calendar/) и запишитесь на этап. Директор гонки подтвердит допуск, вы получите ссылку на сервер, а за час до старта придёт напоминание.\n\n'
        || E'Создание собственных команд появится в лиге позже.'),

    jsonb_build_object('color', public.hex_color('#eab308'),
      'image', jsonb_build_object('url', public.discord_banner('info-format')),
      'title', 'Формат гонок',
      'description',
        E'Этапы бывают двух видов.\n\n'
        || E'Спринт — короткая гонка, где каждый сам за себя. Здесь нет времени на раскачку: всё решают старт, торможения и смелость в атаке.\n\n'
        || E'Гонка на выносливость — испытание для всей команды. Экипаж из нескольких пилотов делит машину, сменяя друг друга за рулём, а исход часто решается стратегией и пит-стопами. '
        || E'Очки получают те, кто провёл за рулём положенное время.\n\n'
        || E'Таблицы очков, штрафы и все тонкости собраны в [регламенте](' || site || E'/rules/).'),

    jsonb_build_object('color', public.hex_color('#a78bfa'),
      'image', jsonb_build_object('url', public.discord_banner('info-license')),
      'title', 'Лицензии и рейтинги',
      'description',
        E'Каждый пилот начинает с лицензии Bronze, а дальше путь ведёт через Silver и Gold к Platinum. Повышение выдаётся по заявке, когда результаты говорят сами за себя.\n\n'
        || E'Safety Rating показывает, насколько чисто вы гоняетесь: шкала от 0 до 4,99, на старте у всех 2,50. '
        || E'Рейтинг отражает скорость в сравнении с соперниками и начинается с 1500.\n\n'
        || E'*Быстрота без аккуратности не приводит к титулу. Чемпионами становятся те, кто умеет и то и другое.*'),

    jsonb_build_object('color', public.hex_color('#5865f2'),
      'image', jsonb_build_object('url', public.discord_banner('info-channels')),
      'title', 'Навигация по серверу',
      'description',
        E'В канале «объявления» выходят новости лиги, изменения регламента и назначения директоров.\n\n'
        || E'«Календарь» сообщает о новых этапах и напоминает о старте.\n\n'
        || E'В «результатах» появляются итоги гонок, подиумы и вручённые титулы.\n\n'
        || E'«Решения стюардов» хранят протесты и штрафы, а «трансферы» — контракты, уходы и даты трансферных окон.\n\n'
        || E'Все эти сообщения приходят с сайта сами, так что ничего важного не пройдёт мимо.'),

    jsonb_build_object('color', public.hex_color('#dc2626'),
      'image', jsonb_build_object('url', public.discord_banner('info-links')),
      'title', 'Всё о лиге — на сайте',
      'description',
        E'На сайте собрано всё, что происходит в федерации: [календарь](' || site || E'/calendar/), [турнирные таблицы](' || site || E'/standings/), '
        || E'[статистика сезона](' || site || E'/stats/), [команды](' || site || E'/teams/), [трансферы](' || site || E'/transfers/), '
        || E'[регламент](' || site || E'/rules/) и [новости](' || site || E'/news/).\n\n'
        || E'Увидимся на стартовой решётке.',
      'footer', jsonb_build_object('text', 'IMF GT3 · International Motorsport Federation', 'icon_url', public.discord_banner('icon')))
  );

  perform net.http_post(
    url := u,
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('username', 'IMF GT3', 'avatar_url', public.discord_banner('icon'), 'embeds', e));
end $$;
revoke execute on function public.discord_publish_info() from public, anon;
grant execute on function public.discord_publish_info() to authenticated;
