const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString("ru-RU", {
    day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: tz(),
  });
}

export function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

export function fmtLap(ms: number | null | undefined) {
  if (ms == null) return "—";
  const m = Math.floor(ms / 60000);
  const s = ((ms % 60000) / 1000).toFixed(3).padStart(6, "0");
  return `${m}:${s}`;
}

export function fmtGap(ms: number | null | undefined, leader: number | null | undefined) {
  if (ms == null || leader == null) return "—";
  if (ms === leader) return fmtRaceTime(ms);
  return `+${((ms - leader) / 1000).toFixed(3)}`;
}

export function fmtRaceTime(ms: number) {
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = ((ms % 60000) / 1000).toFixed(3).padStart(6, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

export function flag(country: string | null | undefined) {
  if (!country || country.length !== 2) return "";
  return String.fromCodePoint(...[...country.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)));
}

export const STATUS_LABEL = {
  scheduled: "Запланирован",
  live: "Идёт сейчас",
  finished: "Завершён",
  cancelled: "Отменён",
} as const;
