"use client";

import { supabase } from "@/lib/supabase";
import { TIER_STYLE, type Award, type ProfileAward } from "@/lib/awards";
import { must, useQuery } from "@/lib/useQuery";

/** Полка наград в профиле пилота: полученные ярко, остальные — силуэтами. */
export function AwardsShelf({ profileId }: { profileId: string }) {
  const { data } = useQuery(async () => {
    const [awards, mine] = await Promise.all([
      must(supabase.from("awards").select("*").order("sort")),
      must(supabase.from("profile_awards").select("*, seasons(name)").eq("profile_id", profileId).order("awarded_at")),
    ]);
    return { awards: awards as Award[], mine: mine as ProfileAward[] };
  }, [profileId]);
  if (!data || data.awards.length === 0) return null;

  const got = data.mine;
  const byCode = new Map(data.awards.map((a) => [a.code, a]));
  // сезонные титулы — каждый раз отдельно; достижения — один раз; неполученные достижения — силуэты
  const earned = got.map((g) => ({ a: byCode.get(g.award_code)!, g })).filter((x) => x.a)
    .sort((x, y) => x.a.sort - y.a.sort);
  const locked = data.awards.filter((a) => !a.manual && !got.some((g) => g.award_code === a.code));

  return (
    <section className="mt-10">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-xl font-black uppercase italic">Награды</h2>
        <span className="text-sm text-white/45">{earned.length} получено</span>
      </div>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {earned.map(({ a, g }) => {
          const t = TIER_STYLE[a.tier];
          return (
            <div key={g.id} title={`${a.description}${g.note ? ` — ${g.note}` : ""}`}
              className={`group relative flex flex-col items-center rounded-2xl bg-gradient-to-b ${t.bg} p-3 text-center ring-1 ${t.ring} transition hover:-translate-y-0.5`}>
              <span className="text-3xl drop-shadow">{a.icon}</span>
              <span className="mt-2 text-xs font-black uppercase leading-tight">{a.title}</span>
              <span className="mt-0.5 text-[10px] text-white/50">{g.seasons?.name ?? new Date(g.awarded_at).toLocaleDateString("ru-RU", { month: "short", year: "numeric" })}</span>
            </div>
          );
        })}
        {locked.map((a) => (
          <div key={a.code} title={`Ещё не получено: ${a.description}`}
            className="flex flex-col items-center rounded-2xl border border-dashed border-white/10 p-3 text-center opacity-40 grayscale">
            <span className="text-3xl">{a.icon}</span>
            <span className="mt-2 text-xs font-bold uppercase leading-tight text-white/60">{a.title}</span>
            <span className="mt-0.5 text-[10px] text-white/40">{a.description}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
