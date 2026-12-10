"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Empty, Loading } from "@/components/ui";
import { input } from "./common";

type Actor = { first_name: string | null; last_name: string | null; username: string; avatar_url: string | null } | null;
type Row = {
  id: number; action: string; target: string | null; entity: string | null; label: string | null; created_at: string;
  details: { diff?: Record<string, [unknown, unknown]>; row?: Record<string, unknown>; system?: boolean } | null;
  profiles: Actor;
};

const CATS: { key: string; name: string; color: string; tables: string[] }[] = [
  { key: "drivers", name: "Пилоты", color: "#38bdf8", tables: ["profiles", "license_requests"] },
  { key: "teams", name: "Команды и контракты", color: "#a78bfa", tables: ["teams", "contracts", "director_applications", "transfer_windows"] },
  { key: "race", name: "Гонки", color: "#22c55e", tables: ["events", "tracks", "seasons", "crews"] },
  { key: "results", name: "Протоколы", color: "#14b8a6", tables: ["results", "qualifying", "crew_results"] },
  { key: "money", name: "Деньги", color: "#eab308", tables: ["team_transactions", "team_sponsors", "team_investments"] },
  { key: "stewards", name: "Стюарды", color: "#ef4444", tables: ["penalties", "protests"] },
  { key: "awards", name: "Награды", color: "#f5b301", tables: ["profile_awards"] },
  { key: "news", name: "Новости", color: "#f97316", tables: ["news"] },
];
const catOf = (e: string | null) => CATS.find((c) => e && c.tables.includes(e)) ?? { key: "other", name: "Прочее", color: "#71717a", tables: [] };

const ENTITY: Record<string, [string, string, string]> = {   // [создано, изменено, удалено]
  profiles: ["Новый пилот", "Профиль пилота", "Пилот удалён"],
  teams: ["Новая команда", "Команда", "Команда удалена"],
  contracts: ["Подписан контракт", "Контракт", "Контракт удалён"],
  events: ["Новый этап", "Этап", "Этап удалён"],
  penalties: ["Штраф", "Штраф", "Штраф отменён"],
  protests: ["Подан протест", "Протест", "Протест удалён"],
  news: ["Опубликована новость", "Новость", "Новость удалена"],
  transfer_windows: ["Трансферное окно", "Трансферное окно", "Окно удалено"],
  profile_awards: ["Вручена награда", "Награда", "Награда отозвана"],
  director_applications: ["Заявка на директора", "Заявка на директора", "Заявка удалена"],
  license_requests: ["Заявка на лицензию", "Заявка на лицензию", "Заявка удалена"],
  seasons: ["Новый сезон", "Сезон", "Сезон удалён"],
  tracks: ["Новая трасса", "Трасса", "Трасса удалена"],
  results: ["Результат внесён", "Результат изменён", "Результат удалён"],
  qualifying: ["Квалификация внесена", "Квалификация изменена", "Квалификация удалена"],
  crew_results: ["Результат экипажа", "Результат экипажа изменён", "Результат экипажа удалён"],
  team_transactions: ["Операция по бюджету", "Операция изменена", "Операция удалена"],
  team_sponsors: ["Подписан спонсор", "Спонсор", "Спонсор снят"],
  crews: ["Новый экипаж", "Экипаж", "Экипаж удалён"],
};

