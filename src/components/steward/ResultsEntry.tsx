"use client";

import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { Crew, RaceEvent, Result, Season } from "@/lib/types";
import { driverName } from "@/lib/name";
import { fmtLap, fmtRaceTime } from "@/lib/format";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { RaceTypeBadge } from "@/components/panel/PanelShell";
import { btn, btnGhost } from "@/components/admin/common";
import { EventSelect, useSeasonEvents } from "./EventPicker";

const cell = "w-full rounded border border-white/10 bg-white/5 px-2 py-1 text-sm outline-none focus:border-red-600";
const STATUSES = [["finished", "Финиш"], ["dnf", "Сход"], ["dns", "Не стартовал"], ["dsq", "Дискв."]] as const;

/**
 * Время → мс. Понимает «1:23.456», «1:23,456», «45:12.345», «6:00:12.345» (ч:мм:сс),
 * а также привычную запись через двоеточие на конце: «2:08:325» = 2:08.325, «45:12:69» = 45:12.69.
 * Три части читаются как ч:мм:сс, только если это похоже на часы: первая часть меньше 10, последняя — две цифры до 59.
 */
export function parseTime(s: string): number | null {
  let t = s.trim().replace(",", ".");
  if (!t) return null;
  const raw = t.split(":");
  if (raw.length === 3 && !raw[2].includes(".")) {
    const [a, , c] = raw;
    const looksLikeHours = Number(a) < 10 && c.length === 2 && Number(c) <= 59;
    if (!looksLikeHours) t = `${raw[0]}:${raw[1]}.${c}`;
  }
  const parts = t.split(":");
  if (parts.length > 3 || parts.some((x) => x === "" || !/^\d+(\.\d+)?$/.test(x))) return null;
  const nums = parts.map(Number);
  if (nums.slice(1).some((n) => n >= 60)) return null;
  const sec = nums.reduce((acc, n) => acc * 60 + n, 0);
  return Math.round(sec * 1000);
}
const showTime = (ms: number | null | undefined) => (ms == null ? "" : ms >= 3600000 ? fmtRaceTime(ms) : fmtLap(ms));

/* Те же формулы, что в БД (publish_event_results) — для предпросмотра до публикации. */
// как calc_sr_delta в 0040 (JC, раздел 3): чистый финиш +0.15, финиш с инцидентом или штрафом +0.05,
// сход, DSQ и неявка 0, каждый инцидент −0.05. Штраф стюардов делает финиш нечистым уже после публикации.
const srDelta = (st: string, inc: number) =>
  Math.round(((st === "finished" ? (inc === 0 ? 0.15 : 0.05) : 0) - 0.05 * inc) * 100) / 100;
/** Эло по СР, раздел 3: K=32, только финишировавшие, рейтинги до этапа. */
function eloDeltas(cls: { id: string; pos: number; pre: number }[]) {
  const n = cls.length, out = new Map<string, number>();
  for (const a of cls) {
    if (n < 2) { out.set(a.id, 0); continue; }
    let sum = 0;
    for (const b of cls) if (b.id !== a.id) sum += (a.pos < b.pos ? 1 : a.pos > b.pos ? 0 : 0.5) - 1 / (1 + 10 ** ((b.pre - a.pre) / 400));
    out.set(a.id, Math.round((32 / (n - 1)) * sum));
  }
  return out;
}
const ptsFor = (tbl: number[] | undefined, st: string, pos: number | null) => (st === "finished" && pos && tbl?.[pos - 1]) || 0;
const sign = (n: number, d = 0) => `${n > 0 ? "+" : ""}${n.toFixed(d)}`;
const tone = (n: number) => (n > 0 ? "text-emerald-400" : n < 0 ? "text-red-400" : "text-white/40");

