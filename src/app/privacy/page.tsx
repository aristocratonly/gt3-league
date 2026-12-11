import { LegalDoc, type LegalSection } from "@/components/LegalDoc";

export const metadata = { title: "Privacy Policy" };

const en: LegalSection[] = [
  { h: "Who we are", p: [
    "International Motorsport Federation (IMF) is a non-commercial, fan-run GT3 racing league played in Roblox. This website shows the league calendar, results, standings, teams and news, and lets league members manage their participation. IMF is not affiliated with Roblox Corporation, the FIA, SRO or any car manufacturer.",
  ] },
  { h: "What we collect", p: [
    "When you sign in with Roblox, we receive from Roblox only the data covered by the openid and profile scopes: your Roblox user ID, username, display name and avatar picture URL. We do not receive your Roblox password, email address, phone number, payment details or any data about your Roblox inventory or purchases.",
    "League activity you create on the site is stored with your account: your driver profile (for example racing number, country and team), race entries and results, penalties and Safety Rating, predictions, applications and similar league records.",
    "If you choose to link Discord, we store your Discord user ID and display name so the league bot can give you the right roles and messages.",
  ] },
  { h: "How we use it", p: [
    "We use this data only to run the league: to sign you in, show your driver profile, publish results and standings, send league notifications on the site and in the league Discord server, and keep a record of official decisions. Your Roblox username, display name, avatar and league results are shown publicly on the site and through the league's public results API, because racing results are public by nature.",
    "We do not sell or rent personal data, we do not show advertising and we do not use tracking or analytics cookies.",
  ] },
  { h: "Storage and processors", p: [
    "Data is stored in a Supabase database. The website is served by GitHub Pages. League announcements are posted to Discord, and selected public league news may be forwarded to our media partners' Telegram channels. Sign-in session data is kept in your browser's local storage only to keep you signed in.",
  ] },
  { h: "Retention and deletion", p: [
    "We keep your account while you take part in the league. You can ask the league administration to delete your account at any time through the IMF Discord server. We will delete your profile and personal data; results of official races may remain in the historical standings without links to your account.",
    "You can also revoke IMF's access at any time in your Roblox account settings, under Authorized Apps.",
  ] },
  { h: "Children", p: [
    "Roblox only allows accounts aged 13 or older to authorize third-party apps. We do not knowingly collect any data beyond the Roblox profile fields listed above.",
  ] },
  { h: "Changes and contact", p: [
    "We may update this policy; the date at the top shows the latest version. Questions and requests go to the league administration in the IMF Discord server.",
  ] },
];

const ru: LegalSection[] = [
  { h: "Кто мы", p: [
    "International Motorsport Federation (IMF) — некоммерческая любительская GT3-лига в Roblox. На сайте публикуются календарь, результаты, зачёты, команды и новости лиги, а участники управляют своим участием. IMF не связана с Roblox Corporation, FIA, SRO и автопроизводителями.",
  ] },
  { h: "Какие данные мы получаем", p: [
    "При входе через Roblox мы получаем от Roblox только данные в рамках прав openid и profile: ваш Roblox ID, имя пользователя, отображаемое имя и ссылку на аватар. Пароль, почта, телефон, платёжные данные, инвентарь и покупки в Roblox нам не передаются.",
    "С вашим аккаунтом хранятся данные о вашем участии в лиге: профиль пилота (номер, страна, команда), заявки и результаты, наказания и Safety Rating, прогнозы и другие записи лиги.",
    "Если вы привязываете Discord, мы храним ваш Discord ID и имя, чтобы бот лиги выдавал нужные роли и сообщения.",
  ] },
  { h: "Зачем они нужны", p: [
    "Данные используются только для работы лиги: вход на сайт, профиль пилота, публикация результатов и зачётов, уведомления на сайте и в Discord-сервере лиги, учёт официальных решений. Имя, аватар и результаты видны публично на сайте и в открытом API результатов лиги.",
    "Мы не продаём и не передаём данные для рекламы, не показываем рекламу и не используем cookies для слежения или аналитики.",
  ] },
  { h: "Где хранятся данные", p: [
    "Данные хранятся в базе Supabase, сайт размещён на GitHub Pages. Объявления лиги публикуются в Discord, часть публичных новостей пересылается в Telegram-каналы информационных партнёров. Данные сессии входа лежат в хранилище вашего браузера только для того, чтобы вы оставались в аккаунте.",
  ] },
  { h: "Срок хранения и удаление", p: [
    "Аккаунт хранится, пока вы участвуете в лиге. Удалить его можно в любой момент по запросу администрации лиги в Discord-сервере IMF: профиль и личные данные будут удалены, результаты официальных гонок могут остаться в истории без связи с аккаунтом.",
    "Отозвать доступ IMF можно и самостоятельно в настройках аккаунта Roblox, в разделе Authorized Apps.",
  ] },
  { h: "Дети", p: [
    "Roblox разрешает подключать сторонние приложения только аккаунтам 13 лет и старше. Сверх перечисленных полей профиля Roblox мы данных не собираем.",
  ] },
  { h: "Изменения и связь", p: [
    "Политика может обновляться, дата последней редакции указана вверху. Вопросы и запросы принимает администрация лиги в Discord-сервере IMF.",
  ] },
];

export default function PrivacyPage() {
  return <LegalDoc title="Privacy Policy / Политика конфиденциальности" updated="Last updated 11 December 2026" en={en} ru={ru} />;
}
