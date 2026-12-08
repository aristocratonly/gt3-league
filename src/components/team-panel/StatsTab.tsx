"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { ConstructorRow, RaceEvent, RaceType, Team } from "@/lib/types";
import { driverName } from "@/lib/name";
import { fmtDate } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { Empty, Loading, TeamDot } from "@/components/ui";
import { RaceTypeBadge } from "@/components/panel/PanelShell";
import { Section, Stat, type TeamCtx } from "./shared";

interface DP {
  season_id: string; profile_id: string; team_id: string | null; race_type: RaceType; event_id: string;
  points: number; finish_position: number | null; status: string;
}
type Filter = "all" | RaceType;

function FilterTabs({ value, onChange }: { value: Filter; onChange: (f: Filter) => void }) {
  const opts: [Filter, string][] = [["all", "Общий"], ["sprint", "Спринт"], ["endurance", "Выносливость"]];
  return (
    <div className="flex gap-1 rounded-lg bg-white/5 p-1">
      {opts.map(([k, l]) => (
        <button key={k} onClick={() => onChange(k)} className={`rounded px-3 py-1 text-xs font-bold uppercase ${value === k ? "bg-white text-black" : "text-white/60 hover:text-white"}`}>{l}</button>
      ))}
    </div>
  );
}

function useTeamPoints(ctx: TeamCtx) {
  return useQuery(async () => {
    if (!ctx.season) return null;
    const rows = await must(supabase.from("driver_points").select("*").eq("season_id", ctx.season.id).eq("team_id", ctx.team.id)) as DP[];
    const ids = [...new Set(rows.map((r) => r.profile_id))];
    const evIds = [...new Set(rows.map((r) => r.event_id))];
    const [profiles, events] = await Promise.all([
      ids.length ? must(supabase.from("profiles").select("*").in("id", ids)) : [],
      evIds.length ? must(supabase.from("events").select("*").in("id", evIds)) : [],
    ]);
    return { rows, profiles: profiles as Profile[], events: events as RaceEvent[] };
  }, [ctx.team.id, ctx.season?.id]);
}

