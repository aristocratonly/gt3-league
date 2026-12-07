"use client";

import { useEffect, useState } from "react";

export function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const diff = Math.max(0, new Date(to).getTime() - now);
  const parts = [
    [Math.floor(diff / 86400000), "дн"],
    [Math.floor((diff / 3600000) % 24), "ч"],
    [Math.floor((diff / 60000) % 60), "мин"],
    [Math.floor((diff / 1000) % 60), "сек"],
  ] as const;
  return (
    <div className="flex gap-3">
      {parts.map(([v, l]) => (
        <div key={l} className="min-w-16 rounded-lg bg-black/40 px-3 py-2 text-center">
          <div className="font-mono text-3xl font-black tabular-nums">{String(v).padStart(2, "0")}</div>
          <div className="text-[10px] uppercase text-white/50">{l}</div>
        </div>
      ))}
    </div>
  );
}
