"use client";

import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { Crew, RaceEvent, Result } from "@/lib/types";
import { driverName } from "@/lib/name";
import { fmtLap, fmtRaceTime } from "@/lib/format";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { RaceTypeBadge } from "@/components/panel/PanelShell";
import { btn, btnGhost } from "@/components/admin/common";
import { EventSelect, useSeasonEvents } from "./EventPicker";

const cell = "w-full rounded border border-white/10 bg-white/5 px-2 py-1 text-sm outline-none focus:border-red-600";
const STATUSES = [["finished", "Финиш"], ["dnf", "Сход"], ["dns", "Не стартовал"], ["dsq", "Дискв."]] as const;

/** «1:23.456» или «1:02:03.456» → мс */
export function parseTime(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const parts = t.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return null;
  const sec = parts.reduce((acc, n) => acc * 60 + n, 0);
  return Math.round(sec * 1000);
}
const showTime = (ms: number | null | undefined) => (ms == null ? "" : ms >= 3600000 ? fmtRaceTime(ms) : fmtLap(ms));

/** Ввод результатов этапа директором гонки. Очки считаются по таблице сезона. */
export function ResultsEntry() {
  const se = useSeasonEvents();
  const [pick, setPick] = useState<string | null>(null);
  const list = (se.data?.events ?? []).filter((e) => e.status !== "cancelled");
  const ev = list.find((e) => e.id === pick)
    ?? list.find((e) => e.status === "live") ?? [...list].reverse().find((e) => new Date(e.starts_at) < new Date()) ?? list[0] ?? null;

  if (se.error) return <Empty>Ошибка: {se.error}</Empty>;
  if (!se.data) return <Loading />;
  if (!ev) return <Empty>В активном сезоне нет этапов</Empty>;

  return (
    <>
      <div className="mb-6 flex items-center gap-3">
        <EventSelect events={list} value={ev.id} onChange={setPick} />
        <RaceTypeBadge type={ev.race_type} />
      </div>
      {ev.race_type === "sprint" ? <SprintResults key={ev.id} ev={ev} onDone={se.reload} /> : <CrewResults key={ev.id} ev={ev} onDone={se.reload} />}
    </>
  );
}

interface Row { pos: string; grid: string; status: string; laps: string; total: string; best: string; inc: string }
const emptyRow: Row = { pos: "", grid: "", status: "finished", laps: "", total: "", best: "", inc: "0" };

function SaveBar({ ev, busy, msg, onSave }: { ev: RaceEvent; busy: boolean; msg: { ok: boolean; t: string } | null; onSave: (finish: boolean) => void }) {
  return (
    <div className="mt-6 flex flex-wrap items-center gap-3">
      <button className={btn} disabled={busy} onClick={() => onSave(true)}>Сохранить и завершить этап</button>
      <button className={btnGhost} disabled={busy} onClick={() => onSave(false)}>Сохранить черновик</button>
      {msg && <span className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</span>}
      <span className="ml-auto text-xs text-white/40">Время: м:сс.ммм или ч:мм:сс.ммм. Очки считаются автоматически{ev.status === "finished" ? " · этап завершён" : ""}.</span>
    </div>
  );
}

