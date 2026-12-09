"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import { driverName } from "@/lib/name";
import type { Team } from "@/lib/types";
import type { TransferWindow } from "@/lib/transfers";
import { must, useQuery } from "@/lib/useQuery";
import { Empty, Loading, Page, PageHeader } from "@/components/ui";
import { TransferBanner } from "@/components/TransferBanner";

type Move = { id: number; profile_id: string; team_id: string; created_at: string; ended_at: string | null; status: string; ended_reason: string | null };
const REASON: Record<string, string> = { expired: "контракт истёк", driver_left: "ушёл сам", released: "отпущен командой", admin: "решение лиги", team_disbanded: "команда расформирована" };

export default function TransfersPage() {
  const [now] = useState(() => Date.now());
  const { data, error } = useQuery(async () => {
    const [moves, teams, profiles, windows] = await Promise.all([
      must(supabase.from("contracts").select("id, profile_id, team_id, created_at, ended_at, status, ended_reason").order("created_at", { ascending: false }).limit(150)),
      must(supabase.from("teams").select("*")),
      must(supabase.from("profiles").select("id, username, display_name, first_name, last_name, avatar_url, country")),
      must(supabase.from("transfer_windows").select("*").order("opens_at")),
    ]);
    return { moves: moves as Move[], teams: teams as Team[], profiles: profiles as Profile[], windows: windows as TransferWindow[] };
  });
  if (error) return <Page><Empty>Ошибка: {error}</Empty></Page>;
  if (!data) return <Page><Loading /></Page>;

  const team = new Map(data.teams.map((t) => [t.id, t]));
  const prof = new Map(data.profiles.map((p) => [p.id, p]));
  // лента: подписания и уходы, по времени
  const feed = data.moves.flatMap((m) => [
    { at: m.created_at, kind: "in" as const, m },
    ...(m.status === "ended" && m.ended_at ? [{ at: m.ended_at, kind: "out" as const, m }] : []),
  ]).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100);

  return (
    <Page>
      <PageHeader title="Трансферы" subtitle="Кто куда перешёл и когда открыт рынок" />
      <TransferBanner />
      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <section>
          <h2 className="mb-4 text-xl font-black uppercase italic">Лента переходов</h2>
          {feed.length === 0 ? <Empty>Переходов пока не было</Empty> : (
            <div className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10">
              {feed.map(({ at, kind, m }) => {
                const p = prof.get(m.profile_id); const t = team.get(m.team_id);
                return (
                  <div key={`${m.id}-${kind}`} className="flex items-center gap-3 px-4 py-3">
                    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-black ${kind === "in" ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>{kind === "in" ? "→" : "←"}</span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {p?.avatar_url ? <img src={p.avatar_url} alt="" className="h-9 w-9 rounded-full bg-white/10" /> : <span className="h-9 w-9 rounded-full bg-white/10" />}
                    <div className="min-w-0 flex-1 text-sm">
                      <Link href={`/drivers/view/?id=${m.profile_id}`} className="font-bold hover:underline">{p ? driverName(p) : "Пилот"}</Link>
                      <span className="text-white/60">{kind === "in" ? " подписал контракт с " : " покинул "}</span>
                      {t ? <Link href={`/teams/view/?id=${t.id}`} className="font-bold hover:underline" style={{ color: t.color_primary }}>{t.name}</Link> : "команду"}
                      {kind === "out" && m.ended_reason && <span className="text-white/40"> · {REASON[m.ended_reason] ?? m.ended_reason}</span>}
                    </div>
                    <span className="shrink-0 text-xs text-white/40">{new Date(at).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
        <aside>
          <h2 className="mb-4 text-xl font-black uppercase italic">Окна</h2>
          {data.windows.length === 0 ? <div className="text-sm text-white/40">Даты окон ещё не объявлены</div> : (
            <div className="space-y-2">
              {data.windows.map((w) => {
                const live = now >= +new Date(w.opens_at) && now <= +new Date(w.closes_at);
                const past = now > +new Date(w.closes_at);
                return (
                  <div key={w.id} className={`rounded-xl border p-3 ${live ? "border-emerald-500/40 bg-emerald-500/10" : "border-white/10"} ${past ? "opacity-45" : ""}`}>
                    <div className="font-bold">{w.title}{live && <span className="ml-2 text-xs text-emerald-400">ОТКРЫТО</span>}</div>
                    <div className="text-xs text-white/55">
                      {new Date(w.opens_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })} — {new Date(w.closes_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <p className="mt-4 text-xs leading-relaxed text-white/40">Пилоты, ещё не стартовавшие в сезоне, могут подписать контракт в любое время. Подробнее — в <Link href="/rules/?doc=financial#financial-p-7-5" className="underline">финансовом регламенте</Link>, пункт 7.5.</p>
        </aside>
      </div>
    </Page>
  );
}
