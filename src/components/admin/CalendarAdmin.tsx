"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import type { RaceEvent, RaceType, Season, Track } from "@/lib/types";
import { RACE_TYPE_LABEL } from "@/lib/types";
import { STATUS_LABEL, flag, fmtDateTime } from "@/lib/format";
import { countries } from "@/lib/countries";
import { must, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { RaceTypeBadge } from "@/components/panel/PanelShell";
import { Drawer, Field, btn, btnGhost, input, logAction } from "./common";

type Ev = RaceEvent & { tracks: Track | null };

/** Календарь: сезоны, трассы и этапы. Правит администратор. */
export function CalendarAdmin() {
  const [seasonPick, setSeasonPick] = useState<string | null>(null);
  const [editSeason, setEditSeason] = useState<Partial<Season> | null>(null);
  const [editEvent, setEditEvent] = useState<Partial<Ev> | null>(null);
  const [tracksOpen, setTracksOpen] = useState(false);

  const base = useQuery(async () => {
    const [seasons, tracks] = await Promise.all([
      must(supabase.from("seasons").select("*").order("starts_on", { ascending: false, nullsFirst: true })),
      must(supabase.from("tracks").select("*").order("name")),
    ]);
    return { seasons: seasons as Season[], tracks: tracks as Track[] };
  });
  const season = base.data?.seasons.find((s) => s.id === seasonPick) ?? base.data?.seasons.find((s) => s.is_active) ?? base.data?.seasons[0] ?? null;
  const events = useQuery(async () =>
    season ? must(supabase.from("events").select("*, tracks(*)").eq("season_id", season.id).order("round")) as Promise<Ev[]> : [] as Ev[], [season?.id]);

  if (base.error) return <Empty>Ошибка: {base.error}</Empty>;
  if (!base.data) return <Loading />;
  const { seasons, tracks } = base.data;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        {seasons.length > 0 && (
          <select className={`${input} w-64`} value={season?.id ?? ""} onChange={(e) => setSeasonPick(e.target.value)}>
            {seasons.map((s) => <option key={s.id} value={s.id}>{s.name}{s.is_active ? " · активный" : ""}</option>)}
          </select>
        )}
        {season && <button className={btnGhost} onClick={() => setEditSeason(season)}>Настройки сезона</button>}
        <button className={btnGhost} onClick={() => setEditSeason({ name: "", is_active: seasons.length === 0, points_table: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], points_table_endurance: [30, 24, 20, 16, 13, 11, 9, 7, 5, 3] })}>+ Сезон</button>
        <button className={btnGhost} onClick={() => setTracksOpen(true)}>Трассы · {tracks.length}</button>
        {season && (
          <button className={`${btn} ml-auto`} onClick={() => setEditEvent({
            season_id: season.id, round: (events.data?.at(-1)?.round ?? 0) + 1, race_type: "sprint", status: "scheduled",
            crew_min: 2, crew_max: 3, min_drive_pct: 25, max_entries: 30, title: "",
          })}>+ Этап</button>
        )}
      </div>

      {!season ? <Empty>Создайте первый сезон</Empty>
        : events.error ? <Empty>Ошибка: {events.error}</Empty>
        : !events.data ? <Loading />
        : events.data.length === 0 ? <Empty>В сезоне пока нет этапов</Empty> : (
          <div className="space-y-2">
            {events.data.map((e) => (
              <button key={e.id} onClick={() => setEditEvent(e)}
                className="flex w-full items-center gap-4 rounded-xl border border-white/10 p-4 text-left hover:border-white/25">
                <span className="w-10 text-2xl font-black italic text-white/40">R{e.round}</span>
                <RaceTypeBadge type={e.race_type} />
                <span className="font-bold uppercase">{e.title}</span>
                <span className="text-sm text-white/50">{flag(e.tracks?.country)} {e.tracks?.name ?? "трасса не указана"}</span>
                <span className="ml-auto text-sm text-white/50">{fmtDateTime(e.starts_at)}</span>
                <span className="w-32 text-right text-xs uppercase text-white/40">{STATUS_LABEL[e.status]}</span>
              </button>
            ))}
          </div>
        )}

      {editSeason && <SeasonEditor draft={editSeason} onClose={() => setEditSeason(null)} onSaved={(id) => { setEditSeason(null); if (id) setSeasonPick(id); base.reload(); }} />}
      {editEvent && <EventEditor draft={editEvent} tracks={tracks} onClose={() => setEditEvent(null)} onSaved={() => { setEditEvent(null); events.reload(); }} />}
      {tracksOpen && <TracksEditor tracks={tracks} onClose={() => setTracksOpen(false)} onChanged={base.reload} />}
    </>
  );
}

