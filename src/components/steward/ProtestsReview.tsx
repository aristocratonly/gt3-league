"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { Penalty, Protest, RaceEvent } from "@/lib/types";
import { PENALTY_LABEL } from "@/lib/types";
import { driverName } from "@/lib/name";
import { fmtDate } from "@/lib/format";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { Field, btn, btnGhost, input, logAction } from "@/components/admin/common";

type P = Protest & { events: RaceEvent; author: Profile; accused: Profile | null };
const STATUS_RU = { open: "Новый", reviewing: "На рассмотрении", accepted: "Удовлетворён", rejected: "Отклонён" } as const;

export function ProtestsReview() {
  const [showClosed, setShowClosed] = useState(false);
  const { data, error, reload } = useQuery(async () => {
    let q = supabase.from("protests").select("*, events(*), author:profiles!protests_author_id_fkey(*), accused:profiles!protests_accused_id_fkey(*)").order("created_at", { ascending: false }).limit(100);
    q = showClosed ? q.in("status", ["accepted", "rejected"]) : q.in("status", ["open", "reviewing"]);
    return must(q) as unknown as Promise<P[]>;
  }, [showClosed]);

  return (
    <>
      <div className="mb-6 flex gap-1 rounded-lg bg-white/5 p-1 w-fit">
        {[false, true].map((c) => (
          <button key={String(c)} onClick={() => setShowClosed(c)} className={`rounded px-3 py-1 text-xs font-bold uppercase ${showClosed === c ? "bg-white text-black" : "text-white/60"}`}>{c ? "Решённые" : "Открытые"}</button>
        ))}
      </div>
      {error ? <Empty>Ошибка: {error}</Empty> : !data ? <Loading /> : data.length === 0 ? <Empty>{showClosed ? "Решённых протестов нет" : "Открытых протестов нет"}</Empty> : (
        <div className="space-y-3">{data.map((p) => <ProtestCard key={p.id} p={p} onChange={reload} />)}</div>
      )}
    </>
  );
}

/** Категория эпизода для Safety Rating (JC, раздел 3): одна на эпизод. */
const SR_CATEGORIES: [string, string][] = [
  ["none", "Без снижения SR"], ["minor", "Незначительное нарушение · −0.05"], ["own_error", "Сход по своей ошибке · −0.05"],
  ["collision", "Виновное столкновение · −0.15"], ["serious", "Серьёзная авария · −0.30"], ["ramming", "Намеренный таран · −1.00"],
];
const srDefault = (kind: string) => (["warning", "time", "points"].includes(kind) ? "minor" : kind === "dsq" ? "serious" : "none");
const RECALC = ["points", "dsq", "time"];

