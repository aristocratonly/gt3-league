"use client";

import { useMemo } from "react";
import { useTrackLayout } from "./TrackMap";

/** Контур трассы, который прорисовывается один раз при загрузке; точка старта отмечена. */
export function TrackLine({ slug, className = "" }: { slug?: string | null; className?: string }) {
  const l = useTrackLayout(slug);
  const d = useMemo(() => (l ? "M" + l.path.map((p) => p.join(",")).join("L") + "Z" : ""), [l]);
  if (!l) return <div className={className} />;
  return (
    <svg viewBox="-40 -40 1080 1080" className={`text-chalk ${className}`} aria-hidden>
      <path d={d} fill="none" stroke="currentColor" strokeOpacity=".06" strokeWidth="44" strokeLinejoin="round" />
      <path d={d} fill="none" stroke="currentColor" strokeOpacity=".85" strokeWidth="10" strokeLinejoin="round" pathLength={1000}
        className="imf-draw" style={{ "--len": 1000 } as React.CSSProperties} strokeDasharray="1000" />
      <circle cx={l.start.p[0]} cy={l.start.p[1]} r="16" fill="#f0263b" />
      <circle cx={l.start.p[0]} cy={l.start.p[1]} r="30" fill="none" stroke="#f0263b" strokeOpacity=".5" strokeWidth="4" />
    </svg>
  );
}