const parsePts = (s: string) => s.split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n) && n >= 0);

function SeasonEditor({ draft, onClose, onSaved }: { draft: Partial<Season>; onClose: () => void; onSaved: (id?: string) => void }) {
  const [f, setF] = useState({
    name: draft.name ?? "", is_active: !!draft.is_active, starts_on: draft.starts_on ?? "", ends_on: draft.ends_on ?? "",
    pts: (draft.points_table ?? []).join(", "), ptsE: (draft.points_table_endurance ?? []).join(", "),
  });
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    setErr(null);
    if (!f.name.trim()) return setErr("Укажите название сезона");
    const row = {
      name: f.name.trim(), is_active: f.is_active, starts_on: f.starts_on || null, ends_on: f.ends_on || null,
      points_table: parsePts(f.pts), points_table_endurance: parsePts(f.ptsE),
    };
    // активным может быть только один сезон
    if (row.is_active) await supabase.from("seasons").update({ is_active: false }).neq("id", draft.id ?? "00000000-0000-0000-0000-000000000000");
    const res = draft.id
      ? await supabase.from("seasons").update(row).eq("id", draft.id).select().single()
      : await supabase.from("seasons").insert(row).select().single();
    if (res.error) return setErr(res.error.message);
    await logAction(draft.id ? "season.update" : "season.create", res.data.id, row);
    onSaved(res.data.id);
  };
  const remove = async () => {
    if (!draft.id || !confirm(`Удалить сезон «${draft.name}» вместе со всеми этапами и результатами?`)) return;
    const { error } = await supabase.from("seasons").delete().eq("id", draft.id);
    if (error) return setErr(error.message);
    await logAction("season.delete", draft.id, { name: draft.name });
    onSaved();
  };

  return (
    <Drawer title={draft.id ? draft.name ?? "Сезон" : "Новый сезон"} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Название"><input className={input} placeholder="Сезон 1 · 2027" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Начало"><input type="date" className={input} value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value })} /></Field>
          <Field label="Конец"><input type="date" className={input} value={f.ends_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-red-600" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Активный сезон (показывается на сайте по умолчанию)</label>
        <Field label="Очки за спринт, с 1-го места"><input className={input} value={f.pts} onChange={(e) => setF({ ...f, pts: e.target.value })} /></Field>
        <Field label="Очки за выносливость, с 1-го места"><input className={input} value={f.ptsE} onChange={(e) => setF({ ...f, ptsE: e.target.value })} /></Field>
        {err && <p className="text-sm text-red-400">{err}</p>}
        <div className="flex gap-3">
          <button className={btn} onClick={save}>Сохранить</button>
          <button className={btnGhost} onClick={onClose}>Отмена</button>
          {draft.id && <button className="ml-auto text-sm text-red-500 hover:underline" onClick={remove}>Удалить</button>}
        </div>
      </div>
    </Drawer>
  );
}