function SrCategory({ kind, value, onChange }: { kind: string; value: string; onChange: (v: string) => void }) {
  if (!kind || kind === "sr") return null;
  return (
    <Field label="Категория SR">
      <select className={`${input} w-64`} value={value} onChange={(e) => onChange(e.target.value)}>
        {SR_CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    </Field>
  );
}

function ProtestCard({ p, onChange }: { p: P; onChange: () => void }) {
  const [decision, setDecision] = useState(p.decision ?? "");
  const [pen, setPen] = useState({ kind: "", value: "", sr: "none" });
  const [err, setErr] = useState<string | null>(null);
  const closed = p.status === "accepted" || p.status === "rejected";

  const take = async () => {
    const { error } = await supabase.from("protests").update({ status: "reviewing" }).eq("id", p.id);
    if (error) setErr(error.message); else onChange();
  };
  const decide = async (status: "accepted" | "rejected") => {
    setErr(null);
    if (!decision.trim()) return setErr("Опишите решение — его увидят пилоты");
    if (status === "accepted" && pen.kind && !p.accused_id) return setErr("В протесте не указан нарушитель — штраф выдайте во вкладке «Штрафы»");
    const { error } = await supabase.from("protests").update({ status, decision: decision.trim() }).eq("id", p.id);
    if (error) return setErr(error.message);
    if (status === "accepted" && pen.kind && p.accused_id) {
      const { error: e2 } = await supabase.from("penalties").insert({
        event_id: p.event_id, profile_id: p.accused_id, protest_id: p.id, kind: pen.kind,
        value: pen.value ? Number(pen.value) : null, reason: decision.trim(), sr_category: pen.kind === "sr" ? null : pen.sr,
      });
      if (e2) return setErr(e2.message);
      if (RECALC.includes(pen.kind)) await rpc("recalc_event_points", { ev: p.event_id }).catch(() => {});
    }
    await logAction(`protest.${status}`, String(p.id), { decision, penalty: pen.kind || null });
    onChange();
  };

  return (
    <div className="rounded-xl border border-white/10 p-5">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="rounded bg-white/10 px-2 py-0.5 text-xs font-bold uppercase">{STATUS_RU[p.status]}</span>
        <Link href={`/events/view/?id=${p.event_id}`} className="font-bold hover:text-red-500">R{p.events.round} · {p.events.title}</Link>
        <span className="text-white/50">{driverName(p.author)} → {p.accused ? driverName(p.accused) : "нарушитель не указан"}</span>
        {(p.lap || p.race_time) && <span className="text-white/40">{p.lap ? `круг ${p.lap}` : ""}{p.lap && p.race_time ? ", " : ""}{p.race_time ?? ""}</span>}
        <span className="ml-auto text-xs text-white/40">{fmtDate(p.created_at)}</span>
      </div>
      <p className="mt-3 whitespace-pre-line text-sm text-white/80">{p.description}</p>
      {p.video_url && <a href={p.video_url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm text-red-400 underline">Видео</a>}
      {closed ? (
        <p className="mt-3 rounded-lg bg-white/5 p-3 text-sm"><b>Решение:</b> {p.decision}</p>
      ) : p.status === "open" ? (
        <button className={`${btnGhost} mt-4`} onClick={take}>Взять в работу</button>
      ) : (
        <div className="mt-4 space-y-3">
          <Field label="Решение стюардов"><textarea className={`${input} min-h-20`} value={decision} onChange={(e) => setDecision(e.target.value)} /></Field>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Штраф (если протест удовлетворён)">
              <select className={`${input} w-56`} value={pen.kind} onChange={(e) => setPen({ ...pen, kind: e.target.value, sr: srDefault(e.target.value) })}>
                <option value="">Без штрафа</option>
                {Object.entries(PENALTY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Field>
            {["time", "points", "sr", "fine"].includes(pen.kind) && <Field label="Значение"><input className={`${input} w-24`} value={pen.value} onChange={(e) => setPen({ ...pen, value: e.target.value.replace(/[^\d.]/g, "") })} /></Field>}
            <SrCategory kind={pen.kind} value={pen.sr} onChange={(v) => setPen({ ...pen, sr: v })} />
            <button className={btn} onClick={() => decide("accepted")}>Удовлетворить</button>
            <button className={btnGhost} onClick={() => decide("rejected")}>Отклонить</button>
          </div>
        </div>
      )}
      {err && <p className="mt-2 text-sm text-red-400">{err}</p>}
    </div>
  );
}

type Pen = Penalty & { events: RaceEvent; profiles: Profile };

export function PenaltiesList() {
  const { data, error, reload } = useQuery(async () => {
    const [pens, events, people] = await Promise.all([
      must(supabase.from("penalties").select("*, events(*), profiles!penalties_profile_id_fkey(*)").order("created_at", { ascending: false }).limit(100)),
      must(supabase.from("events").select("*").order("starts_at", { ascending: false }).limit(50)),
      must(supabase.from("profiles").select("id, username, display_name, first_name, last_name, race_number").eq("onboarded", true).order("display_name")),
    ]);
    return { pens: pens as unknown as Pen[], events: events as RaceEvent[], people: people as Profile[] };
  });
  const [f, setF] = useState({ event_id: "", profile_id: "", kind: "warning", value: "", reason: "", sr: "minor" });
  const [err, setErr] = useState<string | null>(null);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;

  const issue = async () => {
    setErr(null);
    if (!f.event_id || !f.profile_id || !f.reason.trim()) return setErr("Выберите этап, пилота и укажите причину");
    if (f.kind === "ban" && !confirm("Бан закроет пилоту доступ к лиге. Продолжить?")) return;
    const { error } = await supabase.from("penalties").insert({ event_id: f.event_id, profile_id: f.profile_id, kind: f.kind, value: f.value ? Number(f.value) : null, reason: f.reason.trim(), sr_category: f.kind === "sr" ? null : f.sr });
    if (error) return setErr(error.message);
    if (RECALC.includes(f.kind)) await rpc("recalc_event_points", { ev: f.event_id }).catch(() => {});
    await logAction("penalty.issue", f.profile_id, f);
    setF({ ...f, profile_id: "", value: "", reason: "" }); reload();
  };

  return (
    <>
      <div className="mb-8 space-y-3 rounded-xl border border-white/10 p-5">
        <div className="text-sm font-bold uppercase text-white/60">Выдать штраф</div>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Этап"><select className={input} value={f.event_id} onChange={(e) => setF({ ...f, event_id: e.target.value })}>
            <option value="">—</option>{data.events.map((e) => <option key={e.id} value={e.id}>R{e.round} · {e.title} · {fmtDate(e.starts_at)}</option>)}
          </select></Field>
          <Field label="Пилот"><select className={input} value={f.profile_id} onChange={(e) => setF({ ...f, profile_id: e.target.value })}>
            <option value="">—</option>{data.people.map((p) => <option key={p.id} value={p.id}>{driverName(p)} #{p.race_number ?? "—"}</option>)}
          </select></Field>
        </div>
        <div className="grid gap-3 md:grid-cols-[14rem_8rem_1fr]">
          <Field label="Вид"><select className={input} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value, sr: srDefault(e.target.value) })}>
            {Object.entries(PENALTY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></Field>
          <Field label="Значение"><input className={input} disabled={!["time", "points", "sr", "fine"].includes(f.kind)} value={f.value} onChange={(e) => setF({ ...f, value: e.target.value.replace(/[^\d.]/g, "") })} /></Field>
          <Field label="Причина"><input className={input} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
        </div>
        <SrCategory kind={f.kind} value={f.sr} onChange={(v) => setF({ ...f, sr: v })} />
        {err && <p className="text-sm text-red-400">{err}</p>}
        <button className={btn} onClick={issue}>Выдать</button>
        <p className="text-xs text-white/40">Штраф применяется сразу: время добавляется к гонке, очки и Safety Rating списываются, дисквалификация обнуляет результат. Штраф временем сам перестроит порядок, если у всех введены круги и время. За один эпизод SR снижается по одной категории. Чтобы пересчитались рейтинг и призовые, опубликуйте результаты этапа ещё раз.</p>
      </div>
      {data.pens.length === 0 ? <Empty>Штрафов пока нет</Empty> : (
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-white/40"><tr><th className="py-2">Дата</th><th>Этап</th><th>Пилот</th><th>Штраф</th><th>Причина</th></tr></thead>
          <tbody>
            {data.pens.map((p) => (
              <tr key={p.id} className="border-t border-white/5">
                <td className="py-2 text-white/50">{fmtDate(p.created_at)}</td>
                <td>R{p.events.round} · {p.events.title}</td>
                <td>{driverName(p.profiles)}</td>
                <td className="font-semibold">{PENALTY_LABEL[p.kind] ?? p.kind}{p.value != null ? ` · ${p.value}` : ""}</td>
                <td className="text-white/60">{p.reason}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </>
  );
}
