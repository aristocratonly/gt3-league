"use client";

import { useEffect, useMemo, useState } from "react";

type Pt = [number, number];
export interface TrackLayout {
  slug: string;
  kind: "road" | "oval";
  length_m: number;
  direction: "cw" | "ccw";
  path: Pt[];
  start: { p: Pt; next: Pt };
  corners: { n: number; p: Pt; dir: "L" | "R"; deg: number; r: number; kmh: number }[];
  braking: { p: Pt; to: Pt; level: 1 | 2 | 3; len: number; from_kmh: number; to_kmh: number }[];
  vmax_kmh: number;
}

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const cache = new Map<string, Promise<TrackLayout | null>>();

export function useTrackLayout(slug: string | null | undefined) {
  const [layout, setLayout] = useState<TrackLayout | null | undefined>(undefined);
  useEffect(() => {
    if (!slug) return;
    let alive = true;
    if (!cache.has(slug)) {
      cache.set(slug, fetch(`${BASE}/tracks/${slug}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
    }
    cache.get(slug)!.then((l) => alive && setLayout(l));
    return () => { alive = false; };
  }, [slug]);
  return slug ? layout : null;
}

const BRAKE_COLOR = ["", "#facc15", "#fb923c", "#ef4444"] as const;
const BRAKE_LABEL = ["", "Лёгкое", "Среднее", "Сильное"] as const;

/** Мини-карта для карточки. */
export function TrackThumb({ slug, color = "#fff" }: { slug?: string | null; color?: string }) {
  const l = useTrackLayout(slug);
  if (!l) return <div className="grid h-full w-full place-items-center text-xs text-white/20">{l === null ? "нет карты" : ""}</div>;
  const d = "M" + l.path.map((p) => p.join(",")).join("L") + "Z";
  return (
    <svg viewBox="0 0 1000 1000" className="h-full w-full">
      <path d={d} fill="none" stroke={color} strokeOpacity=".9" strokeWidth="26" strokeLinejoin="round" strokeLinecap="round" />
      <path d={d} pathLength={1000} className="thumb-lap" fill="none" stroke="#fff" strokeWidth="34" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** Полная интерактивная карта: зоны торможения, повороты, старт, «машина» по траектории. */
export function TrackMap({ layout, accent = "#e10600" }: { layout: TrackLayout; accent?: string }) {
  const [show, setShow] = useState({ brakes: true, corners: true, car: true });
  const [hover, setHover] = useState<{ x: number; y: number; title: string; text: string } | null>(null);
  const d = useMemo(() => "M" + layout.path.map((p) => p.join(",")).join("L") + "Z", [layout]);
  const len = useMemo(() => {
    let s = 0; const p = layout.path;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); }
    return Math.ceil(s);
  }, [layout]);
  const id = `trk-${layout.slug}`;
  const sf = layout.start;
  const ang = Math.atan2(sf.next[1] - sf.p[1], sf.next[0] - sf.p[0]);
  const nx = -Math.sin(ang) * 34, ny = Math.cos(ang) * 34;
  const lapSec = Math.max(8, Math.round(layout.length_m / 1000 * 4)); // условная скорость анимации

  const toggle = (k: keyof typeof show) => setShow((s) => ({ ...s, [k]: !s[k] }));

  return (
    <div className="relative">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        {([["brakes", "Торможения"], ["corners", "Повороты"], ["car", "Анимация круга"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => toggle(k)} className={`rounded-full px-3 py-1 font-bold ring-1 ${show[k] ? "bg-white text-black ring-white" : "text-white/50 ring-white/15 hover:text-white"}`}>{l}</button>
        ))}
        <span className="ml-auto flex items-center gap-3 text-white/50">
          {[3, 2, 1].map((lv) => (
            <span key={lv} className="flex items-center gap-1.5"><span className="h-1.5 w-4 rounded" style={{ background: BRAKE_COLOR[lv] }} />{BRAKE_LABEL[lv]}</span>
          ))}
        </span>
      </div>
      <svg viewBox="-40 -40 1080 1080" className="w-full" onMouseLeave={() => setHover(null)}>
        <defs>
          <filter id={`${id}-glow`}><feGaussianBlur stdDeviation="6" /></filter>
        </defs>
        <path id={id} d={d} fill="none" stroke="#000" strokeOpacity=".6" strokeWidth="44" strokeLinejoin="round" />
        <path d={d} fill="none" stroke="#3a3d44" strokeWidth="30" strokeLinejoin="round" />
        <path d={d} fill="none" stroke="#9aa0aa" strokeWidth="3" strokeLinejoin="round" strokeDasharray="14 18" opacity=".5" />
        <path d={d} fill="none" stroke={accent} strokeWidth="6" strokeLinejoin="round" className="imf-draw" style={{ ["--len" as string]: len }} />

        {show.brakes && layout.braking.map((b, i) => (
          <g key={i} onMouseEnter={() => setHover({ x: b.p[0], y: b.p[1], title: `${BRAKE_LABEL[b.level]} торможение`, text: `≈ ${b.from_kmh} → ${b.to_kmh} км/ч, ${b.len} м` })}>
            <line x1={b.p[0]} y1={b.p[1]} x2={b.to[0]} y2={b.to[1]} stroke={BRAKE_COLOR[b.level]} strokeWidth="22" strokeLinecap="round" opacity=".9" />
            <circle cx={b.p[0]} cy={b.p[1]} r="13" fill={BRAKE_COLOR[b.level]} stroke="#000" strokeWidth="3" className="cursor-help" />
          </g>
        ))}

        {/* линия старт-финиш */}
        <line x1={sf.p[0] - nx} y1={sf.p[1] - ny} x2={sf.p[0] + nx} y2={sf.p[1] + ny} stroke="#fff" strokeWidth="8" />
        <line x1={sf.p[0] - nx} y1={sf.p[1] - ny} x2={sf.p[0] + nx} y2={sf.p[1] + ny} stroke="#000" strokeWidth="8" strokeDasharray="8 8" />

        {show.corners && layout.corners.map((c) => (
          <g key={c.n} className="cursor-help" onMouseEnter={() => setHover({ x: c.p[0], y: c.p[1], title: `Поворот ${c.n} · ${c.dir === "L" ? "левый" : "правый"}`, text: `${c.deg}°, радиус ≈ ${c.r} м, ≈ ${c.kmh} км/ч` })}>
            <circle cx={c.p[0]} cy={c.p[1]} r="21" fill="#0e0e10" stroke="#fff" strokeWidth="3" />
            <text x={c.p[0]} y={c.p[1] + 8} textAnchor="middle" fontSize="22" fontWeight="800" fill="#fff">{c.n}</text>
          </g>
        ))}

        {show.car && (
          <g>
            <circle r="14" fill={accent} filter={`url(#${id}-glow)`}>
              <animateMotion dur={`${lapSec}s`} repeatCount="indefinite" rotate="auto"><mpath href={`#${id}`} /></animateMotion>
            </circle>
            <circle r="8" fill="#fff">
              <animateMotion dur={`${lapSec}s`} repeatCount="indefinite" rotate="auto"><mpath href={`#${id}`} /></animateMotion>
            </circle>
          </g>
        )}
      </svg>
      {hover && (
        <div className="pointer-events-none absolute z-10 w-56 -translate-x-1/2 -translate-y-full rounded-lg border border-white/15 bg-panel/95 px-3 py-2 text-sm shadow-xl"
          style={{ left: `${((hover.x + 40) / 1080) * 100}%`, top: `calc(${((hover.y + 40) / 1080) * 100}% + 1.8rem)` }}>
          <div className="font-bold">{hover.title}</div><div className="text-white/60">{hover.text}</div>
        </div>
      )}
    </div>
  );
}
