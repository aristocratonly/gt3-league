"use client";

import { driverName } from "@/lib/name";

import Link from "next/link";
import { useMemo, useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { RaceEvent, RaceType, Result, Season, Team } from "@/lib/types";
import { must, useQuery } from "@/lib/useQuery";
import { Empty, LicenseBadge, Loading, Page, PageHeader, TeamDot } from "@/components/ui";

type Tab = "drivers" | "teams" | "rating";
type CrewPts = { event_id: string; team_id: string | null; points: number; finish_position: number | null };

export default function StandingsPage() {
  const [tab, setTab] = useState<Tab>("drivers");
  const [kind, setKind] = useState<"all" | RaceType>("all");
  const [picked, setSeasonId] = useState<string | null>(null);

  const base = useQuery(async () => {
    const [seasons, teams, profiles] = await Promise.all([
      must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })),
      must(supabase.from("teams").select("*")),
      must(supabase.from("profiles").select("*").eq("is_banned", false)),
    ]);
    return { seasons: seasons as Season[], teams: teams as Team[], profiles: profiles as Profile[] };
  });
  const seasonId = picked ?? (base.data?.seasons.find((s) => s.is_active) ?? base.data?.seasons[0])?.id ?? null;


  const season = useQuery(async () => {
    if (!seasonId) return { events: [] as RaceEvent[], results: [] as Result[], crews: [] as CrewPts[] };
    const events = await must(supabase.from("events").select("*").eq("season_id", seasonId).eq("status", "finished").order("round")) as RaceEvent[];
    if (!events.length) return { events, results: [] as Result[], crews: [] as CrewPts[] };
    const ids = events.map((e) => e.id);
    // driver_points: спринт + выносливость (очки экипажа тем, кто выполнил норму)
    const [results, crews] = await Promise.all([
      must(supabase.from("driver_points").select("*").in("event_id", ids)) as Promise<Result[]>,
      must(supabase.from("crew_results").select("event_id, team_id, points, finish_position").in("event_id", ids)) as Promise<CrewPts[]>,
    ]);
    return { events, results, crews };
  }, [seasonId]);

  const tables = useMemo(() => {
    if (!base.data || !season.data) return null;
    const { teams, profiles } = base.data;
    const evType = new Map(season.data.events.map((e) => [e.id, e.race_type]));
    const pick = (id: string) => kind === "all" || evType.get(id) === kind;
    const events = season.data.events.filter((e) => pick(e.id));
    const results = season.data.results.filter((r) => pick(r.event_id));
    // для команд: спринт — сумма пилотов, выносливость — очки экипажа один раз
    const teamPts = [
      ...results.filter((r) => evType.get(r.event_id) === "sprint"),
      ...season.data.crews.filter((c) => pick(c.event_id)),
    ] as { event_id: string; team_id: string | null; points: number; finish_position: number | null }[];
    const teamById = new Map(teams.map((t) => [t.id, t]));
    const profById = new Map(profiles.map((p) => [p.id, p]));

    const drivers = new Map<string, { p: Profile; pts: number; wins: number; podiums: number; perEvent: Record<string, Result> }>();
    for (const r of results) {
      const p = profById.get(r.profile_id);
      if (!p) continue;
      const row = drivers.get(p.id) ?? { p, pts: 0, wins: 0, podiums: 0, perEvent: {} };
      row.pts += Number(r.points);
      if (r.finish_position === 1) row.wins++;
      if (r.finish_position && r.finish_position <= 3) row.podiums++;
      row.perEvent[r.event_id] = r;
      drivers.set(p.id, row);
    }
    const driverRows = [...drivers.values()].sort((a, b) => b.pts - a.pts || b.wins - a.wins || b.podiums - a.podiums);

    const teamRows = teams
      .map((t) => {
        const rs = teamPts.filter((r) => r.team_id === t.id);
        return {
          t,
          pts: rs.reduce((s, r) => s + Number(r.points), 0),
          wins: rs.filter((r) => r.finish_position === 1).length,
          perEvent: Object.fromEntries(events.map((e) => [e.id, rs.filter((r) => r.event_id === e.id).reduce((s, r) => s + Number(r.points), 0)])),
        };
      })
      .sort((a, b) => b.pts - a.pts || b.wins - a.wins);

    const ratingRows = [...profiles].sort((a, b) => b.rating - a.rating);
    return { driverRows, teamRows, ratingRows, events, teamById };
  }, [base.data, season.data, kind]);

  const err = base.error ?? season.error;
  const podiumColor = (i: number) => (i === 0 ? "text-yellow-400" : i === 1 ? "text-zinc-300" : i === 2 ? "text-amber-600" : "");

  return (
    <Page>
      <PageHeader title="Таблицы">
        <Link href="/seasons/" className="rounded-full border border-white/15 px-4 py-2 text-xs font-bold uppercase hover:bg-white/10">Архив сезонов</Link>
        {base.data && base.data.seasons.length > 1 && tab !== "rating" && (
          <select value={seasonId ?? ""} onChange={(e) => setSeasonId(e.target.value)} className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm">
            {base.data.seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
      </PageHeader>

      <div className="mb-6 flex flex-wrap gap-2">
        {([["drivers", "Личный зачёт"], ["teams", "Командный зачёт"], ["rating", "Рейтинг пилотов"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`rounded px-3 py-2 text-xs font-bold uppercase sm:px-4 sm:text-sm ${tab === k ? "bg-white text-black" : "bg-white/5 hover:bg-white/10"}`}>{l}</button>
        ))}
        {tab !== "rating" && (
          <div className="flex gap-1 rounded-lg bg-white/5 p-1 sm:ml-auto">
            {([["all", "Общий"], ["sprint", "Спринт"], ["endurance", "Выносливость"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setKind(k)} className={`rounded px-3 py-1 text-xs font-bold uppercase ${kind === k ? (k === "endurance" ? "bg-sky-400 text-black" : k === "sprint" ? "bg-red-600" : "bg-white text-black") : "text-white/60 hover:text-white"}`}>{l}</button>
            ))}
          </div>
        )}
      </div>

      {err ? <Empty>Ошибка: {err}</Empty> : !tables ? <Loading /> : (
        <div className="overflow-x-auto">
          {tab === "drivers" && (tables.driverRows.length === 0 ? <Empty>В этом сезоне ещё нет результатов</Empty> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-white/40">
                <tr>
                  <th className="w-12 py-2">#</th><th>Пилот</th><th>Команда</th>
                  {tables.events.map((e) => <th key={e.id} className={`w-12 text-center ${e.race_type === "endurance" ? "text-sky-300" : ""}`} title={`${e.title} · ${e.race_type === "endurance" ? "выносливость" : "спринт"}`}>R{e.round}</th>)}
                  <th className="text-center">Победы</th><th className="text-right">Очки</th>
                </tr>
              </thead>
              <tbody>
                {tables.driverRows.map((row, i) => {
                  const t = tables.teamById.get(row.p.team_id ?? "");
                  return (
                    <tr key={row.p.id} className="border-t border-white/5 hover:bg-white/5">
                      <td className={`py-2.5 text-lg font-black italic ${podiumColor(i)}`}>{i + 1}</td>
                      <td>
                        <Link href={`/drivers/view/?id=${row.p.id}`} className="flex items-center gap-3 hover:text-red-500">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={row.p.avatar_url ?? undefined} alt="" className="h-7 w-7 rounded-full bg-white/10" />
                          <span className="font-semibold">{driverName(row.p)}</span>
                          <LicenseBadge license={row.p.license} />
                        </Link>
                      </td>
                      <td><span className="flex items-center gap-2 text-white/60"><TeamDot color={t?.color_primary} />{t?.name ?? "—"}</span></td>
                      {tables.events.map((e) => {
                        const r = row.perEvent[e.id];
                        const pos = r?.status === "finished" ? r.finish_position : r ? r.status.toUpperCase() : "";
                        return (
                          <td key={e.id} className={`text-center text-xs ${r?.finish_position === 1 ? "font-bold text-yellow-400" : r?.finish_position && r.finish_position <= 3 ? "font-bold" : "text-white/60"}`}>
                            {pos}
                          </td>
                        );
                      })}
                      <td className="text-center">{row.wins}</td>
                      <td className="text-right text-lg font-black">{row.pts}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          ))}

          {tab === "teams" && (tables.teamRows.length === 0 ? <Empty>Команд пока нет</Empty> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-white/40">
                <tr>
                  <th className="w-12 py-2">#</th><th>Команда</th>
                  {tables.events.map((e) => <th key={e.id} className={`w-12 text-center ${e.race_type === "endurance" ? "text-sky-300" : ""}`} title={`${e.title} · ${e.race_type === "endurance" ? "выносливость" : "спринт"}`}>R{e.round}</th>)}
                  <th className="text-center">Победы</th><th className="text-right">Очки</th>
                </tr>
              </thead>
              <tbody>
                {tables.teamRows.map((row, i) => (
                  <tr key={row.t.id} className="border-t border-white/5 hover:bg-white/5">
                    <td className={`py-2.5 text-lg font-black italic ${podiumColor(i)}`}>{i + 1}</td>
                    <td>
                      <Link href={`/teams/view/?id=${row.t.id}`} className="flex items-center gap-3 font-semibold hover:text-red-500">
                        <span className="h-6 w-1.5 rounded" style={{ background: row.t.color_primary }} />{row.t.name}
                        <span className="font-normal text-white/40">{row.t.car_brand}</span>
                      </Link>
                    </td>
                    {tables.events.map((e) => <td key={e.id} className="text-center text-xs text-white/60">{row.perEvent[e.id] || ""}</td>)}
                    <td className="text-center">{row.wins}</td>
                    <td className="text-right text-lg font-black">{row.pts}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          ))}

          {tab === "rating" && (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-white/40">
                <tr><th className="w-12 py-2">#</th><th>Пилот</th><th>Лицензия</th><th>Safety Rating</th><th className="text-right">Рейтинг</th></tr>
              </thead>
              <tbody>
                {tables.ratingRows.map((p, i) => (
                  <tr key={p.id} className="border-t border-white/5 hover:bg-white/5">
                    <td className={`py-2.5 text-lg font-black italic ${podiumColor(i)}`}>{i + 1}</td>
                    <td>
                      <Link href={`/drivers/view/?id=${p.id}`} className="flex items-center gap-3 hover:text-red-500">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.avatar_url ?? undefined} alt="" className="h-7 w-7 rounded-full bg-white/10" />
                        <span className="font-semibold">{driverName(p)}</span>
                      </Link>
                    </td>
                    <td><LicenseBadge license={p.license} /></td>
                    <td className={Number(p.safety_rating) < 2 ? "text-red-400" : Number(p.safety_rating) >= 4 ? "text-emerald-400" : ""}>
                      {Number(p.safety_rating).toFixed(2)}
                    </td>
                    <td className="text-right text-lg font-black">{p.rating}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </div>
      )}
    </Page>
  );
}
