"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { must, useQuery } from "@/lib/useQuery";
import type { Goal, Press } from "@/lib/teamExtras";
import { eur, logoSrc } from "@/lib/economy";
import { GoalCard } from "./team-panel/GoalsTab";

/** Цели команды на сезон — на публичной странице. */
export function TeamGoalsPublic({ teamId }: { teamId: string }) {
  const { data } = useQuery(async () => {
    const { data: s } = await supabase.from("seasons").select("id").eq("is_active", true).maybeSingle();
    if (!s) return [];
    const { data: g, error } = await supabase.from("team_goal_progress").select("*").eq("team_id", teamId).eq("season_id", s.id).order("created_at");
    return error ? [] : (g as Goal[]);
  }, [teamId]);
  if (!data?.length) return null;
  return (
    <section className="mt-14">
      <h2 className="mb-4 text-2xl font-black italic uppercase">Цели на сезон</h2>
      <div className="grid gap-3 md:grid-cols-2">{data.map((g) => <GoalCard key={g.id} g={g} />)}</div>
    </section>
  );
}

/** Лента пресс-релизов команды. */
export function TeamPressFeed({ teamId, color }: { teamId: string; color?: string | null }) {
  const [open, setOpen] = useState<string | null>(null);
  const { data } = useQuery(async () => {
    const { data, error } = await supabase.from("team_press").select("*").eq("team_id", teamId).order("created_at", { ascending: false }).limit(6);
    return error ? [] : (data as Press[]);
  }, [teamId]);
  if (!data?.length) return null;
  return (
    <section className="mt-14">
      <h2 className="mb-4 text-2xl font-black italic uppercase">Пресс-релизы</h2>
      <div className="space-y-3">
        {data.map((p) => (
          <article key={p.id} className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]" style={{ borderLeft: `4px solid ${color ?? "#dc2626"}` }}>
            {p.cover_url && <img src={p.cover_url} alt="" className="max-h-64 w-full object-cover" />}
            <button onClick={() => setOpen(open === p.id ? null : p.id)} className="block w-full p-5 text-left">
              <div className="text-xs text-white/40">{new Date(p.created_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })}</div>
              <h3 className="mt-1 text-lg font-black">{p.title}</h3>
              <p className={`mt-2 whitespace-pre-line text-sm leading-relaxed text-white/70 ${open === p.id ? "" : "line-clamp-3"}`}>{p.body}</p>
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}

type Fin = { team_id: string; name: string; color_primary: string | null; logo_url: string | null; balance: number; income: number; spent: number; invest_levels: number; sponsors: number };

/** Финансовая таблица лиги. */
export function LeagueFinances() {
  const { data } = useQuery(async () => {
    const { data, error } = await supabase.from("league_finances").select("*").order("balance", { ascending: false });
    return error ? [] : (data as Fin[]);
  });
  if (!data?.length) return null;
  return (
    <section className="mt-10">
      <h2 className="mb-1 text-xl font-black uppercase italic">Финансы команд</h2>
      <p className="mb-4 text-sm text-white/45">Бюджеты открыты: доходы, расходы и вложения в развитие за сезон</p>
      <div className="overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="text-left text-[11px] uppercase tracking-wider text-white/40">
            <tr><th className="px-4 py-3">Команда</th><th className="px-4 py-3 text-right">Бюджет</th><th className="px-4 py-3 text-right">Доходы</th><th className="px-4 py-3 text-right">Расходы</th><th className="px-4 py-3 text-right">Развитие</th></tr>
          </thead>
          <tbody>
            {data.map((t) => (
              <tr key={t.team_id} className="border-t border-white/5">
                <td className="px-4 py-3">
                  <Link href={`/teams/view/?id=${t.team_id}`} className="flex items-center gap-3 font-bold hover:underline">
                    <span className="h-6 w-1.5 rounded-full" style={{ background: t.color_primary ?? "#666" }} />
                    {t.logo_url && <img src={logoSrc(t.logo_url) ?? undefined} alt="" className="h-6 w-6 object-contain" />}
                    {t.name}
                  </Link>
                </td>
                <td className={`px-4 py-3 text-right font-mono font-bold ${t.balance < 0 ? "text-red-400" : ""}`}>{eur(t.balance)}</td>
                <td className="px-4 py-3 text-right font-mono text-emerald-400">{eur(t.income)}</td>
                <td className="px-4 py-3 text-right font-mono text-red-400">{eur(-t.spent)}</td>
                <td className="px-4 py-3 text-right">{t.invest_levels} / 9</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Свежие пресс-релизы всех команд — для страницы новостей. */
export function LatestPress() {
  const { data } = useQuery(async () => {
    const { data, error } = await supabase.from("team_press").select("*, teams(name, color_primary)").order("created_at", { ascending: false }).limit(6);
    return error ? [] : (data as (Press & { teams: { name: string; color_primary: string | null } })[]);
  });
  if (!data?.length) return null;
  return (
    <section className="mt-14">
      <h2 className="mb-4 text-2xl font-black italic uppercase">Пресс-релизы команд</h2>
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {data.map((p) => (
          <Link key={p.id} href={`/teams/view/?id=${p.team_id}`} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 hover:border-white/25" style={{ borderTop: `3px solid ${p.teams?.color_primary ?? "#dc2626"}` }}>
            <div className="text-xs font-bold uppercase tracking-wider" style={{ color: p.teams?.color_primary ?? undefined }}>{p.teams?.name}</div>
            <h3 className="mt-1 font-black">{p.title}</h3>
            <p className="mt-2 line-clamp-3 text-sm text-white/60">{p.body}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
