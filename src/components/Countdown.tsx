"use client";

import { useEffect, useState } from "react";

/** Обратный отсчёт до старта в стиле табло хронометража. */
export function Countdown({ to, size = "md" }: { to: string; size?: "md" | "lg" }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  const diff = now === null ? 0 : Math.max(0, new Date(to).getTime() - now);
  const parts = [
    [Math.floor(diff / 86400000), "дней"],
    [Math.floor((diff / 3600000) % 24), "часов"],
    [Math.floor((diff / 60000) % 60), "минут"],
    [Math.floor((diff / 1000) % 60), "секунд"],
  ] as const;
  const lg = size === "lg";
  return (
    <div className="flex items-end gap-1" aria-label="До старта">
      {parts.map(([v, l], i) => (
        <div key={l} className="flex items-end gap-1">
          {i > 0 && <span className={`timing pb-5 text-dim/50 ${lg ? "text-3xl" : "text-xl"}`}>:</span>}
          <div className="text-center">
            <div className={`timing font-bold ${lg ? "text-5xl sm:text-6xl" : "text-3xl"}`}>{now === null ? "––" : String(v).padStart(2, "0")}</div>
            <div className="mt-1 text-[11px] text-dim">{l}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
