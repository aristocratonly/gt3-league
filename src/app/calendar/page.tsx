"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import type { RaceEvent, Season } from "@/lib/types";
import { fmtDateTime, flag, STATUS_LABEL } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { Countdown } from "@/components/Countdown";
import { RaceTypeBadge } from "@/components/panel/PanelShell";
import { Empty, Loading, Page, PageHeader } from "@/components/ui";

type Ev = RaceEvent & { event_entries: { count: number }[] };

export default function CalendarPage() {
  const seasons = useQuery(async () =>
    must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })) as Promise<Season[]>);
  const [picked, setSeasonId] = useState<string | null>(null);
  const seasonId = picked ?? (seasons.data?.find((s) => s.is_active) ?? seasons.data?.[0])?.id ?? null;


  const events = useQuery(async () => {
    if (!seasonId) return [] as Ev[];
    return must(supabase.from("events").select("*, tracks(*), event_entries(count)").eq("season_id", seasonId).order("round")) as Promise<Ev[]>;
  }, [seasonId]);

  const next = events.data?.find((e) => e.status === "scheduled" && new Date(e.starts_at) > new Date());

  return (
    <Page>
      <PageHeader title="Календарь" subtitle="Время указано по вашему часовому поясу">
        {seasons.data && seasons.data.length > 1 && (
          <select value={seasonId ?? ""} onChange={(e) => setSeasonId(e.target.value)}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm">
            {seasons.data.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
      </PageHeader>

      {next && (
        <Link href={`/events/view/?id=${next.id}`}
          className="mb-10 flex flex-wrap items-center justify-between gap-6 rounded-2xl bg-gradient-to-r from-red-700 to-red-950 p-8 transition hover:brightness-110">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-white/70">Следующий этап · R{next.round}</div>
            <div className="mt-1 text-4xl font-black italic uppercase">{next.title}</div>
            <div className="mt-1 text-white/70">{flag(next.tracks?.country)} {next.tracks?.name} · {fmtDateTime(next.starts_at)}</div>
          </div>
          <Countdown to={next.starts_at} />
        </Link>
      )}

      {seasons.error || events.error ? <Empty>Ошибка: {seasons.error ?? events.error}</Empty>
        : !seasons.data || events.loading ? <Loading />
        : !events.data?.length ? <Empty>Этапы ещё не добавлены</Empty>
        : (
          <div className="space-y-3">
            {events.data.map((e) => {
              const entries = e.event_entries?.[0]?.count ?? 0;
              const done = e.status === "finished";
              return (
                <Link key={e.id} href={`/events/view/?id=${e.id}`}
                  className={`group flex items-center gap-6 rounded-xl border border-white/10 p-5 transition hover:border-red-600/60 hover:bg-white/[0.03] ${done ? "opacity-60" : ""}`}>
                  <div className="w-16 text-center">
                    <div className="text-[10px] uppercase text-white/40">Этап</div>
                    <div className="text-3xl font-black italic">{e.round}</div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-3"><RaceTypeBadge type={e.race_type} /><span className="truncate text-xl font-black uppercase">{e.title}</span></div>
                    <div className="text-sm text-white/50">{flag(e.tracks?.country)} {e.tracks?.name ?? "Трасса не указана"}{e.format && ` · ${e.format}`}</div>
                  </div>
                  <div className="text-right text-sm">
                    <div className="font-semibold">{fmtDateTime(e.starts_at)}</div>
                    <div className="text-white/40">{entries}{e.max_entries ? ` / ${e.max_entries}` : ""} пилотов</div>
                  </div>
                  <span className={`w-32 rounded px-2 py-1 text-center text-xs font-bold uppercase ${
                    e.status === "live" ? "bg-red-600 animate-pulse" : e.status === "finished" ? "bg-white/10" : e.status === "cancelled" ? "bg-white/5 line-through" : "bg-emerald-700/60"}`}>
                    {STATUS_LABEL[e.status]}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
    </Page>
  );
}