// datetime-local ↔ ISO в часовом поясе браузера
const toLocal = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function EventEditor({ draft, tracks, onClose, onSaved }: { draft: Partial<Ev>; tracks: Track[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    title: draft.title ?? "", round: String(draft.round ?? 1), track_id: draft.track_id ?? "", starts_at: toLocal(draft.starts_at),
    race_type: (draft.race_type ?? "sprint") as RaceType, format: draft.format ?? "", max_entries: String(draft.max_entries ?? ""),
    server_link: draft.server_link ?? "", stream_url: draft.stream_url ?? "", status: draft.status ?? "scheduled",
    crew_min: String(draft.crew_min ?? 2), crew_max: String(draft.crew_max ?? 3), min_drive_pct: String(draft.min_drive_pct ?? 25),
    duration_h: draft.duration_min ? String(draft.duration_min / 60) : "",
  });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const endurance = f.race_type === "endurance";

  const save = async () => {
    setErr(null);
    if (!f.title.trim()) return setErr("Укажите название этапа");
    if (!f.starts_at) return setErr("Укажите дату и время старта");
    if (endurance && Number(f.crew_min) > Number(f.crew_max)) return setErr("Минимум пилотов в экипаже больше максимума");
    const row = {
      season_id: draft.season_id, title: f.title.trim(), round: Number(f.round), track_id: f.track_id || null,
      starts_at: new Date(f.starts_at).toISOString(), race_type: f.race_type, format: f.format || null,
      max_entries: f.max_entries ? Number(f.max_entries) : null, server_link: f.server_link || null, stream_url: f.stream_url || null, status: f.status,
      crew_min: Number(f.crew_min), crew_max: Number(f.crew_max), min_drive_pct: Number(f.min_drive_pct),
      duration_min: f.duration_h ? Math.round(Number(f.duration_h) * 60) : null,
    };
    const res = draft.id
      ? await supabase.from("events").update(row).eq("id", draft.id).select().single()
      : await supabase.from("events").insert(row).select().single();
    if (res.error) return setErr(res.error.code === "23505" ? "Этап с таким номером в сезоне уже есть" : res.error.message);
    await logAction(draft.id ? "event.update" : "event.create", res.data.id, row);
    onSaved();
  };
  const remove = async () => {
    if (!draft.id || !confirm(`Удалить этап «${draft.title}» вместе с заявками и результатами?`)) return;
    const { error } = await supabase.from("events").delete().eq("id", draft.id);
    if (error) return setErr(error.message);
    await logAction("event.delete", draft.id, { title: draft.title });
    onSaved();
  };

  return (
    <Drawer title={draft.id ? `R${draft.round} · ${draft.title}` : "Новый этап"} onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {(["sprint", "endurance"] as RaceType[]).map((t) => (
            <button key={t} onClick={() => set("race_type", t)}
              className={`rounded-lg border px-4 py-3 text-sm font-bold uppercase ${f.race_type === t ? (t === "endurance" ? "border-sky-400 bg-sky-500/15 text-sky-200" : "border-red-500 bg-red-600/15 text-red-300") : "border-white/10 text-white/50 hover:border-white/25"}`}>
              {RACE_TYPE_LABEL[t]}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[6rem_1fr] gap-3">
          <Field label="Этап №"><input className={input} value={f.round} onChange={(e) => set("round", e.target.value.replace(/\D/g, ""))} /></Field>
          <Field label="Название"><input className={input} placeholder="Гран-при Монцы" value={f.title} onChange={(e) => set("title", e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Трасса">
            <select className={input} value={f.track_id} onChange={(e) => set("track_id", e.target.value)}>
              <option value="">Не указана</option>
              {tracks.map((t) => <option key={t.id} value={t.id}>{flag(t.country)} {t.name}</option>)}
            </select>
          </Field>
          <Field label="Старт (ваше время)"><input type="datetime-local" className={input} value={f.starts_at} onChange={(e) => set("starts_at", e.target.value)} /></Field>
        </div>
        <Field label="Формат"><input className={input} placeholder="Практика 20' / Квалификация 15' / Гонка 60'" value={f.format} onChange={(e) => set("format", e.target.value)} /></Field>
        {endurance && (
          <div className="grid grid-cols-4 gap-3 rounded-lg border border-sky-400/30 bg-sky-500/5 p-3">
            <Field label="Длительность, ч"><input className={input} value={f.duration_h} onChange={(e) => set("duration_h", e.target.value.replace(/[^\d.]/g, ""))} /></Field>
            <Field label="Пилотов от"><input className={input} value={f.crew_min} onChange={(e) => set("crew_min", e.target.value.replace(/\D/g, ""))} /></Field>
            <Field label="до"><input className={input} value={f.crew_max} onChange={(e) => set("crew_max", e.target.value.replace(/\D/g, ""))} /></Field>
            <Field label="Норма за рулём, %"><input className={input} value={f.min_drive_pct} onChange={(e) => set("min_drive_pct", e.target.value.replace(/\D/g, ""))} /></Field>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={endurance ? "Мест (пилотов)" : "Мест"}><input className={input} value={f.max_entries} onChange={(e) => set("max_entries", e.target.value.replace(/\D/g, ""))} /></Field>
          <Field label="Статус">
            <select className={input} value={f.status} onChange={(e) => set("status", e.target.value)}>
              {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Ссылка на сервер Roblox (видят только допущенные)"><input className={input} placeholder="https://www.roblox.com/…" value={f.server_link} onChange={(e) => set("server_link", e.target.value)} /></Field>
        <Field label="Трансляция (YouTube или Twitch)"><input className={input} placeholder="https://youtube.com/watch?v=… или https://twitch.tv/канал" value={f.stream_url} onChange={(e) => set("stream_url", e.target.value)} /></Field>
        {err && <p className="text-sm text-red-400">{err}</p>}
        <div className="flex gap-3">
          <button className={btn} onClick={save}>Сохранить</button>
          <button className={btnGhost} onClick={onClose}>Отмена</button>
          {draft.id && <button className="ml-auto text-sm text-red-500 hover:underline" onClick={remove}>Удалить</button>}
        </div>
      </div>
    </Drawer>
  );
}

function TracksEditor({ tracks, onClose, onChanged }: { tracks: Track[]; onClose: () => void; onChanged: () => void }) {
  const [f, setF] = useState({ id: "", name: "", country: "", length_km: "", image_url: "" });
  const [err, setErr] = useState<string | null>(null);
  const edit = (t: Track) => setF({ id: t.id, name: t.name, country: t.country ?? "", length_km: t.length_km ? String(t.length_km) : "", image_url: t.image_url ?? "" });

  const save = async () => {
    setErr(null);
    if (!f.name.trim()) return setErr("Укажите название трассы");
    const row = { name: f.name.trim(), country: f.country || null, length_km: f.length_km ? Number(f.length_km) : null, image_url: f.image_url || null };
    const { error } = f.id ? await supabase.from("tracks").update(row).eq("id", f.id) : await supabase.from("tracks").insert(row);
    if (error) return setErr(error.message);
    setF({ id: "", name: "", country: "", length_km: "", image_url: "" }); onChanged();
  };
  const remove = async (t: Track) => {
    if (!confirm(`Удалить трассу «${t.name}»? У этапов она станет «не указана».`)) return;
    const { error } = await supabase.from("tracks").delete().eq("id", t.id);
    if (error) return setErr(error.message);
    onChanged();
  };

  return (
    <Drawer title="Трассы" onClose={onClose}>
      <div className="mb-6 space-y-1">
        {tracks.length === 0 && <p className="text-sm text-white/40">Трасс пока нет</p>}
        {tracks.map((t) => (
          <div key={t.id} className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-white/5">
            <span>{flag(t.country)}</span><span className="font-semibold">{t.name}</span>
            {t.length_km && <span className="text-xs text-white/40">{t.length_km} км</span>}
            <span className="ml-auto flex gap-3 text-xs">
              <button className="text-white/60 hover:text-white" onClick={() => edit(t)}>Изменить</button>
              <button className="text-red-500 hover:underline" onClick={() => remove(t)}>Удалить</button>
            </span>
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded-xl border border-white/10 p-4">
        <div className="text-sm font-bold uppercase text-white/60">{f.id ? "Изменить трассу" : "Новая трасса"}</div>
        <Field label="Название"><input className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Страна">
            <select className={input} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })}>
              <option value="">—</option>
              {countries().map((c) => <option key={c.code} value={c.code}>{flag(c.code)} {c.name}</option>)}
            </select>
          </Field>
          <Field label="Длина, км"><input className={input} value={f.length_km} onChange={(e) => setF({ ...f, length_km: e.target.value.replace(/[^\d.]/g, "") })} /></Field>
        </div>
        <Field label="Картинка (ссылка)"><input className={input} value={f.image_url} onChange={(e) => setF({ ...f, image_url: e.target.value })} /></Field>
        {err && <p className="text-sm text-red-400">{err}</p>}
        <div className="flex gap-3">
          <button className={btn} onClick={save}>{f.id ? "Сохранить" : "Добавить"}</button>
          {f.id && <button className={btnGhost} onClick={() => setF({ id: "", name: "", country: "", length_km: "", image_url: "" })}>Отмена</button>}
        </div>
      </div>
    </Drawer>
  );
}