function SprintResults({ ev, onDone }: { ev: RaceEvent; onDone: () => void }) {
  const [rows, setRows] = useState<Record<string, Row> | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const { data, error, reload } = useQuery(async () => {
    const [entries, results] = await Promise.all([
      must(supabase.from("event_entries").select("profile_id, profiles!event_entries_profile_id_fkey(*)").eq("event_id", ev.id).eq("status", "confirmed")),
      must(supabase.from("results").select("*, profiles(*)").eq("event_id", ev.id)),
    ]);
    const people = new Map<string, Profile>();
    for (const e of entries as unknown as { profiles: Profile }[]) people.set(e.profiles.id, e.profiles);
    for (const r of results as (Result & { profiles: Profile })[]) people.set(r.profiles.id, r.profiles);
    const init: Record<string, Row> = {};
    for (const p of people.values()) init[p.id] = { ...emptyRow };
    for (const r of results as Result[]) init[r.profile_id] = {
      pos: r.finish_position ? String(r.finish_position) : "", grid: r.grid_position ? String(r.grid_position) : "", status: r.status,
      laps: r.laps != null ? String(r.laps) : "", total: showTime(r.total_time_ms), best: showTime(r.best_lap_ms), inc: String(r.incidents ?? 0),
    };
    setRows(init);
    return { people: [...people.values()], points: new Map((results as Result[]).map((r) => [r.profile_id, Number(r.points)])) };
  }, [ev.id]);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data || !rows) return <Loading />;
  if (!data.people.length) return <Empty>Нет допущенных пилотов. Допустите участников во вкладке «Допуск на этап».</Empty>;

  const set = (id: string, k: keyof Row, v: string) => setRows((r) => ({ ...r!, [id]: { ...r![id], [k]: v } }));
  const sorted = [...data.people].sort((a, b) => (Number(rows[a.id].pos) || 999) - (Number(rows[b.id].pos) || 999));

  const save = async (finish: boolean) => {
    setBusy(true); setMsg(null);
    try {
      const positions = Object.values(rows).map((r) => r.pos).filter(Boolean);
      if (new Set(positions).size !== positions.length) throw new Error("Одинаковые места у двух пилотов");
      const payload = data.people.map((p) => {
        const r = rows[p.id];
        return {
          event_id: ev.id, profile_id: p.id, team_id: p.team_id,
          finish_position: r.status === "finished" && r.pos ? Number(r.pos) : null,
          grid_position: r.grid ? Number(r.grid) : null, status: r.status,
          laps: r.laps ? Number(r.laps) : null, total_time_ms: parseTime(r.total), best_lap_ms: parseTime(r.best),
          incidents: Number(r.inc) || 0,
        };
      });
      const { error } = await supabase.from("results").upsert(payload, { onConflict: "event_id,profile_id" });
      if (error) throw new Error(error.message);
      await rpc("recalc_event_points", { ev: ev.id });
      if (finish) { const { error: e2 } = await supabase.from("events").update({ status: "finished" }).eq("id", ev.id); if (e2) throw new Error(e2.message); }
      setMsg({ ok: true, t: finish ? "Результаты сохранены, этап завершён" : "Черновик сохранён" });
      reload(); onDone();
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    setBusy(false);
  };

  return (
    <>
      <table className="w-full text-sm">
        <thead className="text-left text-[11px] uppercase text-white/40">
          <tr><th className="py-2">Пилот</th><th className="w-16">Место</th><th className="w-16">Старт</th><th className="w-32">Статус</th><th className="w-16">Круги</th><th className="w-32">Время гонки</th><th className="w-28">Лучший круг</th><th className="w-16">Инц.</th><th className="w-14 text-right">Очки</th></tr>
        </thead>
        <tbody>
          {sorted.map((p) => {
            const r = rows[p.id];
            return (
              <tr key={p.id} className="border-t border-white/5">
                <td className="py-1.5 pr-3 font-semibold">#{p.race_number ?? "—"} {driverName(p)}</td>
                <td className="pr-2"><input className={cell} value={r.pos} disabled={r.status !== "finished"} onChange={(e) => set(p.id, "pos", e.target.value.replace(/\D/g, ""))} /></td>
                <td className="pr-2"><input className={cell} value={r.grid} onChange={(e) => set(p.id, "grid", e.target.value.replace(/\D/g, ""))} /></td>
                <td className="pr-2"><select className={cell} value={r.status} onChange={(e) => set(p.id, "status", e.target.value)}>{STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                <td className="pr-2"><input className={cell} value={r.laps} onChange={(e) => set(p.id, "laps", e.target.value.replace(/\D/g, ""))} /></td>
                <td className="pr-2"><input className={cell} placeholder="45:12.345" value={r.total} onChange={(e) => set(p.id, "total", e.target.value)} /></td>
                <td className="pr-2"><input className={cell} placeholder="1:58.123" value={r.best} onChange={(e) => set(p.id, "best", e.target.value)} /></td>
                <td className="pr-2"><input className={cell} value={r.inc} onChange={(e) => set(p.id, "inc", e.target.value.replace(/\D/g, ""))} /></td>
                <td className="text-right font-bold">{data.points.get(p.id) ?? "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <SaveBar ev={ev} busy={busy} msg={msg} onSave={save} />
    </>
  );
}

type CrewInfo = Crew & { teams: { name: string } };
interface CrewRow extends Row { drivers: Record<string, string> } // profile_id → минуты за рулём

function CrewResults({ ev, onDone }: { ev: RaceEvent; onDone: () => void }) {
  const [rows, setRows] = useState<Record<string, CrewRow> | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const { data, error, reload } = useQuery(async () => {
    const [entries, lineup, results] = await Promise.all([
      must(supabase.from("crew_entries").select("crew_id, crews(*, teams(name))").eq("event_id", ev.id).eq("status", "confirmed")),
      must(supabase.from("crew_entry_drivers").select("crew_id, profiles(*)").eq("event_id", ev.id)),
      must(supabase.from("crew_results").select("*, crew_result_drivers(*)").eq("event_id", ev.id)),
    ]);
    type CR = { id: number; crew_id: string; finish_position: number | null; grid_position: number | null; status: string; laps: number | null; total_time_ms: number | null; best_lap_ms: number | null; points: number; crew_result_drivers: { profile_id: string; drive_time_ms: number | null; qualified: boolean }[] };
    const crews = (entries as unknown as { crews: CrewInfo }[]).map((e) => e.crews);
    const drivers = lineup as unknown as { crew_id: string; profiles: Profile }[];
    const res = results as unknown as CR[];
    const init: Record<string, CrewRow> = {};
    for (const c of crews) {
      const r = res.find((x) => x.crew_id === c.id);
      const dr: Record<string, string> = {};
      for (const d of drivers.filter((d) => d.crew_id === c.id)) {
        const t = r?.crew_result_drivers.find((x) => x.profile_id === d.profiles.id)?.drive_time_ms;
        dr[d.profiles.id] = t != null ? String(Math.round(t / 60000)) : "";
      }
      init[c.id] = r ? {
        pos: r.finish_position ? String(r.finish_position) : "", grid: r.grid_position ? String(r.grid_position) : "", status: r.status,
        laps: r.laps != null ? String(r.laps) : "", total: showTime(r.total_time_ms), best: showTime(r.best_lap_ms), inc: "0", drivers: dr,
      } : { ...emptyRow, drivers: dr };
    }
    setRows(init);
    return { crews, drivers, res };
  }, [ev.id]);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data || !rows) return <Loading />;
  if (!data.crews.length) return <Empty>Нет допущенных экипажей. Допустите их во вкладке «Допуск на этап».</Empty>;

  const set = (id: string, k: keyof Row, v: string) => setRows((r) => ({ ...r!, [id]: { ...r![id], [k]: v } }));
  const setDrv = (id: string, pid: string, v: string) => setRows((r) => ({ ...r!, [id]: { ...r![id], drivers: { ...r![id].drivers, [pid]: v } } }));

  const save = async (finish: boolean) => {
    setBusy(true); setMsg(null);
    try {
      const positions = Object.values(rows).map((r) => r.pos).filter(Boolean);
      if (new Set(positions).size !== positions.length) throw new Error("Одинаковые места у двух экипажей");
      for (const c of data.crews) {
        const r = rows[c.id];
        const { data: saved, error } = await supabase.from("crew_results").upsert({
          event_id: ev.id, crew_id: c.id, team_id: c.team_id,
          finish_position: r.status === "finished" && r.pos ? Number(r.pos) : null, grid_position: r.grid ? Number(r.grid) : null,
          status: r.status, laps: r.laps ? Number(r.laps) : null, total_time_ms: parseTime(r.total), best_lap_ms: parseTime(r.best),
        }, { onConflict: "event_id,crew_id" }).select("id").single();
        if (error) throw new Error(error.message);
        await supabase.from("crew_result_drivers").delete().eq("crew_result_id", saved.id);
        const drv = Object.entries(r.drivers).map(([pid, min]) => ({ crew_result_id: saved.id, profile_id: pid, drive_time_ms: min ? Number(min) * 60000 : null }));
        if (drv.length) { const { error: e2 } = await supabase.from("crew_result_drivers").insert(drv); if (e2) throw new Error(e2.message); }
      }
      await rpc("recalc_event_points", { ev: ev.id });
      if (finish) { const { error: e3 } = await supabase.from("events").update({ status: "finished" }).eq("id", ev.id); if (e3) throw new Error(e3.message); }
      setMsg({ ok: true, t: finish ? "Результаты сохранены, этап завершён" : "Черновик сохранён" });
      reload(); onDone();
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    setBusy(false);
  };

  const sorted = [...data.crews].sort((a, b) => (Number(rows[a.id].pos) || 999) - (Number(rows[b.id].pos) || 999));
  return (
    <>
      <div className="space-y-3">
        {sorted.map((c) => {
          const r = rows[c.id];
          const saved = data.res.find((x) => x.crew_id === c.id);
          return (
            <div key={c.id} className="rounded-xl border border-sky-400/20 p-4">
              <div className="mb-3 flex items-center gap-3">
                <span className="text-xl font-black text-sky-300">#{c.car_number ?? "—"}</span>
                <span className="font-bold">{c.name}</span><span className="text-sm text-white/50">{c.teams.name}</span>
                <span className="ml-auto text-sm">Очки: <b>{saved ? Number(saved.points) : "—"}</b></span>
              </div>
              <div className="grid grid-cols-6 gap-2 text-[11px] uppercase text-white/40">
                <label>Место<input className={cell} value={r.pos} disabled={r.status !== "finished"} onChange={(e) => set(c.id, "pos", e.target.value.replace(/\D/g, ""))} /></label>
                <label>Старт<input className={cell} value={r.grid} onChange={(e) => set(c.id, "grid", e.target.value.replace(/\D/g, ""))} /></label>
                <label>Статус<select className={cell} value={r.status} onChange={(e) => set(c.id, "status", e.target.value)}>{STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                <label>Круги<input className={cell} value={r.laps} onChange={(e) => set(c.id, "laps", e.target.value.replace(/\D/g, ""))} /></label>
                <label>Время гонки<input className={cell} placeholder="6:00:12.345" value={r.total} onChange={(e) => set(c.id, "total", e.target.value)} /></label>
                <label>Лучший круг<input className={cell} placeholder="1:58.123" value={r.best} onChange={(e) => set(c.id, "best", e.target.value)} /></label>
              </div>
              <div className="mt-3 flex flex-wrap gap-3 text-sm">
                {data.drivers.filter((d) => d.crew_id === c.id).map((d) => {
                  const q = saved?.crew_result_drivers.find((x) => x.profile_id === d.profiles.id)?.qualified;
                  return (
                    <label key={d.profiles.id} className="flex items-center gap-2">
                      {driverName(d.profiles)}
                      <input className={`${cell} w-20`} placeholder="мин" value={r.drivers[d.profiles.id] ?? ""} onChange={(e) => setDrv(c.id, d.profiles.id, e.target.value.replace(/\D/g, ""))} />
                      <span className="text-xs text-white/40">мин</span>
                      {q === false && <span className="text-xs text-amber-400">не выполнил норму {ev.min_drive_pct}%</span>}
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <SaveBar ev={ev} busy={busy} msg={msg} onSave={save} />
    </>
  );
}