function Steps({ published }: { published: boolean }) {
  const items = ["Расставьте места", "Проверьте очки и рейтинг", "Опубликуйте"];
  return (
    <ol className="mb-6 grid gap-2 sm:grid-cols-3">
      {items.map((t, i) => (
        <li key={t} className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm ${published ? "border-emerald-500/30 bg-emerald-500/5" : "border-white/10 bg-white/[0.03]"}`}>
          <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-black ${published ? "bg-emerald-500 text-black" : "bg-red-600"}`}>{published ? "✓" : i + 1}</span>
          <span className="font-semibold">{t}</span>
        </li>
      ))}
    </ol>
  );
}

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
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <EventSelect events={list} value={ev.id} onChange={setPick} />
        <RaceTypeBadge type={ev.race_type} />
        {ev.status === "finished" && <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold uppercase text-emerald-300 ring-1 ring-emerald-400/40">Опубликовано</span>}
      </div>
      <Steps published={ev.status === "finished"} />
      {ev.race_type === "sprint"
        ? <SprintResults key={ev.id} ev={ev} season={se.data.season} onDone={se.reload} />
        : <CrewResults key={ev.id} ev={ev} season={se.data.season} onDone={se.reload} />}
    </>
  );
}

interface Row { pos: string; grid: string; status: string; laps: string; total: string; best: string; inc: string }
const emptyRow: Row = { pos: "", grid: "", status: "finished", laps: "", total: "", best: "", inc: "0" };

function SaveBar({ ev, busy, msg, onSave, tools }: { ev: RaceEvent; busy: boolean; msg: { ok: boolean; t: string } | null; onSave: (finish: boolean) => void; tools?: React.ReactNode }) {
  const done = ev.status === "finished";
  return (
    <div className="sticky bottom-0 z-10 -mx-2 mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#111113]/95 p-3 backdrop-blur">
      <button className={`${btn} px-6`} disabled={busy} onClick={() => {
        if (confirm(done ? "Обновить опубликованные результаты? Очки, Safety Rating и рейтинг пересчитаются, участники получат уведомление." : "Опубликовать результаты? Этап завершится, очки, Safety Rating и рейтинг начислятся автоматически, участники получат уведомление.")) onSave(true);
      }}>{busy ? "Сохраняю…" : done ? "Обновить результаты" : "Опубликовать результаты"}</button>
      <button className={btnGhost} disabled={busy} onClick={() => onSave(false)}>Черновик</button>
      {tools}
      {msg && <span className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</span>}
      <span className="ml-auto hidden text-xs text-white/40 xl:block">Время: м:сс.ммм или ч:мм:сс.ммм</span>
    </div>
  );
}

