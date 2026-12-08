"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import { driverName } from "@/lib/name";
import type { RaceEvent, Result, Season, Team } from "@/lib/types";
import { must, useQuery } from "@/lib/useQuery";
import { Empty, Loading, Page, PageHeader } from "@/components/ui";
import { TeamSafetyTable } from "@/components/SafetyRating";
import { LeagueFinances } from "@/components/TeamPublicExtras";

// Категориальная палитра (тёмная тема), фиксированный порядок
const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b"];

type Pts = { event_id: string; profile_id: string; team_id: string | null; points: number; finish_position: number | null; status: string; race_type: string };
type CrewPts = { event_id: string; team_id: string | null; points: number };
type Line = { id: string; name: string; color: string; values: number[]; href: string };

export default function StatsPage() {
  const [picked, setPicked] = useState<string | null>(null);
  const base = useQuery(async () => {
    const [seasons, teams, profiles] = await Promise.all([
      must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })),
      must(supabase.from("teams").select("*")),
      must(supabase.from("profiles").select("*")),
    ]);
    return { seasons: seasons as Season[], teams: teams as Team[], profiles: profiles as Profile[] };
  });
  const seasonId = picked ?? (base.data?.seasons.find((s) => s.is_active) ?? base.data?.seasons[0])?.id ?? null;

  const q = useQuery(async () => {
    const empty = { events: [] as RaceEvent[], pts: [] as Pts[], results: [] as Result[], crews: [] as CrewPts[] };
    if (!seasonId) return empty;
    const events = await must(supabase.from("events").select("*, tracks(name)").eq("season_id", seasonId).eq("status", "finished").order("round")) as RaceEvent[];
    if (!events.length) return { ...empty, events };
    const ids = events.map((e) => e.id);
    const [pts, results, crews] = await Promise.all([
      must(supabase.from("driver_points").select("*").in("event_id", ids)) as Promise<Pts[]>,
      must(supabase.from("results").select("*").in("event_id", ids)) as Promise<Result[]>,
      must(supabase.from("crew_results").select("event_id, team_id, points").in("event_id", ids)) as Promise<CrewPts[]>,
    ]);
    return { events, pts, results, crews };
  }, [seasonId]);

  const s = useMemo(() => {
    if (!base.data || !q.data) return null;
    const { events, pts, results, crews } = q.data;
    const prof = new Map(base.data.profiles.map((p) => [p.id, p]));
    const team = new Map(base.data.teams.map((t) => [t.id, t]));
    const idx = new Map(events.map((e, i) => [e.id, i]));
    const evType = new Map(events.map((e) => [e.id, e.race_type]));

    // накопленные очки по этапам
    const cum = (rows: { key: string; ev: string; p: number }[]) => {
      const m = new Map<string, number[]>();
      for (const r of rows) {
        const a = m.get(r.key) ?? events.map(() => 0);
        a[idx.get(r.ev)!] += Number(r.p);
        m.set(r.key, a);
      }
      for (const a of m.values()) for (let i = 1; i < a.length; i++) a[i] += a[i - 1];
      return [...m.entries()].sort((x, y) => y[1][y[1].length - 1] - x[1][x[1].length - 1]);
    };
    const drivers: Line[] = cum(pts.map((r) => ({ key: r.profile_id, ev: r.event_id, p: r.points }))).slice(0, 5)
      .map(([id, values], i) => ({ id, values, color: SERIES[i], name: prof.get(id) ? driverName(prof.get(id)!) : "—", href: `/drivers/view/?id=${id}` }));
    const teamRows = [
      ...pts.filter((r) => evType.get(r.event_id) === "sprint" && r.team_id).map((r) => ({ key: r.team_id!, ev: r.event_id, p: r.points })),
      ...crews.filter((c) => c.team_id).map((c) => ({ key: c.team_id!, ev: c.event_id, p: c.points })),
    ];
    const teams: Line[] = cum(teamRows).slice(0, 5)
      .map(([id, values], i) => ({ id, values, color: SERIES[i], name: team.get(id)?.name ?? "—", href: `/teams/view/?id=${id}` }));

    // лидеры по категориям
    const count = <T,>(rows: T[], key: (r: T) => string | null, ok: (r: T) => boolean) => {
      const m = new Map<string, number>();
      for (const r of rows) { const k = key(r); if (k && ok(r)) m.set(k, (m.get(k) ?? 0) + 1); }
      return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    };
    const fastest = new Map<string, number>();
    for (const r of results) if (r.best_lap_ms && (!fastest.has(r.event_id) || r.best_lap_ms < fastest.get(r.event_id)!)) fastest.set(r.event_id, r.best_lap_ms);
    const avg = new Map<string, number[]>();
    for (const r of pts) if (r.status === "finished" && r.finish_position) avg.set(r.profile_id, [...(avg.get(r.profile_id) ?? []), r.finish_position]);
    const gains = new Map<string, number>();
    for (const r of results) if (r.status === "finished" && r.grid_position && r.finish_position)
      gains.set(r.profile_id, (gains.get(r.profile_id) ?? 0) + r.grid_position - r.finish_position);

    const leaders = [
      { title: "Победы", icon: "🏆", rows: count(pts, (r) => r.profile_id, (r) => r.status === "finished" && r.finish_position === 1) },
      { title: "Подиумы", icon: "🍾", rows: count(pts, (r) => r.profile_id, (r) => r.status === "finished" && (r.finish_position ?? 99) <= 3) },
      { title: "Поулы", icon: "⏱️", rows: count(results, (r) => r.profile_id, (r) => r.grid_position === 1) },
      { title: "Быстрейшие круги", icon: "🟣", rows: count(results, (r) => r.profile_id, (r) => !!r.best_lap_ms && r.best_lap_ms === fastest.get(r.event_id)) },
      { title: "Средний финиш", icon: "📈", fmt: (v: number) => v.toFixed(1),
        rows: [...avg.entries()].filter(([, a]) => a.length >= 2).map(([k, a]) => [k, a.reduce((x, y) => x + y, 0) / a.length] as [string, number]).sort((a, b) => a[1] - b[1]).slice(0, 3) },
      { title: "Отыграно позиций", icon: "🚀", fmt: (v: number) => `+${v}`,
        rows: [...gains.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3) },
      { title: "Чистые гонки", icon: "🕊️", rows: count(results, (r) => r.profile_id, (r) => r.status === "finished" && r.incidents === 0) },
      { title: "Сходы", icon: "💥", rows: count(pts, (r) => r.profile_id, (r) => r.status === "dnf") },
    ];

    const starters = new Set(pts.map((r) => r.profile_id)).size;
    const winners = new Set(pts.filter((r) => r.finish_position === 1 && r.status === "finished").map((r) => r.profile_id)).size;
    const dnf = pts.filter((r) => r.status === "dnf").length;
    return { events, drivers, teams, leaders, prof, starters, winners, dnf, total: pts.length };
  }, [base.data, q.data]);

  if (base.error || q.error) return <Page><Empty>Ошибка: {base.error ?? q.error}</Empty></Page>;
  if (!base.data) return <Page><Loading /></Page>;
  const seasons = base.data.seasons;

  return (
    <Page>
      <PageHeader title="Статистика сезона" subtitle="Как складывается чемпионат — этап за этапом">
        {seasons.length > 1 && (
          <select value={seasonId ?? ""} onChange={(e) => setPicked(e.target.value)}
            className="rounded-lg border border-white/15 bg-black px-3 py-2 text-sm">
            {seasons.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        )}
      </PageHeader>
      {!s ? <Loading /> : s.events.length === 0 ? <Empty>В этом сезоне ещё нет завершённых этапов</Empty> : (
        <div className="space-y-10">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile value={s.events.length} label="Этапов проведено" />
            <Tile value={s.starters} label="Пилотов стартовало" />
            <Tile value={s.winners} label="Разных победителей" />
            <Tile value={s.total ? `${Math.round((s.dnf / s.total) * 100)}%` : "—"} label="Сходов" />
          </div>

          <Chart title="Борьба за титул · пилоты" subtitle="Набранные очки нарастающим итогом, топ-5" lines={s.drivers} events={s.events} />
          <Chart title="Кубок конструкторов" subtitle="Очки команд нарастающим итогом, топ-5" lines={s.teams} events={s.events} />

          <section>
            <h2 className="mb-4 text-xl font-black uppercase italic">Лидеры сезона</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {s.leaders.map((l) => (
                <div key={l.title} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white/50"><span className="text-base">{l.icon}</span>{l.title}</div>
                  {l.rows.length === 0 ? <div className="text-sm text-white/30">—</div> : (
                    <ol className="space-y-1.5">
                      {l.rows.map(([id, v], i) => {
                        const p = s.prof.get(id);
                        return (
                          <li key={id} className={`flex items-center gap-2 text-sm ${i === 0 ? "font-bold" : "text-white/70"}`}>
                            <span className="w-4 text-white/30">{i + 1}</span>
                            <Link href={`/drivers/view/?id=${id}`} className="min-w-0 flex-1 truncate hover:underline">{p ? driverName(p) : "—"}</Link>
                            <span className="tabular-nums">{l.fmt ? l.fmt(v) : v}</span>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>
              ))}
            </div>
          </section>
          <p className="text-sm text-white/40">Полные таблицы очков — на странице <Link href="/standings/" className="text-red-500 hover:underline">«Таблицы»</Link>, а лучшие предсказатели подиума — в <Link href="/predictions/" className="text-red-500 hover:underline">таблице прогнозов</Link>.</p>
        </div>
      )}
      <TeamSafetyTable />
      <LeagueFinances />
    </Page>
  );
}

function Tile({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="text-3xl font-black tabular-nums">{value}</div>
      <div className="mt-1 text-xs font-bold uppercase tracking-wider text-white/45">{label}</div>
    </div>
  );
}

/** Линейный график накопленных очков: одна ось, линии 2px, подписи на концах, подсказка по этапу. */
function Chart({ title, subtitle, lines, events }: { title: string; subtitle: string; lines: Line[]; events: RaceEvent[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (lines.length === 0) return null;
  const W = 760, H = 300, L = 40, R = 130, T = 16, B = 34;
  const n = events.length;
  const max = Math.max(1, ...lines.flatMap((l) => l.values));
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const x = (i: number) => L + (n === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  // подписи на концах линий без наложения
  const ends = lines.map((l) => ({ l, y: y(l.values[n - 1]) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;

  return (
    <section>
      <h2 className="text-xl font-black uppercase italic">{title}</h2>
      <p className="mb-3 text-sm text-white/45">{subtitle}</p>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/75">
        {lines.map((l) => (
          <Link key={l.id} href={l.href} className="flex items-center gap-2 hover:text-white">
            <span className="h-0.5 w-4 rounded" style={{ background: l.color }} />{l.name}
          </Link>
        ))}
      </div>
      <div className="relative rounded-2xl border border-white/10 bg-[#191919] p-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" onMouseLeave={() => setHover(null)} role="img" aria-label={title}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="white" strokeOpacity={t === 0 ? 0.25 : 0.07} />
              <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="white" fillOpacity="0.45">{t}</text>
            </g>
          ))}
          {events.map((e, i) => (
            <text key={e.id} x={x(i)} y={H - 12} textAnchor="middle" fontSize="11" fill="white" fillOpacity={hover === i ? 0.9 : 0.45}>Э{e.round}</text>
          ))}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="white" strokeOpacity="0.25" />}
          {lines.map((l) => (
            <g key={l.id}>
              <polyline fill="none" stroke={l.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
                points={l.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
              {l.values.map((v, i) => (
                <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 5 : 3.5} fill={l.color} stroke="#191919" strokeWidth="2" />
              ))}
            </g>
          ))}
          {ends.map(({ l, y: ly }) => (
            <text key={l.id} x={W - R + 10} y={ly + 4} fontSize="12" fill="white" fillOpacity="0.85">
              {l.name.length > 16 ? l.name.slice(0, 15) + "…" : l.name} · {l.values[n - 1]}
            </text>
          ))}
          {events.map((e, i) => (
            <rect key={e.id} x={x(i) - (W - L - R) / Math.max(1, n - 1) / 2} y={T} width={(W - L - R) / Math.max(1, n - 1)} height={H - T - B}
              fill="transparent" onMouseEnter={() => setHover(i)} />
          ))}
        </svg>
        {hover !== null && (
          <div className="pointer-events-none absolute top-3 rounded-xl border border-white/10 bg-black/90 px-3 py-2 text-xs shadow-xl"
            style={{ left: `${(x(hover) / W) * 100}%`, transform: hover > n / 2 ? "translateX(calc(-100% - 12px))" : "translateX(12px)" }}>
            <div className="mb-1 font-bold">Этап {events[hover].round} · {events[hover].tracks?.name ?? events[hover].title}</div>
            {[...lines].sort((a, b) => b.values[hover] - a.values[hover]).map((l) => (
              <div key={l.id} className="flex items-center gap-2 text-white/80">
                <span className="h-2 w-2 rounded-full" style={{ background: l.color }} />
                <span className="flex-1">{l.name}</span><b className="tabular-nums">{l.values[hover]}</b>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function niceStep(max: number) {
  const raw = max / 5;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? p * 10;
}
