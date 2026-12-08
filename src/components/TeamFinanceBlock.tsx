"use client";

import { supabase } from "@/lib/supabase";
import type { Season } from "@/lib/types";
import { fmtDate } from "@/lib/format";
import { useQuery } from "@/lib/useQuery";
import { eur, TX_KIND, type Sponsor, type TeamTx } from "@/lib/economy";
import { SponsorBadge } from "./SponsorBadge";

/** Публичный блок: бюджет, спонсоры и последние операции команды. */
export function TeamFinanceBlock({ teamId }: { teamId: string }) {
  const { data } = useQuery(async () => {
    const { data: s } = await supabase.from("seasons").select("*").eq("is_active", true).maybeSingle();
    if (!s) return null;
    const season = s as Season;
    const [tx, sp] = await Promise.all([
      supabase.from("team_transactions").select("*").eq("team_id", teamId).eq("season_id", season.id).order("created_at", { ascending: false }),
      supabase.from("team_sponsors").select("sponsors(*)").eq("team_id", teamId).eq("season_id", season.id),
    ]);
    if (tx.error) return null; // миграция экономики ещё не применена
    return { season, tx: (tx.data ?? []) as TeamTx[], sponsors: ((sp.data ?? []) as unknown as { sponsors: Sponsor }[]).map((x) => x.sponsors) };
  }, [teamId]);
  if (!data || (!data.tx.length && !data.sponsors.length)) return null;

  const balance = data.tx.reduce((s, x) => s + Number(x.amount), 0);
  const income = data.tx.filter((x) => x.amount > 0 && x.kind !== "start").reduce((s, x) => s + Number(x.amount), 0);
  const spent = -data.tx.filter((x) => x.amount < 0).reduce((s, x) => s + Number(x.amount), 0);

  return (
    <section className="mt-14">
      <h2 className="mb-4 text-2xl font-black italic uppercase">Финансы · {data.season.name}</h2>
      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        <div className="space-y-3">
          <div className={`rounded-2xl border p-5 ${balance < 0 ? "border-red-500/40 bg-red-500/10" : "border-white/10 bg-gradient-to-br from-emerald-500/10 to-transparent"}`}>
            <div className="text-[11px] font-bold uppercase text-white/50">Бюджет</div>
            <div className={`text-4xl font-black ${balance < 0 ? "text-red-400" : ""}`}>{eur(balance)}</div>
            <div className="mt-2 flex gap-4 text-sm"><span className="text-emerald-400">{eur(income, true)}</span><span className="text-red-400">{eur(-spent)}</span></div>
          </div>
          {data.sponsors.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <div className="mb-3 text-[11px] font-bold uppercase text-white/50">Спонсоры</div>
              <div className="space-y-2">{data.sponsors.map((s) => <div key={s.id} className="flex items-center gap-3"><SponsorBadge s={s} size={32} /><span className="font-semibold">{s.name}</span></div>)}</div>
            </div>
          )}
        </div>
        <div className="divide-y divide-white/5 rounded-2xl border border-white/10">
          {data.tx.slice(0, 12).map((x) => (
            <div key={x.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="w-6 text-center">{TX_KIND[x.kind]?.icon}</span>
              <span className="min-w-0 flex-1 truncate">{x.note ?? TX_KIND[x.kind]?.label}</span>
              <span className="hidden text-xs text-white/35 sm:block">{fmtDate(x.created_at)}</span>
              <span className={`w-28 text-right font-mono font-bold ${x.amount >= 0 ? "text-emerald-400" : "text-red-400"}`}>{eur(x.amount, true)}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
