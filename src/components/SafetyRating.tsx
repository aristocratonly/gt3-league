"use client";

import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { must, useQuery } from "@/lib/useQuery";

type Hist = { id: number; delta: number; sr_after: number; reason: string; created_at: string };
export type TeamSafety = { team_id: string; slug: string; name: string; color_primary: string | null; drivers: number; avg_sr: number | null; min_sr: number; penalties: number; trend_30d: number };

const sign = (d: number) => (d > 0 ? "+" : "") + Number(d).toFixed(2);
export const srColor = (sr: number) => (sr >= 4 ? "#e5e7eb" : sr >= 3.5 ? "#eab308" : sr >= 3 ? "#94a3b8" : sr >= 2 ? "#b45309" : "#ef4444");

const NEXT: Record<string, { to: string; sr: number; starts: number } | null> = {
  bronze: { to: "Silver", sr: 3.0, starts: 3 }, silver: { to: "Gold", sr: 3.5, starts: 8 }, gold: { to: "Platinum", sr: 4.0, starts: 15 }, platinum: null,
};
const FLOOR: Record<string, number | null> = { bronze: null, silver: 2.0, gold: 2.5, platinum: 3.0 };

/** SR пилота: шкала, путь к следующей лицензии и история изменений с причинами. */
export function DriverSafety({ profileId, sr, license, starts }: { profileId: string; sr: number; license: string; starts: number }) {
  const { data } = useQuery(async () =>
    must(supabase.from("sr_history").select("id, delta, sr_after, reason, created_at").eq("profile_id", profileId).order("created_at", { ascending: false }).limit(30)) as Promise<Hist[]>,
  [profileId]);
  const next = NEXT[license], floor = FLOOR[license];
  const pts = [...(data ?? [])].reverse();
  const W = 600, H = 90;
  const path = pts.length > 1 ? pts.map((h, i) => `${i ? "L" : "M"}${(i / (pts.length - 1)) * W},${H - (Number(h.sr_after) / 5) * H}`).join(" ") : "";

  return (
    <section className="mt-14">
      <h2 className="mb-4 text-xl font-black uppercase italic">Safety Rating</h2>
      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <div className="flex items-baseline gap-3">
            <span className="text-6xl font-black tabular-nums" style={{ color: srColor(sr) }}>{Number(sr).toFixed(2)}</span>
            <span className="text-sm text-white/40">из 4.99</span>
          </div>
          <div className="relative mt-5 h-2 rounded-full bg-white/10">
            <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(sr / 5) * 100}%`, background: srColor(sr) }} />
            {[2, 2.5, 3, 3.5, 4].map((m) => <span key={m} className="absolute -top-1 h-4 w-px bg-white/30" style={{ left: `${(m / 5) * 100}%` }} />)}
          </div>
          <div className="mt-5 space-y-2 text-sm text-white/60">
            {next ? (
              <p>До лицензии {next.to}: SR {next.sr.toFixed(2)} и {next.starts} стартов.
                {" "}{sr >= next.sr ? "Рейтинг уже достаточен" : `Осталось ${(next.sr - sr).toFixed(2)} SR`}
                {starts < next.starts ? `, стартов ещё ${next.starts - starts}.` : ", стартов хватает."}</p>
            ) : <p>Высшая лицензия федерации.</p>}
            {floor != null && <p>Лицензия понизится, если SR опустится ниже {floor.toFixed(2)}.</p>}
          </div>
          {path && (
            <svg viewBox={`0 0 ${W} ${H}`} className="mt-5 h-20 w-full" preserveAspectRatio="none">
              <path d={path} fill="none" stroke={srColor(sr)} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
            </svg>
          )}
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-2">
          {!data ? <p className="p-4 text-white/40">Загрузка…</p> : data.length === 0 ? (
            <p className="p-4 text-sm text-white/40">История появится после первого этапа.</p>
          ) : (
            <ul className="max-h-80 divide-y divide-white/5 overflow-y-auto">
              {data.map((h) => (
                <li key={h.id} className="flex items-center gap-4 px-4 py-3">
                  <span className={`w-14 shrink-0 text-right font-black tabular-nums ${h.delta >= 0 ? "text-emerald-400" : "text-red-400"}`}>{sign(h.delta)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{h.reason}</div>
                    <div className="text-xs text-white/35">{new Date(h.created_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })} · SR {Number(h.sr_after).toFixed(2)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

/** SR команды на её странице. */
export function TeamSafetyBlock({ teamId }: { teamId: string }) {
  const { data } = useQuery(async () => must(supabase.from("team_safety").select("*").eq("team_id", teamId).maybeSingle()) as Promise<TeamSafety | null>, [teamId]);
  if (!data || !data.drivers) return null;
  const sr = Number(data.avg_sr ?? 0);
  return (
    <section className="mt-10 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
      <h2 className="text-xl font-black uppercase italic">Safety Rating команды</h2>
      <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat v={sr.toFixed(2)} l="Средний SR состава" color={srColor(sr)} />
        <Stat v={Number(data.min_sr).toFixed(2)} l="Самый низкий в составе" />
        <Stat v={String(data.penalties)} l="Штрафов в сезоне" />
        <Stat v={sign(Number(data.trend_30d))} l="Изменение за 30 дней" color={Number(data.trend_30d) >= 0 ? "#34d399" : "#f87171"} />
      </div>
    </section>
  );
}

function Stat({ v, l, color }: { v: string; l: string; color?: string }) {
  return <div><div className="text-3xl font-black tabular-nums" style={{ color }}>{v}</div><div className="mt-1 text-xs uppercase tracking-wider text-white/40">{l}</div></div>;
}

/** Рейтинг чистоты команд для страницы статистики. */
export function TeamSafetyTable() {
  const { data } = useQuery(async () => must(supabase.from("team_safety").select("*").order("avg_sr", { ascending: false, nullsFirst: false })) as Promise<TeamSafety[]>);
  const rows = (data ?? []).filter((t) => t.drivers > 0);
  if (!rows.length) return null;
  return (
    <section className="mt-10">
      <h2 className="mb-1 text-xl font-black uppercase italic">Чистота команд</h2>
      <p className="mb-4 text-sm text-white/45">Средний Safety Rating состава и штрафы за сезон</p>
      <div className="space-y-2">
        {rows.map((t, i) => {
          const sr = Number(t.avg_sr ?? 0);
          return (
            <Link key={t.team_id} href={`/teams/view/?id=${t.team_id}`} className="flex items-center gap-4 rounded-xl border border-white/10 px-4 py-3 hover:border-white/25">
              <span className="w-5 font-black text-white/30">{i + 1}</span>
              <span className="h-8 w-1.5 rounded-full" style={{ background: t.color_primary ?? "#666" }} />
              <span className="min-w-0 flex-1 truncate font-bold">{t.name}</span>
              <span className="hidden text-sm text-white/45 sm:inline">{t.drivers} пил. · штрафов {t.penalties}</span>
              <div className="hidden h-1.5 w-32 rounded-full bg-white/10 md:block"><div className="h-full rounded-full" style={{ width: `${(sr / 5) * 100}%`, background: srColor(sr) }} /></div>
              <span className="w-12 text-right font-black tabular-nums" style={{ color: srColor(sr) }}>{sr.toFixed(2)}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
