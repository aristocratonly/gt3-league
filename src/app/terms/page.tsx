import { LegalDoc, type LegalSection } from "@/components/LegalDoc";

export const metadata = { title: "Terms of Service" };

const en: LegalSection[] = [
  { h: "About the service", p: [
    "This website is run by International Motorsport Federation (IMF), a non-commercial, fan-run GT3 racing league played in Roblox. It is free to use. IMF is not affiliated with or endorsed by Roblox Corporation, the FIA, SRO or any car manufacturer. All money amounts on the site (budgets, salaries, prize money) are virtual league currency with no real-world value.",
  ] },
  { h: "Accounts", p: [
    "You sign in with your Roblox account through Roblox OAuth. You must follow the Roblox Terms of Use and be allowed by Roblox to authorize third-party apps. One person may have only one league account. You are responsible for activity under your account.",
  ] },
  { h: "League rules and conduct", p: [
    "Participation in races is governed by the league regulations published on the Rules page. Do not cheat, exploit bugs, impersonate others, harass members or post offensive content. League stewards and administration may warn, penalise, suspend or remove accounts that break the regulations or these terms.",
  ] },
  { h: "Your content", p: [
    "Content you submit (profile details, team liveries, press releases, protests and similar) must be yours or used with permission. By submitting it you allow IMF to show it on the site, in the league Discord server and in league media posts.",
  ] },
  { h: "Availability and liability", p: [
    "The service is provided as is, without warranties. We may change, pause or stop any part of it. To the extent permitted by law, IMF is not liable for any loss arising from use of the site.",
  ] },
  { h: "Privacy", p: [
    "How we handle personal data is described in the Privacy Policy.",
  ] },
  { h: "Changes and contact", p: [
    "We may update these terms; the date at the top shows the latest version. Continued use after an update means you accept it. Questions go to the league administration in the IMF Discord server.",
  ] },
];

const ru: LegalSection[] = [
  { h: "О сервисе", p: [
    "Сайт ведёт International Motorsport Federation (IMF) — некоммерческая любительская GT3-лига в Roblox. Пользоваться им бесплатно. IMF не связана с Roblox Corporation, FIA, SRO и автопроизводителями и не одобрена ими. Все суммы на сайте (бюджеты, зарплаты, призовые) — виртуальная валюта лиги без реальной стоимости.",
  ] },
  { h: "Аккаунты", p: [
    "Вход выполняется через аккаунт Roblox по протоколу OAuth. Вы обязаны соблюдать правила Roblox, и Roblox должен разрешать вашему аккаунту подключать сторонние приложения. У одного человека может быть только один аккаунт лиги, за действия в нём отвечает его владелец.",
  ] },
  { h: "Регламент и поведение", p: [
    "Участие в гонках регулируется регламентом лиги на странице «Правила». Запрещены читы, использование багов, выдача себя за другого, травля участников и оскорбительные материалы. Стюарды и администрация вправе выносить предупреждения и наказания, отстранять и удалять аккаунты за нарушение регламента или этих условий.",
  ] },
  { h: "Ваши материалы", p: [
    "Материалы, которые вы загружаете (профиль, ливреи, пресс-релизы, протесты и другое), должны принадлежать вам или использоваться с разрешения. Загружая их, вы разрешаете IMF показывать их на сайте, в Discord-сервере лиги и в публикациях лиги.",
  ] },
  { h: "Доступность и ответственность", p: [
    "Сервис предоставляется «как есть», без гарантий. Мы можем менять, приостанавливать или закрывать любую его часть. В пределах, допустимых законом, IMF не отвечает за убытки от использования сайта.",
  ] },
  { h: "Персональные данные", p: [
    "Порядок обработки данных описан в Политике конфиденциальности.",
  ] },
  { h: "Изменения и связь", p: [
    "Условия могут обновляться, дата последней редакции указана вверху. Продолжая пользоваться сайтом после обновления, вы принимаете новую редакцию. Вопросы принимает администрация лиги в Discord-сервере IMF.",
  ] },
];

export default function TermsPage() {
  return <LegalDoc title="Terms of Service / Условия использования" updated="Last updated 11 December 2026" en={en} ru={ru} />;
}
