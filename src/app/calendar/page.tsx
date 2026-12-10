"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import type { RaceEvent, Season } from "@/lib/types";
import { RACE_TYPE_LABEL } from "@/lib/types";
import { fmtDateTime, flag, STATUS_LABEL } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { Countdown } from "@/components/Countdown";
import { TrackLine } from "@/components/TrackLine";
import { TrackThumb } from "@/components/TrackMap";
import { Empty, Loading, Page, PageHeader } from "@/components/ui";

type Ev = RaceEvent & { event_entries: { count: number }[] };

const STATUS_TONE: Record<RaceEvent["status"], string> = {
  scheduled: "text-pb", live: "bg-red-600 text-white animate-pulse", finished: "text-dim", cancelled: "text-dim line-through",
};

export default function CalendarPage() {
  const seasons = useQuery(async () =>
    must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })) as Promise<Season[]>);
  const [picked, setSeasonId] = useState<string | null>(null);
  const season = seasons.data?.find((s) => s.id === picked) ?? seasons.data?.find((s) => s.is_active) ?? seasons.data?.[0] ?? null;
  const seasonId = season?.id ?? null;

  const events = useQuery(async () => {
    if (!seasonId) return [] as Ev[];
    return must(supabase.from("events").select("*, tracks(*), event_entries(count)").eq("season_id", seasonId).order("round")) as Promise<Ev[]>;
  }, [seasonId]);

  const next = events.data?.find((e) => e.status === "scheduled" && new Date(e.starts_at) > new Date());
  const done = events.data?.filter((e) => e.status === "finished").length ?? 0;

  return (
    <Page>
      <PageHeader title={season ? `Календарь сезона ${season.name}` : "Календарь"} subtitle="Время показано в вашем часовом поясе.">
        {seasons.data && seasons.data.length > 1 && (
          <select value={seasonId ?? ""} onChange={(e) => setSeasonId(e.target.value)}
            className="rounded-full border border-line bg-panel px-4 py-2 text-sm">
            {seasons.data.map((s) => <option key={s.id} value={s.id}>Сезон {s.name}</option>)}
          </select>
        )}
      </PageHeader>

      {next && (
        <Link href={`/events/view/?id=${next.id}`} className="spot grid-bg group relative mb-8 grid overflow-hidden rounded-3xl border border-line bg-panel md:grid-cols-[1fr_18rem]">
          <div className="p-6 sm:p-8">
            <p className="text-sm text-dim">Следующий этап, {next.round} из {events.data?.length}</p>
            <p className="mt-2 font-display text-3xl font-bold group-hover:text-red-400">{next.title}</p>
            <p className="mt-1 text-dim">{flag(next.tracks?.country)} {next.tracks?.name} · {fmtDateTime(next.starts_at)}</p>
            <div className="mt-6"><Countdown to={next.starts_at} /></div>
          </div>
          <div className="hidden md:block">{next.tracks?.slug && <TrackLine slug={next.tracks.slug} className="h-full w-full p-6" />}</div>
        </Link>
      )}

      {events.data && events.data.length > 0 && (
        <div className="mb-6 flex items-center gap-3 text-sm text-dim">
          <div className="flex flex-1 gap-1">
            {events.data.map((e) => (
              <span key={e.id} title={e.title} className={`h-1.5 flex-1 rounded-full ${e.status === "finished" ? "bg-chalk" : e.id === next?.id ? "bg-red-600" : "bg-line"}`} />
            ))}
          </div>
          <span className="timing shrink-0">{done} / {events.data.length}</span>
        </div>
      )}

      {seasons.error || events.error ? <Empty>Не удалось загрузить календарь: {seasons.error ?? events.error}</Empty>
        : !seasons.data || events.loading ? <Loading />
        : !events.data?.length ? <Empty>Этапы сезона ещё не утверждены. Как только администрация опубликует календарь, он появится здесь.</Empty>
        : (
          <ol className="overflow-hidden rounded-2xl border border-line bg-panel">
            {events.data.map((e) => {
              const entries = e.event_entries?.[0]?.count ?? 0;
              const d = new Date(e.starts_at);
              const isNext = e.id === next?.id;
              return (
                <li key={e.id} className="border-t border-line first:border-t-0">
                  <Link href={`/events/view/?id=${e.id}`}
                    className={`group grid grid-cols-[3.5rem_1fr_auto] items-center gap-4 px-4 py-4 transition hover:bg-white/[0.03] sm:grid-cols-[3.5rem_4.5rem_1fr_auto_6.5rem] sm:px-6 ${e.status === "finished" ? "opacity-70" : ""}`}>
                    <div className="text-center">
                      <div className="timing text-2xl font-bold">{d.getDate()}</div>
                      <div className="text-xs text-dim">{d.toLocaleDateString("ru-RU", { month: "short" }).replace(".", "")}</div>
                    </div>
                    <div className="hidden h-12 w-16 transition duration-300 group-hover:scale-110 group-hover:[&_path]:stroke-[#f0263b] sm:block"><TrackThumb slug={e.tracks?.slug} color={isNext ? "#f0263b" : "currentColor"} /></div>
                    <div className="min-w-0">
                      <p className="truncate font-semibold group-hover:text-red-400">
                        <span className="timing mr-2 text-dim">{e.round}</span>{e.title}
                      </p>
                      <p className="truncate text-sm text-dim">{flag(e.tracks?.country)} {e.tracks?.name ?? "Трасса уточняется"} · {RACE_TYPE_LABEL[e.race_type]}{e.duration_min ? `, ${e.duration_min} мин` : ""}</p>
                    </div>
                    <div className="text-right text-sm">
                      <p className="timing">{d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}</p>
                      <p className="text-xs text-dim">{entries}{e.max_entries ? ` / ${e.max_entries}` : ""} пилотов</p>
                    </div>
                    <span className={`hidden rounded-full px-2 py-1 text-center text-xs font-semibold sm:block ${isNext ? "bg-red-600/15 text-red-400" : STATUS_TONE[e.status]}`}>
                      {isNext ? "Следующий" : STATUS_LABEL[e.status]}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        )}
    </Page>
  );
}