export function StatsTab({ ctx }: { ctx: TeamCtx }) {
  const [f, setF] = useState<Filter>("all");
  const { data, error } = useTeamPoints(ctx);
  if (!ctx.season) return <Empty>Нет активного сезона</Empty>;
  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;

  const rows = data.rows.filter((r) => f === "all" || r.race_type === f);
  // у экипажа одна строка на пилота — для командных итогов берём один результат на экипаж/этап
  const sum = (xs: DP[]) => xs.reduce((s, r) => s + Number(r.points), 0);
  const starts = new Set(rows.map((r) => r.event_id)).size;
  const wins = new Set(rows.filter((r) => r.finish_position === 1).map((r) => r.event_id)).size;
  const podiums = rows.filter((r) => r.finish_position && r.finish_position <= 3).length;

  const byDriver = data.profiles.map((p) => {
    const rs = rows.filter((r) => r.profile_id === p.id);
    const fin = rs.filter((r) => r.finish_position);
    return {
      p, pts: sum(rs), starts: rs.length,
      wins: rs.filter((r) => r.finish_position === 1).length,
      podiums: rs.filter((r) => r.finish_position && r.finish_position <= 3).length,
      dnf: rs.filter((r) => r.status === "dnf").length,
      avg: fin.length ? (fin.reduce((s, r) => s + r.finish_position!, 0) / fin.length).toFixed(1) : "—",
    };
  }).filter((d) => d.starts > 0).sort((a, b) => b.pts - a.pts);

  return (
    <>
      <div className="mb-6 flex items-center justify-between">
        <span className="text-sm text-white/50">Сезон «{ctx.season.name}»</span>
        <FilterTabs value={f} onChange={setF} />
      </div>
      <div className="mb-10 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat value={sumTeam(rows)} label="Очков команды" />
        <Stat value={starts} label="Этапов" />
        <Stat value={wins} label="Побед" />
        <Stat value={podiums} label="Подиумов пилотов" />
      </div>
      <Section title="Пилоты">
        {byDriver.length === 0 ? <Empty>Результатов пока нет</Empty> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-white/40">
              <tr><th className="py-2">Пилот</th><th className="text-right">Старты</th><th className="text-right">Победы</th><th className="text-right">Подиумы</th><th className="text-right">Сходы</th><th className="text-right">Ср. финиш</th><th className="text-right">Очки</th></tr>
            </thead>
            <tbody>
              {byDriver.map((d) => (
                <tr key={d.p.id} className="border-t border-white/5">
                  <td className="py-2.5"><Link href={`/drivers/view/?id=${d.p.id}`} className="font-semibold hover:text-red-500">{driverName(d.p)}</Link></td>
                  <td className="text-right">{d.starts}</td><td className="text-right">{d.wins}</td><td className="text-right">{d.podiums}</td>
                  <td className="text-right">{d.dnf}</td><td className="text-right">{d.avg}</td><td className="text-right font-bold">{d.pts}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Section>
    </>
  );
}

/** Очки команды: спринт — сумма пилотов, выносливость — очки экипажа один раз. */
function sumTeam(rows: DP[]) {
  const sprint = rows.filter((r) => r.race_type === "sprint").reduce((s, r) => s + Number(r.points), 0);
  const seen = new Map<string, number>();
  for (const r of rows.filter((r) => r.race_type === "endurance")) {
    const key = `${r.event_id}:${r.finish_position}`;
    seen.set(key, Math.max(seen.get(key) ?? 0, Number(r.points)));
  }
  return sprint + [...seen.values()].reduce((a, b) => a + b, 0);
}

export function ResultsTab({ ctx }: { ctx: TeamCtx }) {
  const { data, error } = useTeamPoints(ctx);
  if (!ctx.season) return <Empty>Нет активного сезона</Empty>;
  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;
  const events = [...data.events].sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  if (!events.length) return <Empty>Команда ещё не выступала в этом сезоне</Empty>;

  return (
    <div className="overflow-x-auto"><table className="w-full text-sm">
      <thead className="text-left text-xs uppercase text-white/40">
        <tr><th className="py-2">Дата</th><th>Тип</th><th>Этап</th><th>Лучший финиш</th><th className="text-right">Очки</th></tr>
      </thead>
      <tbody>
        {events.map((ev) => {
          const rs = data.rows.filter((r) => r.event_id === ev.id);
          const best = rs.map((r) => r.finish_position).filter(Boolean).sort((a, b) => a! - b!)[0];
          return (
            <tr key={ev.id} className="border-t border-white/5">
              <td className="py-2.5 text-white/50">{fmtDate(ev.starts_at)}</td>
              <td><RaceTypeBadge type={ev.race_type} /></td>
              <td><Link href={`/events/view/?id=${ev.id}`} className="hover:text-red-500">R{ev.round} · {ev.title}</Link></td>
              <td className="font-bold">{best ? `P${best}` : "—"}</td>
              <td className="text-right font-bold">{sumTeam(rs)}</td>
            </tr>
          );
        })}
      </tbody>
    </table></div>
  );
}

export function ConstructorsTab({ ctx }: { ctx: TeamCtx }) {
  const [f, setF] = useState<Filter>("all");
  const { data, error } = useQuery(async () => {
    if (!ctx.season) return null;
    const [rows, teams] = await Promise.all([
      must(supabase.from("constructors_standings").select("*").eq("season_id", ctx.season.id)),
      must(supabase.from("teams").select("*")),
    ]);
    return { rows: rows as ConstructorRow[], teams: teams as Team[] };
  }, [ctx.season?.id]);
  if (!ctx.season) return <Empty>Нет активного сезона</Empty>;
  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;

  const pts = (r: ConstructorRow) => Number(f === "sprint" ? r.sprint_points : f === "endurance" ? r.endurance_points : r.total_points);
  const rows = [...data.rows].sort((a, b) => pts(b) - pts(a));
  const team = (id: string) => data.teams.find((t) => t.id === id);

  return (
    <>
      <div className="mb-6 flex items-center justify-between">
        <span className="text-sm text-white/50">Кубок конструкторов · сезон «{ctx.season.name}»</span>
        <FilterTabs value={f} onChange={setF} />
      </div>
      {rows.length === 0 ? <Empty>Очков пока нет</Empty> : (
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-white/40">
            <tr><th className="py-2 w-10">#</th><th>Команда</th><th className="text-right">Спринт</th><th className="text-right">Выносливость</th><th className="text-right">Победы</th><th className="text-right">Очки</th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const t = team(r.team_id);
              return (
                <tr key={r.team_id} className={`border-t border-white/5 ${r.team_id === ctx.team.id ? "bg-red-600/10" : ""}`}>
                  <td className="py-2.5 font-black text-white/50">{i + 1}</td>
                  <td><span className="flex items-center gap-2"><TeamDot color={t?.color_primary} />{t?.name ?? "—"}</span></td>
                  <td className="text-right">{Number(r.sprint_points)}</td>
                  <td className="text-right">{Number(r.endurance_points)}</td>
                  <td className="text-right">{r.wins}</td>
                  <td className="text-right font-black">{pts(r)}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      )}
    </>
  );
}
