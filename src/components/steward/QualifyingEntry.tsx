"use client";

import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { RaceEvent } from "@/lib/types";
import { driverName } from "@/lib/name";
import { fmtLap } from "@/lib/format";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { btn } from "@/components/admin/common";
import { EventSelect, useSeasonEvents } from "./EventPicker";
import { parseTime } from "./ResultsEntry";

const cell = "w-32 rounded border border-white/10 bg-white/5 px-2 py-1 font-mono text-sm outline-none focus:border-red-600";

/** Квалификация спринта: время лучшего круга → стартовая решётка, поул и объявление в Discord. */
export function QualifyingEntry() {
  const se = useSeasonEvents();
  const [pick, setPick] = useState<string | null>(null);
  const list = (se.data?.events ?? []).filter((e) => e.race_type === "sprint" && e.status !== "cancelled");
  const ev = list.find((e) => e.id === pick) ?? list.find((e) => e.status !== "finished") ?? list[list.length - 1] ?? null;

  if (se.error) return <Empty>Ошибка: {se.error}</Empty>;
  if (!se.data) return <Loading />;
  if (!ev) return <Empty>В активном сезоне нет спринтов</Empty>;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <EventSelect events={list} value={ev.id} onChange={setPick} />
        {ev.quali_published_at && <span className="rounded bg-violet-500/15 px-2 py-0.5 text-[11px] font-bold uppercase text-violet-300 ring-1 ring-violet-400/40">Решётка опубликована</span>}
      </div>
      <Grid key={ev.id} ev={ev} onDone={se.reload} />
    </>
  );
}

function Grid({ ev, onDone }: { ev: RaceEvent & { quali_published_at?: string | null }; onDone: () => void }) {
  const [times, setTimes] = useState<Record<string, string> | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, error } = useQuery(async () => {
    const [entries, quali] = await Promise.all([
      must(supabase.from("event_entries").select("profiles!event_entries_profile_id_fkey(*)").eq("event_id", ev.id).eq("status", "confirmed")),
      must(supabase.from("qualifying").select("*").eq("event_id", ev.id)),
    ]);
    const people = (entries as unknown as { profiles: Profile }[]).map((e) => e.profiles);
    const init: Record<string, string> = {};
    for (const p of people) init[p.id] = "";
    for (const q of quali as { profile_id: string; lap_ms: number | null }[]) init[q.profile_id] = q.lap_ms ? fmtLap(q.lap_ms) : "";
    setTimes(init);
    return people;
  }, [ev.id]);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data || !times) return <Loading />;
  if (!data.length) return <Empty>Нет допущенных пилотов. Сначала допустите участников.</Empty>;

  const ranked = [...data].sort((a, b) => (parseTime(times[a.id]) ?? 1e12) - (parseTime(times[b.id]) ?? 1e12));
  const pole = parseTime(times[ranked[0]?.id]);
  const save = async () => {
    if (!confirm(ev.quali_published_at ? "Обновить решётку? Повторного объявления не будет." : "Опубликовать квалификацию? Пилоты узнают свои позиции, поул уйдёт в Discord.")) return;
    setBusy(true); setMsg(null);
    try {
      await rpc("publish_qualifying", { ev: ev.id, rows: data.map((p) => ({ profile_id: p.id, lap_ms: parseTime(times[p.id]) })) });
      setMsg({ ok: true, t: "Решётка опубликована" }); onDone();
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    setBusy(false);
  };

  return (
    <div className="max-w-2xl">
      <p className="mb-4 text-sm text-white/55">Впишите лучшее время круга каждого пилота (м:сс.ммм). Порядок решётки сайт выстроит сам, пилоты без времени встанут в конец. При вводе результатов стартовые позиции подставятся автоматически.</p>
      <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-white/40"><tr><th className="w-12 py-2">Поз.</th><th>Пилот</th><th>Круг</th><th className="text-right">Отставание</th></tr></thead>
        <tbody>
          {ranked.map((p, i) => {
            const t = parseTime(times[p.id]);
            return (
              <tr key={p.id} className="border-t border-white/5">
                <td className="py-2 font-black">{t ? i + 1 : "—"}</td>
                <td>{driverName(p)}{p.race_number != null && <span className="ml-2 text-white/40">#{p.race_number}</span>}</td>
                <td>
                  <input className={cell} value={times[p.id]} placeholder="1:23.456" onChange={(e) => setTimes({ ...times, [p.id]: e.target.value })} />
                  {times[p.id]?.trim() && <div className={`mt-0.5 text-[11px] ${t ? "text-white/40" : "text-red-400"}`}>{t ? `Сайт прочитал: ${fmtLap(t)}` : "Не понимаю формат, пишите м:сс.ммм"}</div>}
                </td>
                <td className="text-right font-mono text-white/50">{t && pole && i > 0 ? `+${((t - pole) / 1000).toFixed(3)}` : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
      <div className="mt-5 flex items-center gap-3">
        <button className={btn} disabled={busy} onClick={save}>{ev.quali_published_at ? "Обновить решётку" : "Опубликовать квалификацию"}</button>
        {msg && <span className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</span>}
      </div>
    </div>
  );
}
