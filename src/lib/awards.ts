export interface Award { code: string; title: string; description: string; icon: string; tier: "bronze" | "silver" | "gold" | "legend"; manual: boolean; sort: number }
export interface ProfileAward { id: number; profile_id: string; award_code: string; season_id: string | null; note: string | null; awarded_at: string; seasons?: { name: string } | null }

export const TIER_STYLE: Record<Award["tier"], { ring: string; bg: string; label: string }> = {
  bronze: { ring: "ring-amber-700/50", bg: "from-amber-900/40 to-amber-950/10", label: "Бронза" },
  silver: { ring: "ring-slate-300/40", bg: "from-slate-400/25 to-slate-600/5", label: "Серебро" },
  gold:   { ring: "ring-yellow-400/60", bg: "from-yellow-500/30 to-yellow-700/5", label: "Золото" },
  legend: { ring: "ring-fuchsia-400/60", bg: "from-fuchsia-500/30 via-red-500/15 to-transparent", label: "Легенда" },
};
