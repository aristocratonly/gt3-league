const CODES = [
  "RU","UA","BY","KZ","UZ","KG","TJ","AM","AZ","GE","MD","LV","LT","EE","PL","DE","FR","GB","IT","ES","PT",
  "NL","BE","AT","CH","CZ","SK","HU","RO","BG","RS","HR","SI","GR","TR","FI","SE","NO","DK","IE","IS",
  "US","CA","MX","BR","AR","CL","CO","PE","JP","KR","CN","IN","ID","TH","VN","PH","MY","SG","AU","NZ",
  "IL","AE","SA","EG","ZA","MA","MN",
];

let cache: { code: string; name: string }[] | null = null;

export function countries() {
  if (cache) return cache;
  const dn = new Intl.DisplayNames(["ru"], { type: "region" });
  cache = CODES.map((code) => ({ code, name: dn.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name, "ru"));
  return cache;
}

export function countryName(code: string | null | undefined) {
  if (!code) return "";
  try { return new Intl.DisplayNames(["ru"], { type: "region" }).of(code) ?? code; } catch { return code; }
}

export const TRAITS = [
  "Агрессивный", "Стабильный", "Квалификатор", "Дождевик", "Тактик", "Чистый пилот",
  "Мастер старта", "Обгонщик", "Защитник", "Бережёт шины", "Командный игрок", "Ночные гонки",
];