const FIELD: Record<string, string> = {
  license: "лицензия", roles: "роли", team_id: "команда", is_banned: "бан", first_name: "имя", last_name: "фамилия",
  race_number: "номер", country: "страна", safety_rating: "SR", rating: "рейтинг", status: "статус", owner_id: "директор",
  title: "название", name: "название", starts_at: "старт", role: "роль", ends_at: "окончание", onboarded: "анкета",
  discord_id: "Discord", decision: "решение", requested_license: "лицензия", results_published_at: "результаты", stream_url: "трансляция",
  server_link: "сервер", max_entries: "мест", round: "этап №", value: "величина", reason: "причина", kind: "вид",
  color_primary: "цвет", opens_at: "открытие", closes_at: "закрытие", is_active: "активен", bio: "о себе",
  rules: "правила сезона", results_locked_at: "протокол закрыт", finish_position: "место", grid_position: "старт", laps: "круги",
  total_time_ms: "время", best_lap_ms: "лучший круг", incidents: "инциденты", salary: "зарплата", amount: "сумма", max_drivers: "мест в команде",
  points_table: "очки спринта", points_table_endurance: "очки выносливости", can_leave: "право ухода",
};
const STATUS: Record<string, string> = {
  active: "активен", ended: "завершён", pending: "ожидает", approved: "одобрено", rejected: "отклонено", accepted: "принят",
  open: "открыт", reviewing: "на рассмотрении", scheduled: "запланирован", live: "идёт", finished: "завершён", cancelled: "отменён",
  main: "основной", reserve: "резервный", bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum",
  warning: "предупреждение", time: "время", points: "очки", sr: "SR", dsq: "дисквалификация", ban: "бан",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-/i;

function fmt(v: unknown): string {
  if (v === null || v === undefined || v === "") return "пусто";
  if (typeof v === "boolean") return v ? "да" : "нет";
  if (Array.isArray(v)) return v.length ? v.map(fmt).join(", ") : "пусто";
  if (typeof v === "object") return "изменено";
  const s = String(v);
  if (UUID.test(s)) return "изменено";
  if (/^\d{4}-\d\d-\d\dT/.test(s)) return new Date(s).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return STATUS[s] ?? (s.length > 60 ? s.slice(0, 60) + "…" : s);
}
const who = (a: Actor) => (a ? [a.first_name, a.last_name].filter(Boolean).join(" ") || a.username : null);
const PAGE = 60;

/** Журнал: что происходило на сайте, кем и когда. */
export function AuditLog() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [more, setMore] = useState(true);
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = async (from: number, reset: boolean) => {
    let query = supabase.from("admin_log").select("*, profiles(first_name, last_name, username, avatar_url)").order("created_at", { ascending: false }).range(from, from + PAGE - 1);
    const c = CATS.find((x) => x.key === cat);
    if (c) query = query.in("entity", c.tables);
    if (q.trim()) query = query.ilike("label", `%${q.trim()}%`);
    const { data, error } = await query;
    if (error) { setErr(error.message); return; }
    setRows((prev) => (reset ? (data as Row[]) : [...(prev ?? []), ...(data as Row[])]));
    setMore((data?.length ?? 0) === PAGE);
  };
  useEffect(() => {
    const t = setTimeout(() => { load(0, true); }, q ? 300 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, q]);

  if (err) return <Empty>Ошибка: {err}</Empty>;
  if (!rows) return <Loading />;

  const days = new Map<string, Row[]>();
  for (const r of rows) {
    const d = new Date(r.created_at).toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
    days.set(d, [...(days.get(d) ?? []), r]);
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {[{ key: "all", name: "Всё", color: "#ffffff" }, ...CATS].map((c) => (
          <button key={c.key} onClick={() => setCat(c.key)}
            className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition ${cat === c.key ? "border-white/40 bg-white/10 font-bold" : "border-line text-white/60 hover:border-white/30"}`}>
            <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />{c.name}
          </button>
        ))}
        <input className={`${input} ml-auto max-w-xs`} placeholder="Поиск по имени, команде, этапу" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {rows.length === 0 ? <Empty>Записей пока нет</Empty> : [...days].map(([day, list]) => (
        <section key={day} className="mb-8">
          <h3 className="mb-3 text-xs font-bold text-white/40">{day}</h3>
          <ol className="relative space-y-1 border-l border-line pl-6">
            {list.map((r) => {
              const c = catOf(r.entity);
              const op = r.action === "insert" ? 0 : r.action === "delete" ? 2 : 1;
              const title = r.entity && ENTITY[r.entity] ? ENTITY[r.entity][op] : r.action;
              const diff = r.details?.diff ? Object.entries(r.details.diff) : [];
              const actor = who(r.profiles);
              return (
                <li key={r.id} className="relative">
                  <span className="absolute -left-[29px] top-4 h-2.5 w-2.5 rounded-full ring-4 ring-[#0b0b0d]" style={{ background: c.color }} />
                  <button onClick={() => setOpen(open === r.id ? null : r.id)} className="w-full rounded-xl px-4 py-3 text-left transition hover:bg-white/[0.04]">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-bold">{title}</span>
                      {r.label && <span className="text-white/80">{r.label}</span>}
                      <span className="ml-auto text-xs tabular-nums text-white/35">{new Date(r.created_at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}</span>
                    </div>
                    {diff.length > 0 && (
                      <div className="mt-1 text-sm text-white/55">
                        {diff.slice(0, 3).map(([k, [a, b]]) => `${FIELD[k] ?? k}: ${fmt(a)} → ${fmt(b)}`).join(" · ")}
                        {diff.length > 3 && ` · ещё ${diff.length - 3}`}
                      </div>
                    )}
                    <div className="mt-1 flex items-center gap-2 text-xs text-white/40">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {r.profiles?.avatar_url && <img src={r.profiles.avatar_url} alt="" className="h-4 w-4 rounded-full" />}
                      {actor ?? "Система"}
                      <span style={{ color: c.color }}>· {c.name}</span>
                    </div>
                  </button>
                  {open === r.id && (
                    <div className="mx-4 mb-3 rounded-xl border border-line bg-black/30 p-4 text-sm">
                      {diff.length > 0 ? (
                        <table className="w-full">
                          <tbody>
                            {diff.map(([k, [a, b]]) => (
                              <tr key={k} className="border-b border-white/5 last:border-0">
                                <td className="py-1.5 pr-4 text-white/45">{FIELD[k] ?? k}</td>
                                <td className="py-1.5 pr-4 text-red-300/80 line-through decoration-red-400/40">{fmt(a)}</td>
                                <td className="py-1.5 text-emerald-300">{fmt(b)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : r.details?.row ? (
                        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                          {Object.entries(r.details.row).filter(([k, v]) => FIELD[k] && v !== null && v !== "").map(([k, v]) => (
                            <div key={k} className="contents"><dt className="text-white/45">{FIELD[k]}</dt><dd>{fmt(v)}</dd></div>
                          ))}
                        </dl>
                      ) : <pre className="whitespace-pre-wrap text-xs text-white/50">{JSON.stringify(r.details, null, 2)}</pre>}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {more && rows.length > 0 && (
        <button onClick={() => load(rows.length, false)} className="w-full rounded-xl border border-line py-3 text-sm font-bold text-white/60 hover:bg-white/5">Показать ещё</button>
      )}
    </div>
  );
}
