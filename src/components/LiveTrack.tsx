"use client";

import { useMemo, useState } from "react";
import { useTrackLayout } from "./TrackMap";

/**
 * Живая трасса: контур прорисовывается, по нему кругами идёт машина (SMIL, без JS-цикла),
 * повороты подсвечиваются при наведении и показывают скорость прохождения.
 */
export function LiveTrack({ slug, className = "", onInfo }: { slug?: string | null; className?: string; onInfo?: boolean }) {
  const l = useTrackLayout(slug);
  const [hover, setHover] = useState<number | null>(null);
  const d = useMemo(() => {
    if (!l) return "";
    const pts = l.direction === "ccw" ? [...l.path].reverse() : l.path;
    return "M" + pts.map((p) => p.join(",")).join("L") + "Z";
  }, [l]);
  if (!l) return <div className={className} />;
  const lap = Math.max(8, Math.min(22, l.length_m / 260)); // секунды на круг для анимации
  const c = hover != null ? l.corners.find((x) => x.n === hover) : null;

  return (
    <div className={`relative ${className}`}>
      <svg viewBox="-40 -40 1080 1080" className="h-full w-full text-chalk" onMouseLeave={() => setHover(null)}>
        <path d={d} fill="none" stroke="currentColor" strokeOpacity=".55" strokeWidth="5" strokeLinejoin="round" pathLength={1000}
          className="imf-draw" style={{ "--len": 1000 } as React.CSSProperties} strokeDasharray="1000" />
        {/* хвост машины: короткий светящийся отрезок, бегущий по контуру */}
        <path d={d} fill="none" stroke="#f0263b" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" pathLength={1000} strokeDasharray="60 940">
          <animate attributeName="stroke-dashoffset" from="1060" to="60" dur={`${lap}s`} repeatCount="indefinite" />
        </path>
        <g>
          <circle r="9" fill="#f0263b" />
          <animateMotion dur={`${lap}s`} repeatCount="indefinite" path={d} />
        </g>
        
        {l.corners.map((k) => (
          <g key={k.n} className="cursor-pointer" onMouseEnter={() => setHover(k.n)} onFocus={() => setHover(k.n)} tabIndex={0}>
            <circle cx={k.p[0]} cy={k.p[1]} r="30" fill="transparent" />
            <circle cx={k.p[0]} cy={k.p[1]} r={hover === k.n ? 12 : 6} fill={hover === k.n ? "#f0263b" : "color-mix(in oklab, currentColor 50%, transparent)"} style={{ transition: "r .15s" }} />
          </g>
        ))}
      </svg>
      {onInfo && (
        <div className="pointer-events-none absolute bottom-3 right-4 text-right">
          {c ? (
            <div className="pop-in">
              <p className="text-xs text-dim">Поворот {c.n}, {c.dir === "L" ? "левый" : "правый"}, {c.deg}°</p>
              <p className="timing text-2xl font-bold">{c.kmh}<span className="ml-1 text-sm text-dim">км/ч</span></p>
            </div>
          ) : (
            <p className="timing text-xs text-dim">{(l.length_m / 1000).toFixed(2)} км · {l.corners.length} пов. · до {l.vmax_kmh} км/ч</p>
          )}
        </div>
      )}
    </div>
  );
}
