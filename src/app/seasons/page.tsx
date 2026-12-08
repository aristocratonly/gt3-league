"use client";

import Link from "next/link";
import { supabase, type Profile } from "@/lib/supabase";
import type { ConstructorRow, Season, Team } from "@/lib/types";
import { driverName } from "@/lib/name";
import { fmtDate } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { TeamEmblem } from "@/components/TeamEmblem";
import { Empty, Loading, Page, PageHeader } from "@/components/ui";

type DP = { season_id: string; profile_id: string; points: number; finish_position: number | null; status: string };

/** Архив: чемпионы и призёры каждого сезона. */
export default function SeasonsPage() {
  const { data, error } = useQuery(async () => {
    const [seasons, dp, cs, profiles, teams, events] = await Promise.all([
      must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })),
      must(supabase.from("driver_points").select("season_id, profile_id, points, finish_position, status")),
      must(supabase.from("constructors_standings").select("*")),
      must(supabase.from("profiles").select("*")),
      must(supabase.from("teams").select("*")),
      must(supabase.from("events").select("season_id, status")),
    ]);
    return {
      seasons: seasons as Season[], dp: dp as DP[], cs: cs as ConstructorRow[],
      profiles: new Map((profiles as Profile[]).map((p) => [p.id, p])), teams: new Map((teams as Team[]).map((t) => [t.id, t])),
      events: events as { season_id: string; status: string }[],
    };
  });

  if (error) return <Page><Empty>Ошибка: {error}</Empty></Page>;
  if (!data) return <Page><Loading /></Page>;

  return (
    <Page>
      <PageHeader title="Архив сезонов" subtitle="Чемпионы и призёры за всю историю лиги" />
      {data.seasons.length === 0 ? <Empty>Сезонов пока нет</Empty> : (
        <div className="space-y-6">
          {data.seasons.map((s) => {
            const tot = new Map<string, { pts: number; wins: number }>();
            for (const r of data.dp.filter((x) => x.season_id === s.id)) {
              const t = tot.get(r.profile_id) ?? { pts: 0, wins: 0 };
              t.pts += Number(r.points); if (r.status === "finished" && r.finish_position === 1) t.wins++;
              tot.set(r.profile_id, t);
            }
            const drivers = [...tot.entries()].sort((a, b) => b[1].pts - a[1].pts || b[1].wins - a[1].wins).slice(0, 3);
            const cons = data.cs.filter((c) => c.season_id === s.id).sort((a, b) => Number(b.total_points) - Number(a.total_points)).slice(0, 3);
            const ev = data.events.filter((e) => e.season_id === s.id);
            const done = ev.filter((e) => e.status === "finished").length;
            return (
              <section key={s.id} className={`overflow-hidden rounded-2xl border ${s.is_active ? "border-red-600/40" : "border-white/10"} bg-white/[0.03]`}>
                <div className="flex flex-wrap items-center gap-3 border-b border-white/10 px-6 py-4">
                  <h2 className="text-2xl font-black uppercase italic">{s.name}</h2>
                  {s.is_active && <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase">Идёт сейчас</span>}
                  <span className="text-sm text-white/45">{s.starts_on ? fmtDate(s.starts_on) : ""}{s.ends_on ? ` — ${fmtDate(s.ends_on)}` : ""} · этапов {done}/{ev.length}</span>
                  <Link href="/standings/" className="ml-auto text-sm text-white/50 hover:text-white">Таблицы →</Link>
                </div>
                <div className="grid gap-px bg-white/5 md:grid-cols-2">
                  <div className="bg-[#0d0d10] p-6">
                    <div className="mb-4 text-xs font-bold uppercase tracking-widest text-white/40">{s.is_active ? "Лидеры" : "Чемпион и призёры"}</div>
                    {drivers.length === 0 ? <p className="text-sm text-white/35">Результатов нет</p> : drivers.map(([pid, t], i) => {
                      const p = data.profiles.get(pid);
                      return p && (
                        <Link key={pid} href={`/drivers/view/?id=${pid}`} className="flex items-center gap-3 rounded-lg py-2 hover:bg-white/5">
                          <span className="w-8 text-center text-xl">{["🥇", "🥈", "🥉"][i]}</span>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={p.avatar_url ?? undefined} alt="" className="h-9 w-9 rounded-full bg-white/10" />
                          <span className={`flex-1 font-bold ${i === 0 ? "text-lg" : ""}`}>{driverName(p)}</span>
                          <span className="text-sm text-white/45">{t.wins} поб.</span>
                          <span className="w-16 text-right font-black">{t.pts}</span>
                        </Link>
                      );
                    })}
                  </div>
                  <div className="bg-[#0d0d10] p-6">
                    <div className="mb-4 text-xs font-bold uppercase tracking-widest text-white/40">Кубок конструкторов</div>
                    {cons.length === 0 ? <p className="text-sm text-white/35">Результатов нет</p> : cons.map((c, i) => {
                      const t = data.teams.get(c.team_id);
                      return t && (
                        <Link key={c.team_id} href={`/teams/view/?id=${t.id}`} className="flex items-center gap-3 rounded-lg py-2 hover:bg-white/5">
                          <span className="w-8 text-center text-xl">{["🥇", "🥈", "🥉"][i]}</span>
                          <TeamEmblem team={t} size={32} />
                          <span className={`flex-1 font-bold ${i === 0 ? "text-lg" : ""}`}>{t.name}</span>
                          <span className="text-sm text-white/45">{c.wins} поб.</span>
                          <span className="w-16 text-right font-black">{Number(c.total_points)}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </Page>
  );
}
