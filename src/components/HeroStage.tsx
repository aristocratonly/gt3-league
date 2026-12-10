"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import type { Team } from "@/lib/types";
import { TeamEmblem } from "./TeamEmblem";
import { TrackThumb } from "./TrackMap";

export type GridSlot = { team: Team; pts: number; drivers: { id: string; code: string; number: number | null }[] };

/** Отсчёт одной строкой: ДД : ЧЧ : ММ : СС. */
function Clock({ to }: { to: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { const f = () => setNow(Date.now()); f(); const t = setInterval(f, 1000); return () => clearInterval(t); }, []);
  const diff = now === null ? 0 : Math.max(0, new Date(to).getTime() - now);
  const parts = [
    [Math.floor(diff / 86400000), "дн"], [Math.floor((diff / 3600000) % 24), "ч"],
    [Math.floor((diff / 60000) % 60), "мин"], [Math.floor((diff / 1000) % 60), "сек"],
  ] as const;
  return (
    <div className="flex items-baseline gap-3 sm:gap-2" aria-label="До старта">
      {parts.map(([v, l], i) => (
        <span key={l} className="flex items-baseline gap-1 sm:gap-2">
          {i > 0 && <span className="timing hidden text-4xl text-line sm:inline">/</span>}
          <span className="timing text-[2rem] font-semibold tabular-nums sm:text-5xl">{now === null ? "––" : String(v).padStart(2, "0")}</span>
          <span className="text-xs text-dim">{l}</span>
        </span>
      ))}
    </div>
  );
}

/** Стартовая решётка: команды стоят «ёлочкой» в разметке боксов, как перед гонкой. */
function StartingGrid({ slots, ranked }: { slots: GridSlot[]; ranked: boolean }) {
  return (
    <ol className="grid grid-cols-2 gap-x-3 pb-10 sm:gap-x-6">
      {slots.map((s, i) => (
        <li key={s.team.id} className={`min-w-0 ${i % 2 ? "translate-y-10" : ""}`} style={{ "--d": `${0.08 * i + 0.2}s` } as React.CSSProperties}>
          <Link href={`/teams/view/?id=${s.team.id}`}
            className="hero-in group relative mb-3 block rounded-xl border-x-2 border-t-2 border-chalk/15 px-3 pb-4 pt-3.5 transition hover:border-chalk/40">
            <span className="absolute -top-px left-0 right-0 h-1 rounded-t-lg opacity-80 transition group-hover:opacity-100" style={{ background: s.team.color_primary }} />
            <div className="flex items-center gap-2 sm:gap-3">
              <span className="timing hidden w-6 text-sm text-dim sm:inline">P{i + 1}</span>
              <TeamEmblem team={s.team} size={34} className="shrink-0 transition duration-300 group-hover:scale-110" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{s.team.name}</p>
                <p className="timing truncate text-[11px] text-dim">
                  {s.drivers.length ? s.drivers.map((d) => d.code).join(" · ") : "состав набирается"}
                </p>
              </div>
              {ranked && <span className="timing text-sm">{s.pts}</span>}
            </div>
          </Link>
        </li>
      ))}
    </ol>
  );
}

export function HeroStage(props: {
  eyebrow: ReactNode; title: ReactNode; text: ReactNode; actions: ReactNode;
  countdown?: { to: string; label: string } | null;
  grid: GridSlot[]; gridTitle: string; ranked: boolean;
  track?: { slug: string; name: string } | null; trackLabel?: string; onPrev?: () => void; onNext?: () => void;
  stats: { label: string; value: number | string }[];
}) {
  const { track } = props;
  return (
    <section className="relative overflow-hidden rounded-3xl border border-line bg-panel">
      {/* фирменные косые полосы, как на логотипе и ливрее */}
      <div aria-hidden className="pointer-events-none absolute -right-44 -top-10 hidden h-[140%] w-72 rotate-[18deg] gap-5 opacity-[0.07] lg:flex">
        <span className="w-10 bg-chalk" /><span className="w-10 bg-chalk" /><span className="w-10 bg-red-600 opacity-100" />
      </div>

      <div className="relative grid gap-10 p-6 sm:p-10 lg:grid-cols-[1fr_minmax(0,30rem)] lg:gap-14">
        <div className="flex min-w-0 flex-col">
          <p className="hero-in inline-flex w-fit items-center gap-2 rounded-full border border-line px-3 py-1 text-sm text-dim">
            <span className="h-1.5 w-1.5 rounded-full bg-red-600" />{props.eyebrow}
          </p>
          <h1 className="hero-in mt-6 text-[clamp(2.2rem,4.4vw,3.6rem)] leading-[1.04] tracking-tight" style={{ "--d": ".1s" } as React.CSSProperties}>{props.title}</h1>
          <div className="hero-in mt-4 max-w-md leading-relaxed text-dim" style={{ "--d": ".2s" } as React.CSSProperties}>{props.text}</div>
          {props.countdown && (
            <div className="hero-in mt-8 border-l-2 border-red-600 pl-4" style={{ "--d": ".3s" } as React.CSSProperties}>
              <p className="mb-1 text-sm text-dim">{props.countdown.label}</p>
              <Clock to={props.countdown.to} />
            </div>
          )}
          <div className="hero-in mt-8 flex flex-wrap items-center gap-3" style={{ "--d": ".4s" } as React.CSSProperties}>{props.actions}</div>
        </div>

        <div className="min-w-0">
          <div className="mb-4 flex items-baseline justify-between">
            <p className="text-sm font-semibold">{props.gridTitle}</p>
            <Link href="/teams/" className="text-xs text-dim hover:text-chalk">Весь паддок →</Link>
          </div>
          <StartingGrid slots={props.grid} ranked={props.ranked} />
        </div>
      </div>

      {/* нижняя полоса: трасса дня и цифры лиги */}
      <div className="relative grid grid-cols-3 border-t border-line sm:grid-cols-[minmax(0,1.8fr)_repeat(3,minmax(0,1fr))]">
        {track && (
          <div className="col-span-3 flex items-center gap-4 px-6 py-4 sm:col-span-1 sm:px-10">
            <div className="h-12 w-12 shrink-0"><TrackThumb slug={track.slug} color="currentColor" /></div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-dim">{props.trackLabel ?? "Трасса"}</p>
              <p className="truncate font-semibold">{track.name}</p>
            </div>
            {props.onPrev && (
              <div className="flex gap-1">
                <button aria-label="Предыдущая трасса" onClick={props.onPrev} className="grid h-8 w-8 place-items-center rounded-full border border-line text-dim transition hover:border-chalk/40 hover:text-chalk">←</button>
                <button aria-label="Следующая трасса" onClick={props.onNext} className="grid h-8 w-8 place-items-center rounded-full border border-line text-dim transition hover:border-chalk/40 hover:text-chalk">→</button>
              </div>
            )}
          </div>
        )}
        {props.stats.map((s, i) => (
          <div key={s.label} className={`border-t border-line px-4 py-4 sm:border-l sm:border-t-0 sm:px-8 ${i ? "border-l" : ""}`}>
            <p className="timing text-xl font-semibold">{s.value}</p>
            <p className="text-xs text-dim">{s.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
