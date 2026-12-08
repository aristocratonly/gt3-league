export interface Sponsor { id: string; name: string; logo_url: string | null; description: string | null; color: string; is_active: boolean }
export interface SponsorGoal { id: string; sponsor_id: string; kind: GoalKind; param: number | null; reward: number; race_type: "sprint" | "endurance" | null }
export type GoalKind = "finish_top" | "podium" | "win" | "pole" | "clean" | "finish" | "gain" | "fastest_lap";
export interface TeamTx { id: number; team_id: string; season_id: string; amount: number; kind: TxKind; note: string | null; event_id: string | null; created_at: string }
export type TxKind = "start" | "salary" | "entry_fee" | "prize" | "sponsor" | "fine" | "manual" | "investment" | "bonus" | "goal";

export const GOAL_KINDS: { key: GoalKind; label: string; param?: string }[] = [
  { key: "finish", label: "Финиш" },
  { key: "finish_top", label: "Финиш в топ-N", param: "N" },
  { key: "podium", label: "Подиум" },
  { key: "win", label: "Победа" },
  { key: "pole", label: "Поул" },
  { key: "clean", label: "Чистая гонка (0 инцидентов)" },
  { key: "gain", label: "Отыграть N+ позиций", param: "N" },
  { key: "fastest_lap", label: "Лучший круг этапа" },
];
export const goalLabel = (g: Pick<SponsorGoal, "kind" | "param">) =>
  g.kind === "finish_top" ? `Финиш в топ-${g.param ?? 10}` : g.kind === "gain" ? `Отыграть ${g.param ?? 3}+ позиций` : GOAL_KINDS.find((k) => k.key === g.kind)?.label ?? g.kind;

export const TX_KIND: Record<TxKind, { label: string; icon: string }> = {
  start: { label: "Стартовый бюджет", icon: "🏦" },
  salary: { label: "Зарплата", icon: "👤" },
  entry_fee: { label: "Взнос за старт", icon: "🎟️" },
  prize: { label: "Призовые", icon: "🏆" },
  sponsor: { label: "Спонсор", icon: "🤝" },
  fine: { label: "Штраф", icon: "⚠️" },
  manual: { label: "Корректировка", icon: "✎" },
  investment: { label: "Инвестиция", icon: "▲" },
  bonus: { label: "Бонус развития", icon: "+" },
  goal: { label: "Премия за цель", icon: "◎" },
};

const nf = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
export const eur = (n: number | string | null | undefined, sign = false) => {
  const v = Number(n ?? 0);
  return `${sign && v > 0 ? "+" : v < 0 ? "−" : ""}${nf.format(Math.abs(v))} €`;
};
export const logoSrc = (u: string | null) => (!u ? null : /^https?:/.test(u) ? u : `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/${u.replace(/^\//, "")}`);
