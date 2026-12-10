"use client";

import { useId, useState } from "react";
import { ATTR_HINT } from "@/lib/stats";

export interface Axis { key: string; label: string; value: number }

/**
 * Радар характеристик: в центре круг с общим рейтингом, от него во все стороны тянутся оси.
 * Чем дальше точка от круга, тем сильнее пилот в этом показателе. compare — второй контур (средний по лиге или соперник).
 */
export function Radar({ axes, center, color = "#f0263b", compare, compareLabel, size = 360, interactive = true }: {
  axes: Axis[]; center?: number | string; color?: string;
  compare?: Axis[]; compareLabel?: string; size?: number; interactive?: boolean;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const id = useId().replace(/:/g, "");
  const n = axes.length;
  const S = 400, C = S / 2;
  const tiny = size < 120;            // значок в списке: без подписей, крупная цифра
  const r0 = tiny ? 92 : 46;          // радиус центрального круга
  const R = tiny ? 190 : interactive ? 128 : 160; // длина осей
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const at = (i: number, v: number) => {
    const r = r0 + (R - r0) * Math.max(0, Math.min(100, v)) / 100;
    return [C + Math.cos(ang(i)) * r, C + Math.sin(ang(i)) * r] as const;
  };
  const poly = (xs: Axis[]) => xs.map((a, i) => at(i, a.value).join(",")).join(" ");
  const ring = (v: number) => axes.map((_, i) => at(i, v).join(",")).join(" ");
  const h = axes.find((a) => a.key === hover);

  return (
    <div className="relative" style={{ maxWidth: size }}>
      <svg viewBox={`0 0 ${S} ${S}`} className="h-auto w-full overflow-visible text-chalk" role="img"
        aria-label={axes.map((a) => `${a.label} ${a.value}`).join(", ")}>
        <defs>
          <radialGradient id={`f${id}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={color} stopOpacity=".05" />
            <stop offset="100%" stopColor={color} stopOpacity=".38" />
          </radialGradient>
        </defs>

        {/* шкала: 25, 50, 75, 100 */}
        {(tiny ? [100] : [25, 50, 75, 100]).map((v) => (
          <polygon key={v} points={ring(v)} fill="none" stroke="currentColor" strokeOpacity={v === 100 ? 0.16 : 0.07} strokeWidth="1" />
        ))}
        {/* оси от круга наружу */}
        {axes.map((a, i) => {
          const [x0, y0] = at(i, 0), [x1, y1] = at(i, 100);
          return <line key={a.key} x1={x0} y1={y0} x2={x1} y2={y1} stroke="currentColor" strokeOpacity={hover === a.key ? 0.5 : 0.12} strokeWidth={hover === a.key ? 2 : 1} />;
        })}

        {compare && <polygon points={poly(compare)} fill="none" stroke="currentColor" strokeOpacity=".45" strokeWidth="1.5" strokeDasharray="5 5" />}
        <polygon points={poly(axes)} fill={`url(#f${id})`} stroke={color} strokeWidth={tiny ? 12 : 2.5} strokeLinejoin="round" className="radar-grow" style={{ transformOrigin: `${C}px ${C}px` }} />
        {axes.map((a, i) => {
          const [x, y] = at(i, a.value);
          return <circle key={a.key} cx={x} cy={y} r={tiny ? 0 : hover === a.key ? 6 : 4} fill={hover === a.key ? "#fff" : color} style={{ stroke: "var(--color-panel)" }} strokeWidth="2" />;
        })}

        {/* центральный круг */}
        <circle cx={C} cy={C} r={r0} style={{ fill: "var(--color-panel)" }} stroke={color} strokeWidth={tiny ? 10 : 2} />
        <circle cx={C} cy={C} r={r0 - 7} fill="none" stroke={color} strokeOpacity=".25" strokeWidth="1" />
        {center != null && (
          <>
            <text x={C} y={C + (tiny ? 34 : interactive ? 9 : 11)} textAnchor="middle" className="timing" fill="currentColor" fontSize={tiny ? 96 : String(h ? h.value : center).length > 3 ? 20 : interactive ? 30 : 34} fontWeight="700">{h ? h.value : center}</text>
            {interactive && <text x={C} y={C + 26} textAnchor="middle" style={{ fill: "var(--color-dim)" }} fontSize="10">{h ? h.label.toLowerCase() : "общий"}</text>}
          </>
        )}

        {/* подписи осей */}
        {!tiny && axes.map((a, i) => {
          const r = R + (interactive ? 26 : 22);
          const x = C + Math.cos(ang(i)) * r, y = C + Math.sin(ang(i)) * r;
          const c = Math.cos(ang(i));
          const anchor = Math.abs(c) < 0.2 ? "middle" : c > 0 ? "start" : "end";
          return (
            <g key={a.key} onMouseEnter={() => interactive && setHover(a.key)} onMouseLeave={() => setHover(null)}
              onFocus={() => interactive && setHover(a.key)} onBlur={() => setHover(null)}
              tabIndex={interactive ? 0 : -1} style={{ cursor: interactive ? "default" : undefined, outline: "none" }}>
              {interactive && <circle cx={x} cy={y} r="34" fill="transparent" />}
              <text x={x} y={y - (interactive ? 4 : 0)} textAnchor={anchor} dominantBaseline="middle"
                fill={hover === a.key ? "#fff" : "#8b98aa"} fontSize={interactive ? 13 : 17} fontWeight="600">{a.label}</text>
              {interactive && (
                <text x={x} y={y + 14} textAnchor={anchor} dominantBaseline="middle" className="timing" fill="currentColor" fontSize="15" fontWeight="700">
                  {a.value}{compare ? <tspan style={{ fill: "var(--color-dim)" }} fontSize="11" fontWeight="500"> / {compare[i]?.value}</tspan> : null}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {interactive && (
        <p className="mt-1 min-h-10 text-center text-xs leading-snug text-dim">
          {h ? ATTR_HINT[h.key] ?? "" : compare ? `Пунктир — ${compareLabel ?? "сравнение"}. Наведите на ось, чтобы узнать, как она считается.` : "Наведите на ось, чтобы узнать, как она считается."}
        </p>
      )}
    </div>
  );
}
