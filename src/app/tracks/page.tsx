"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { RaceEvent, Track } from "@/lib/types";
import { flag, fmtDate } from "@/lib/format";
import { countryName } from "@/lib/countries";
import { must, useQuery } from "@/lib/useQuery";
import { Empty, Loading, Page, PageHeader } from "@/components/ui";
import { RaceTypeBadge } from "@/components/panel/PanelShell";
import { TrackMap, TrackThumb, useTrackLayout } from "@/components/TrackMap";

type Kind = "all" | "road" | "oval";

export default function TracksPage() {
  const [kind, setKind] = useState<Kind>("all");
  const [open, setOpen] = useState<Track | null>(null);
  const { data, error } = useQuery(async () => must(supabase.from("tracks").select("*").order("name")) as Promise<Track[]>);
  const list = (data ?? []).filter((t) => kind === "all" || (t.kind ?? "road") === kind);

  return (
    <Page>
      <PageHeader title="Трассы" subtitle={data ? `${data.length} трасс: дорожные и овалы` : undefined}>
        <div className="flex gap-1 rounded-lg bg-white/5 p-1">
          {([["all", "Все"], ["road", "Дорожные"], ["oval", "Овалы"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setKind(k)} className={`rounded px-3 py-1.5 text-xs font-bold uppercase ${kind === k ? "bg-white text-black" : "text-white/60 hover:text-white"}`}>{l}</button>
          ))}
        </div>
      </PageHeader>
      {error ? <Empty>Ошибка: {error}</Empty> : !data ? <Loading /> : list.length === 0 ? <Empty>Трасс пока нет</Empty> : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {list.map((t) => (
            <button key={t.id} onClick={() => setOpen(t)}
              className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-left transition hover:-translate-y-1 hover:border-white/25">
              <div className="mx-auto h-36 w-36 transition duration-500 group-hover:scale-110 group-hover:rotate-[-4deg]">
                <TrackThumb slug={t.slug} color={t.kind === "oval" ? "#7dd3fc" : "#f87171"} />
              </div>
              <div className="mt-4 flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-white/40">
                {flag(t.country)} {countryName(t.country ?? "") || t.country} · {t.kind === "oval" ? "Овал" : "Дорожная"}
              </div>
              <div className="mt-1 text-lg font-black uppercase italic leading-tight">{t.name}</div>
            </button>
          ))}
        </div>
      )}
      <p className="mt-10 text-xs text-white/30">Схемы трасс построены по данным © участников OpenStreetMap (ODbL) и схемам с Wikimedia Commons (CC BY-SA). Точки торможения и скорости рассчитаны моделью по геометрии трассы и ориентировочны.</p>
      {open && <TrackDetail track={open} onClose={() => setOpen(null)} />}
    </Page>
  );
}

function TrackDetail({ track, onClose }: { track: Track; onClose: () => void }) {
  const layout = useTrackLayout(track.slug);
  const accent = track.kind === "oval" ? "#38bdf8" : "#e10600";
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);
  const { data: events } = useQuery(async () =>
    must(supabase.from("events").select("*").eq("track_id", track.id).order("starts_at", { ascending: false }).limit(10)) as Promise<RaceEvent[]>, [track.id]);

  return (
    <div className="imf-backdrop fixed inset-0 z-[70] overflow-y-auto bg-black/75" onClick={onClose} role="dialog" aria-modal aria-label={track.name}>
      <div className="imf-rise relative mx-auto my-10 w-full max-w-6xl overflow-hidden rounded-3xl border border-white/10 bg-[#0e0e10]" onClick={(e) => e.stopPropagation()}>
        <div className="relative overflow-hidden px-10 pt-10 pb-6" style={{ background: `linear-gradient(120deg, ${accent}40, transparent 60%)` }}>
          <div className="imf-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3" style={{ background: "linear-gradient(90deg, transparent, #ffffff22, transparent)" }} />
          <button onClick={onClose} className="absolute right-6 top-6 text-2xl text-white/50 hover:text-white" aria-label="Закрыть">✕</button>
          <div className="imf-fade-up text-xs font-bold uppercase tracking-[.3em] text-white/50">{flag(track.country)} {countryName(track.country ?? "") || track.country} · {track.kind === "oval" ? "Овал" : "Дорожная трасса"}</div>
          <h2 className="imf-fade-up mt-1 text-5xl font-black italic uppercase leading-none" style={{ animationDelay: ".1s" }}>{track.name}</h2>
          {layout && (
            <div className="imf-fade-up mt-5 flex flex-wrap gap-8" style={{ animationDelay: ".2s" }}>
              {[
                [(layout.length_m / 1000).toFixed(3) + " км", "длина круга"],
                [String(layout.corners.length), "поворотов"],
                [String(layout.braking.filter((b) => b.level === 3).length), "сильных торможений"],
                [layout.direction === "cw" ? "по часовой" : "против часовой", "направление"],
              ].map(([v, l]) => <div key={l}><div className="text-2xl font-black">{v}</div><div className="text-[10px] uppercase text-white/40">{l}</div></div>)}
            </div>
          )}
        </div>
        <div className="grid gap-10 px-10 pb-10 pt-4 lg:grid-cols-[1.6fr_1fr]">
          <div className="imf-fade-up" style={{ animationDelay: ".25s" }}>
            {layout === undefined ? <Loading /> : layout === null
              ? <Empty>Схема этой трассы пока не готова</Empty>
              : <TrackMap layout={layout} accent={accent} />}
          </div>
          <div className="space-y-8">
            {track.description && (
              <section className="imf-fade-up" style={{ animationDelay: ".35s" }}>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-widest" style={{ color: accent }}>О трассе</h3>
                <p className="leading-relaxed text-white/80">{track.description}</p>
              </section>
            )}
            {layout && layout.braking.length > 0 && (
              <section className="imf-fade-up" style={{ animationDelay: ".45s" }}>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-widest" style={{ color: accent }}>Главные торможения</h3>
                <ul className="space-y-1.5 text-sm">
                  {[...layout.braking].sort((a, b) => (b.from_kmh - b.to_kmh) - (a.from_kmh - a.to_kmh)).slice(0, 5).map((b, i) => (
                    <li key={i} className="flex justify-between gap-3 border-b border-white/5 pb-1.5">
                      <span className="text-white/70">≈ {b.from_kmh} → {b.to_kmh} км/ч</span><span className="text-white/40">{b.len} м</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className="imf-fade-up" style={{ animationDelay: ".55s" }}>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-widest" style={{ color: accent }}>Этапы IMF здесь</h3>
              {!events ? <p className="text-white/40">Загрузка…</p> : events.length === 0 ? <p className="text-sm text-white/40">Этапов на этой трассе пока не было</p> : (
                <ul className="space-y-1.5 text-sm">
                  {events.map((e) => (
                    <li key={e.id}><Link href={`/events/view/?id=${e.id}`} className="flex items-center gap-2 hover:text-red-500"><RaceTypeBadge type={e.race_type} /> {e.title} <span className="ml-auto text-white/40">{fmtDate(e.starts_at)}</span></Link></li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
