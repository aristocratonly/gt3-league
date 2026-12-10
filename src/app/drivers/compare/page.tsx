"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { supabase, type Profile } from "@/lib/supabase";
import type { RaceEvent, Result, Team } from "@/lib/types";
import { driverName } from "@/lib/name";
import { computeStats } from "@/lib/stats";
import { must, useQuery } from "@/lib/useQuery";
import { DriverCard } from "@/components/DriverCard";
import { Radar } from "@/components/Radar";
import { Empty, Loading, Page, PageHeader } from "@/components/ui";

export default function Wrapper() {
  return <Suspense fallback={<Page><Loading /></Page>}><Compare /></Suspense>;
}

type R = Result & { events: Pick<RaceEvent, "title" | "round" | "starts_at"> };

function Compare() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const a = params.get("a") ?? "", b = params.get("b") ?? "";
  const setP = (k: "a" | "b", v: string) => { const q = new URLSearchParams(params.toString()); q.set(k, v); router.replace(`${path}?${q}`, { scroll: false }); };

  const { data, error } = useQuery(async () => {
    const [profiles, teams, results] = await Promise.all([
      must(supabase.from("profiles").select("*").eq("onboarded", true).order("display_name")),
      must(supabase.from("teams").select("*")),
      a || b ? must(supabase.from("results").select("*, events(title, round, starts_at)").in("profile_id", [a, b].filter(Boolean))) : [],
    ]);
    return { profiles: profiles as Profile[], teams: new Map((teams as Team[]).map((t) => [t.id, t])), results: results as R[] };
  }, [a, b]);

  if (error) return <Page><Empty>Ошибка: {error}</Empty></Page>;
  if (!data) return <Page><Loading /></Page>;

  const side = (id: string) => {
    const p = data.profiles.find((x) => x.id === id);
    if (!p) return null;
    const rs = data.results.filter((r) => r.profile_id === id);
    return { p, rs, team: data.teams.get(p.team_id ?? "") ?? null, st: computeStats(rs, Number(p.safety_rating), p.stat_overrides) };
  };
  const A = side(a), B = side(b);

  // общие гонки: кто финишировал выше
  const common = A && B ? A.rs.filter((r) => B.rs.some((x) => x.event_id === r.event_id)).map((ra) => ({ ra, rb: B.rs.find((x) => x.event_id === ra.event_id)! })) : [];
  const ahead = (x: Result, y: Result) => (x.status === "finished" ? x.finish_position ?? 999 : 999) < (y.status === "finished" ? y.finish_position ?? 999 : 999);
  const h2h = { a: common.filter(({ ra, rb }) => ahead(ra, rb)).length, b: common.filter(({ ra, rb }) => ahead(rb, ra)).length };

  const rows: [string, (s: NonNullable<typeof A>) => number, boolean][] = [
    ["OVR", (s) => s.st.ovr, true], ["Очки", (s) => s.st.points, true], ["Старты", (s) => s.st.starts, true], ["Победы", (s) => s.st.wins, true],
    ["Подиумы", (s) => s.st.podiums, true], ["Поулы", (s) => s.st.poles, true], ["Сходы", (s) => s.st.dnf, false],
    ["Safety Rating", (s) => Number(s.p.safety_rating), true], ["Рейтинг", (s) => s.p.rating, true],
  ];

  const picker = (k: "a" | "b", v: string) => (
    <select value={v} onChange={(e) => setP(k, e.target.value)} className="w-full rounded-lg border border-line bg-white/5 px-3 py-2 text-sm outline-none focus:border-red-600">
      <option value="">Выберите пилота…</option>
      {data.profiles.map((p) => <option key={p.id} value={p.id}>{driverName(p)}{p.race_number != null ? ` #${p.race_number}` : ""}</option>)}
    </select>
  );

  return (
    <Page>
      <PageHeader title="Сравнение" subtitle="Два пилота лицом к лицу" />
      <div className="grid items-start gap-6 lg:grid-cols-[20rem_1fr_20rem]">
        <div className="flex flex-col items-center gap-4">{picker("a", a)}{A && <DriverCard profile={A.p} team={A.team} stats={A.st} size="lg" />}</div>
        <div className="flex flex-col items-center justify-center self-center py-4">
          {A && B ? (
            <div className="w-80 max-w-full">
              <Radar axes={A.st.attrs} center={`${A.st.ovr}:${B.st.ovr}`} color={A.p.accent_color || A.team?.color_primary || "#f0263b"} compare={B.st.attrs} compareLabel={driverName(B.p)} />
            </div>
          ) : <span className="font-display text-4xl text-dim">против</span>}
          {A && B && <div className="mt-3 text-center"><div className="timing text-3xl font-bold">{h2h.a} : {h2h.b}</div><div className="text-xs text-dim">кто выше в общих гонках ({common.length})</div></div>}
        </div>
        <div className="flex flex-col items-center gap-4">{picker("b", b)}{B && <DriverCard profile={B.p} team={B.team} stats={B.st} size="lg" />}</div>
      </div>

      {A && B && (
        <>
          <div className="mx-auto mt-10 max-w-3xl overflow-hidden rounded-2xl border border-line">
            {rows.map(([l, f, hi]) => {
              const va = f(A), vb = f(B), max = Math.max(Math.abs(va), Math.abs(vb), 1);
              const win = va === vb ? 0 : (va > vb) === hi ? -1 : 1;
              const fmt = (v: number) => (l === "Safety Rating" ? v.toFixed(2) : v);
              return (
                <div key={l} className="grid grid-cols-[1fr_8rem_1fr] items-center gap-3 border-b border-white/5 px-4 py-3 last:border-0">
                  <div className="flex items-center justify-end gap-3">
                    <span className={`font-bold ${win === -1 ? "text-emerald-400" : ""}`}>{fmt(va)}</span>
                    <div className="h-2 w-32 overflow-hidden rounded-full bg-white/5"><div className="ml-auto h-full rounded-full bg-red-600" style={{ width: `${(Math.abs(va) / max) * 100}%` }} /></div>
                  </div>
                  <div className="text-center text-xs text-dim">{l}</div>
                  <div className="flex items-center gap-3">
                    <div className="h-2 w-32 overflow-hidden rounded-full bg-white/5"><div className="h-full rounded-full bg-sky-500" style={{ width: `${(Math.abs(vb) / max) * 100}%` }} /></div>
                    <span className={`font-bold ${win === 1 ? "text-emerald-400" : ""}`}>{fmt(vb)}</span>
                  </div>
                </div>
              );
            })}
          </div>
          {common.length > 0 && (
            <div className="mx-auto mt-8 max-w-3xl">
              <h2 className="mb-3 text-xl">Общие гонки</h2>
              {common.sort((x, y) => y.ra.events.starts_at.localeCompare(x.ra.events.starts_at)).map(({ ra, rb }) => {
                const pos = (r: Result) => (r.status === "finished" ? `P${r.finish_position}` : r.status.toUpperCase());
                return (
                  <Link key={ra.event_id} href={`/events/view/?id=${ra.event_id}`} className="grid grid-cols-[4rem_1fr_4rem] items-center gap-3 border-b border-white/5 py-2.5 text-sm hover:bg-white/5">
                    <span className={`text-right font-bold ${ahead(ra, rb) ? "text-emerald-400" : "text-white/50"}`}>{pos(ra)}</span>
                    <span className="text-center text-white/70">R{ra.events.round} · {ra.events.title}</span>
                    <span className={`font-bold ${ahead(rb, ra) ? "text-emerald-400" : "text-white/50"}`}>{pos(rb)}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </>
      )}
    </Page>
  );
}
