/** Разделы сайта. Похожие страницы собраны в один раздел, внутри — вкладки во второй строке шапки. */
export interface Hub { label: string; href: string; tabs: { href: string; label: string }[] }

export const HUBS: Hub[] = [
  { label: "Главная", href: "/", tabs: [] },
  { label: "Календарь", href: "/calendar/", tabs: [
    { href: "/calendar/", label: "Этапы сезона" },
    { href: "/tracks/", label: "Трассы" },
  ] },
  { label: "Чемпионат", href: "/standings/", tabs: [
    { href: "/standings/", label: "Таблицы" },
    { href: "/stats/", label: "Статистика" },
    { href: "/predictions/", label: "Прогнозы" },
    { href: "/seasons/", label: "Архив сезонов" },
  ] },
  { label: "Паддок", href: "/teams/", tabs: [
    { href: "/teams/", label: "Команды и составы" },
    { href: "/drivers/", label: "Все пилоты" },
    { href: "/drivers/compare/", label: "Сравнение" },
    { href: "/transfers/", label: "Трансферы" },
  ] },
  { label: "Новости", href: "/news/", tabs: [] },
  { label: "Регламент", href: "/rules/", tabs: [] },
];

const norm = (p: string) => (p.endsWith("/") ? p : `${p}/`);

/** Самая точная вкладка для адреса (у /drivers/compare/ приоритет над /drivers/). */
export function activeTab(path: string, tabs: { href: string }[]) {
  const p = norm(path);
  return tabs.filter((t) => p.startsWith(t.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
}

export function activeHub(path: string): Hub | null {
  const p = norm(path);
  if (p === "/") return HUBS[0];
  return HUBS.find((h) => h.href !== "/" && (p.startsWith(h.href) || h.tabs.some((t) => p.startsWith(t.href)))) ?? null;
}