function SprintResults({ ev, season, onDone }: { ev: RaceEvent; season: Season | null; onDone: () => void }) {
  const [rows, setRows] = useState<Record<string, Row> | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const { data, error, reload } = useQuery(async () => {
    const [entries, results, quali] = await Promise.all([
      must(supabase.from("event_entries").select("profile_id, profiles!event_entries_profile_id_fkey(*)").eq("event_id", ev.id).eq("status", "confirmed")),
      must(supabase.from("results").select("*, profiles(*)").eq("event_id", ev.id)),
      must(supabase.from("qualifying").select("profile_id, position").eq("event_id", ev.id)),
    ]);
    const qpos = new Map((quali as { profile_id: string; position: number }[]).map((q) => [q.profile_id, q.position]));
    const people = new Map<string, Profile>();
    for (const e of entries as unknown as { profiles: Profile }[]) people.set(e.profiles.id, e.profiles);
    for (const r of results as (Result & { profiles: Profile })[]) people.set(r.profiles.id, r.profiles);
    const init: Record<string, Row> = {};
    for (const p of people.values()) init[p.id] = { ...emptyRow, grid: qpos.has(p.id) ? String(qpos.get(p.id)) : "" };
    for (const r of results as Result[]) init[r.profile_id] = {
      pos: r.finish_position ? String(r.finish_position) : "", grid: qpos.has(r.profile_id) ? String(qpos.get(r.profile_id)) : r.grid_position ? String(r.grid_position) : "", status: r.status,   // квалификация главнее сохранённого старта
      laps: r.laps != null ? String(r.laps) : "", total: showTime(r.total_time_ms), best: showTime(r.best_lap_ms), inc: String(r.incidents ?? 0),
    };
    setRows(init);
    // рейтинг до этапа: текущий минус уже начисленное за этот этап
    const saved = new Map((results as (Result & { rating_delta?: number })[]).map((r) => [r.profile_id, r.rating_delta ?? 0]));
    const pre = new Map([...people.values()].map((p) => [p.id, (p.rating ?? 1500) - (saved.get(p.id) ?? 0)]));
    return { people: [...people.values()], pre, points: new Map((results as Result[]).map((r) => [r.profile_id, Number(r.points)])) };
  }, [ev.id]);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data || !rows) return <Loading />;
  if (!data.people.length) return <Empty>Нет допущенных пилотов. Допустите участников во вкладке «Допуск на этап».</Empty>;

  const set = (id: string, k: keyof Row, v: string) => setRows((r) => ({ ...r!, [id]: { ...r![id], [k]: v } }));
  const sorted = [...data.people].sort((a, b) => (Number(rows[a.id].pos) || 999) - (Number(rows[b.id].pos) || 999));
  const elo = eloDeltas(sorted.filter((p) => rows[p.id].status === "finished" && Number(rows[p.id].pos)).map((p) => ({ id: p.id, pos: Number(rows[p.id].pos), pre: data.pre.get(p.id) ?? 1500 })));
  /** Переставить пилота на строку выше/ниже — места пересчитываются по порядку. */
  const move = (id: string, dir: -1 | 1) => {
    const order = sorted.filter((p) => rows[p.id].status === "finished").map((p) => p.id);
    const i = order.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    setRows((r) => { const n = { ...r! }; order.forEach((pid, k) => { n[pid] = { ...n[pid], pos: String(k + 1) }; }); return n; });
  };
  const autoNumber = () => setRows((r) => {
    const n = { ...r! }; let k = 1;
    for (const p of sorted) if (n[p.id].status === "finished") n[p.id] = { ...n[p.id], pos: String(k++) };
    return n;
  });
  const gridFromFinish = () => setRows((r) => { const n = { ...r! }; for (const p of sorted) if (!n[p.id].grid && n[p.id].pos) n[p.id] = { ...n[p.id], grid: n[p.id].pos }; return n; });
  const tools = <>
    <button className={btnGhost} onClick={autoNumber} title="Проставить места 1, 2, 3… сверху вниз всем финишировавшим">Места по порядку</button>
    <button className={btnGhost} onClick={gridFromFinish} title="Где старт не указан, взять его равным финишу">Старт = финиш</button>
  </>;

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
      if (finish) await rpc("publish_event_results_with_recap", { ev: ev.id, finish: true });
      else await rpc("recalc_event_points", { ev: ev.id });
      setMsg({ ok: true, t: finish ? `Готово: начислено ${payload.length} пилотам, уведомления отправлены` : "Черновик сохранён" });
      reload(); onDone();
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    setBusy(false);
  };

  return (
    <>
      <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead className="text-left text-[11px] uppercase text-white/40">
          <tr><th className="w-14" /><th className="py-2">Пилот</th><th className="w-16">Место</th><th className="w-16">Старт</th><th className="w-32">Статус</th><th className="w-16">Круги</th><th className="w-32">Время гонки</th><th className="w-28">Лучший круг</th><th className="w-16">Инц.</th><th className="w-14 text-right">Очки</th><th className="w-14 text-right">SR</th><th className="w-16 text-right">Рейт.</th></tr>
        </thead>
        <tbody>
          {sorted.map((p) => {
            const r = rows[p.id];
            return (
              <tr key={p.id} className={`border-t border-white/5 ${r.pos === "1" ? "bg-yellow-500/5" : ""}`}>
                <td className="pr-1 text-white/40">
                  <button className="px-1 hover:text-white disabled:opacity-20" disabled={r.status !== "finished"} onClick={() => move(p.id, -1)} aria-label="Выше">▲</button>
                  <button className="px-1 hover:text-white disabled:opacity-20" disabled={r.status !== "finished"} onClick={() => move(p.id, 1)} aria-label="Ниже">▼</button>
                </td>
                <td className="py-1.5 pr-3 font-semibold">#{p.race_number ?? "—"} {driverName(p)}</td>
                <td className="pr-2"><input className={cell} value={r.pos} disabled={r.status !== "finished"} onChange={(e) => set(p.id, "pos", e.target.value.replace(/\D/g, ""))} /></td>
                <td className="pr-2"><input className={cell} value={r.grid} onChange={(e) => set(p.id, "grid", e.target.value.replace(/\D/g, ""))} /></td>
                <td className="pr-2"><select className={cell} value={r.status} onChange={(e) => set(p.id, "status", e.target.value)}>{STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                <td className="pr-2"><input className={cell} value={r.laps} onChange={(e) => set(p.id, "laps", e.target.value.replace(/\D/g, ""))} /></td>
                <td className="pr-2"><input className={cell} placeholder="45:12.345" value={r.total} onChange={(e) => set(p.id, "total", e.target.value)} /></td>
                <td className="pr-2"><input className={cell} placeholder="1:58.123" value={r.best} onChange={(e) => set(p.id, "best", e.target.value)} /></td>
                <td className="pr-2"><input className={cell} value={r.inc} onChange={(e) => set(p.id, "inc", e.target.value.replace(/\D/g, ""))} /></td>
                {(() => {
                  const pos = r.status === "finished" && r.pos ? Number(r.pos) : null;
                  const pts = ptsFor(season?.points_table, r.status, pos), sr = srDelta(r.status, Number(r.inc) || 0), rt = elo.get(p.id) ?? 0;
                  const saved = data.points.get(p.id);
                  return <>
                    <td className="text-right font-bold" title={saved != null && saved !== pts ? `Сохранено: ${saved} (с учётом штрафов)` : undefined}>{pts}</td>
                    <td className={`text-right font-mono text-xs ${tone(sr)}`}>{sign(sr, 2)}</td>
                    <td className={`text-right font-mono text-xs ${tone(rt)}`}>{sign(rt)}</td>
                  </>;
                })()}
              </tr>
            );
          })}
        </tbody>
      </table></div>
      <p className="mt-2 text-xs text-white/40">Очки, SR и рейтинг — предпросмотр; начислятся при публикации. Очки получают машины, проехавшие не менее 90% кругов победителя; если у всех введены круги и время, порядок выстроится по ним с учётом штрафов. Решение стюардов делает финиш нечистым: вместо +0.15 будет +0.05.</p>
      <SaveBar ev={ev} busy={busy} msg={msg} onSave={save} tools={tools} />
    </>
  );
}

