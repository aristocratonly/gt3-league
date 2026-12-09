export type Press = { id: string; team_id: string; title: string; body: string; cover_url: string | null; created_at: string; author_id: string | null };
export type GoalKind = "constructors_top" | "wins" | "podiums" | "points" | "avg_sr" | "clean_finishes" | "custom";
export type Goal = { id: string; team_id: string; season_id: string; kind: GoalKind; param: number | null; title: string | null; status: "active" | "achieved" | "failed"; current: number | null; on_track: boolean | null };

export const GOAL_DEFS: { kind: GoalKind; label: string; param?: string; def?: number; step?: number }[] = [
  { kind: "constructors_top", label: "Место в Кубке конструкторов не ниже", param: "место", def: 3 },
  { kind: "wins", label: "Победы", param: "побед", def: 1 },
  { kind: "podiums", label: "Подиумы", param: "подиумов", def: 3 },
  { kind: "points", label: "Очки команды", param: "очков", def: 100 },
  { kind: "avg_sr", label: "Средний SR состава не ниже", param: "SR", def: 3, step: 0.1 },
  { kind: "clean_finishes", label: "Финиши без инцидентов", param: "финишей", def: 5 },
  { kind: "custom", label: "Особая цель (оценивает администрация)" },
];

export function goalText(g: Pick<Goal, "kind" | "param" | "title">) {
  const p = g.param ?? 0;
  switch (g.kind) {
    case "constructors_top": return p <= 1 ? "Выиграть Кубок конструкторов" : `Финишировать в топ-${p} Кубка конструкторов`;
    case "wins": return `Одержать ${p} ${p === 1 ? "победу" : p < 5 ? "победы" : "побед"}`;
    case "podiums": return `Подняться на подиум ${p} раз`;
    case "points": return `Набрать ${p} очков`;
    case "avg_sr": return `Удержать средний SR состава от ${Number(p).toFixed(2)}`;
    case "clean_finishes": return `${p} финишей без единого инцидента`;
    default: return g.title ?? "Особая цель";
  }
}

export function goalProgress(g: Goal): { pct: number; text: string } {
  const p = Number(g.param ?? 0), c = Number(g.current ?? 0);
  if (g.kind === "custom") return { pct: g.status === "achieved" ? 100 : 0, text: g.status === "achieved" ? "засчитана" : "решает администрация" };
  if (g.kind === "constructors_top") return { pct: g.current == null ? 0 : Math.min(100, (p / Math.max(c, 1)) * 100), text: g.current == null ? "сезон не начался" : `сейчас ${c}-е место` };
  if (g.kind === "avg_sr") return { pct: Math.min(100, (c / Math.max(p, 0.01)) * 100), text: `сейчас ${c.toFixed(2)}` };
  return { pct: Math.min(100, (c / Math.max(p, 1)) * 100), text: `${c} из ${p}` };
}

export const AREAS = [
  { key: "marketing", name: "Маркетинг", effect: (l: number) => `+${10 * l}% к выплатам спонсоров`, about: "Пиар-отдел, медиа и работа с партнёрами. Спонсоры платят больше." },
  { key: "engineering", name: "Инженерный штаб", effect: (l: number) => `+${8 * l}% к призовым`, about: "Аналитика телеметрии и подготовка к этапам. Каждое место приносит больше денег." },
  { key: "academy", name: "Академия пилотов", effect: (l: number) => `−${10 * l}% к зарплатам`, about: "Свои воспитанники и наставничество. Зарплаты пилотов обходятся дешевле." },
] as const;
export const INVEST_COST = [0, 40000, 80000, 150000];

export type Livery = {
  id: number; team_id: string; season_id: string | null; name: string; car: string | null; description: string | null;
  image_url: string; storage_path: string | null; is_primary: boolean; created_at: string;
};
