import { LegalDoc, type LegalSection } from "@/components/LegalDoc";

export const metadata = { title: "Terms of Service" };

const en: LegalSection[] = [
  { h: "About the service", p: [
    "This website is run by International Motorsport Federation (IMF), a non-commercial, fan-run GT3 racing league played in Roblox. It is free to use. IMF is not affiliated with or endorsed by Roblox Corporation, the FIA, SRO or any car manufacturer. All money amounts on the site (budgets, salaries, prize money) are virtual league currency with no real-world value.",
  ] },
  { h: "Accounts", p: [
    "You sign in with your Roblox account through Roblox OAuth. Anyone who accesses or uses this service must agree to and comply with the Roblox Terms of Use (https://www.roblox.com/info/terms). To sign in, you must also be allowed by Roblox to authorize third-party apps. One person may have only one league account. You are responsible for activity under your account.",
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
  { h: "Relationship with Roblox", p: [
    "These Terms constitute an agreement solely between you and International Motorsport Federation (IMF), not Roblox Corporation.",
    "Roblox Corporation is not affiliated with IMF or this service and is not responsible or liable for your access to or use of this service. Roblox Corporation has no obligation to provide maintenance or technical support for this service.",
    "By accessing or using this service, you acknowledge and agree, to the extent permitted by applicable law, to waive and release Roblox Corporation from any and all claims, liabilities, damages, losses and expenses arising from or related to this service.",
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
    "Вход выполняется через аккаунт Roblox по протоколу OAuth. Каждый, кто получает доступ к сервису или пользуется им, обязан согласиться с условиями использования Roblox (https://www.roblox.com/info/terms) и соблюдать их. Для входа Roblox также должен разрешать вашему аккаунту подключать сторонние приложения. У одного человека может быть только один аккаунт лиги, за действия в нём отвечает его владелец.",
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
  { h: "Отношения с Roblox", p: [
    "Настоящие условия являются соглашением исключительно между вами и International Motorsport Federation (IMF), а не Roblox Corporation.",
    "Roblox Corporation не связана с IMF или данным сервисом, не несёт ответственности за доступ к данному сервису или его использование и не обязана предоставлять техническую поддержку или обслуживание сервиса.",
    "Получая доступ к данному сервису или используя его, вы подтверждаете, что в пределах, допускаемых применимым законодательством, соглашаетесь отказаться от любых претензий к Roblox Corporation и освободить её от ответственности за любые убытки, ущерб и расходы, возникающие в связи с данным сервисом.",
  ] },
  { h: "Персональные данные", p: [
    "Порядок обработки данных описан в Политике конфиденциальности.",
  ] },
  { h: "Изменения и связь", p: [
    "Условия могут обновляться, дата последней редакции указана вверху. Продолжая пользоваться сайтом после обновления, вы принимаете новую редакцию. Вопросы принимает администрация лиги в Discord-сервере IMF.",
  ] },
];

export default function TermsPage() {
  return <LegalDoc title="Terms of Service / Условия использования" updated="Last updated 19 December 2026" en={en} ru={ru} />;
}