type CrewInfo = Crew & { teams: { name: string } };
interface CrewRow extends Row { drivers: Record<string, string> } // profile_id → минуты за рулём

function CrewResults({ ev, season, onDone }: { ev: RaceEvent; season: Season | null; onDone: () => void }) {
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
        // upsert, а не delete+insert: так сохраняются уже начисленные SR/рейтинг и не начисляются дважды
        const drv = Object.entries(r.drivers).map(([pid, min]) => ({ crew_result_id: saved.id, profile_id: pid, drive_time_ms: min ? Number(min) * 60000 : null }));
        if (drv.length) { const { error: e2 } = await supabase.from("crew_result_drivers").upsert(drv, { onConflict: "crew_result_id,profile_id" }); if (e2) throw new Error(e2.message); }
      }
      if (finish) await rpc("publish_event_results_with_recap", { ev: ev.id, finish: true });
      else await rpc("recalc_event_points", { ev: ev.id });
      setMsg({ ok: true, t: finish ? "Готово: очки начислены, уведомления отправлены" : "Черновик сохранён" });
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
                <span className="ml-auto text-sm">Очки: <b>{ptsFor(season?.points_table_endurance, r.status, r.status === "finished" && r.pos ? Number(r.pos) : null)}</b>{saved && <span className="ml-2 text-xs text-white/40">сохранено {Number(saved.points)}</span>}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 md:grid-cols-6 text-[11px] uppercase text-white/40">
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
