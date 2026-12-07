"use client";

import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { Protest, RaceEvent } from "@/lib/types";
import { driverName } from "@/lib/name";
import { must, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { Field, btn, btnGhost, input } from "@/components/admin/common";

type P = Protest & { author: Profile; accused: Profile | null };
const STATUS_RU = { open: "подан", reviewing: "на рассмотрении", accepted: "удовлетворён", rejected: "отклонён" } as const;

/** Протесты этапа: решения видят все, подать может участник завершённого этапа. */
export function ProtestBlock({ ev }: { ev: RaceEvent }) {
  const { profile } = useAuth();
  const [open, setOpen] = useState(false);
  const { data, reload } = useQuery(async () => {
    const [protests, mine, sprint, crew] = await Promise.all([
      must(supabase.from("protests").select("*, author:profiles!protests_author_id_fkey(*), accused:profiles!protests_accused_id_fkey(*)").eq("event_id", ev.id).order("created_at")),
      profile ? must(supabase.from("results").select("profile_id").eq("event_id", ev.id).eq("profile_id", profile.id)) : [],
      must(supabase.from("results").select("profiles(*)").eq("event_id", ev.id)),
      must(supabase.from("crew_results").select("crew_result_drivers(profiles(*))").eq("event_id", ev.id)),
    ]);
    const people = new Map<string, Profile>();
    for (const r of sprint as unknown as { profiles: Profile }[]) people.set(r.profiles.id, r.profiles);
    for (const c of crew as unknown as { crew_result_drivers: { profiles: Profile }[] }[]) for (const d of c.crew_result_drivers) people.set(d.profiles.id, d.profiles);
    const participant = !!profile && ((mine as unknown[]).length > 0 || people.has(profile.id));
    return { protests: protests as unknown as P[], people: [...people.values()], participant };
  }, [ev.id, profile?.id]);

  if (!data || ev.status !== "finished") return null;
  const { protests, people, participant } = data;
  if (!protests.length && !participant) return null;

  return (
    <section className="mt-14">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-2xl font-black italic uppercase">Протесты</h2>
        {participant && !open && <button className={btnGhost} onClick={() => setOpen(true)}>Подать протест</button>}
      </div>
      {open && <Form ev={ev} people={people.filter((p) => p.id !== profile?.id)} onClose={() => setOpen(false)} onSent={() => { setOpen(false); reload(); }} />}
      {protests.length === 0 ? <p className="text-white/40">Протестов по этапу нет</p> : (
        <div className="space-y-2">
          {protests.map((p) => (
            <div key={p.id} className="rounded-lg border border-white/10 p-4 text-sm">
              <div className="flex flex-wrap gap-3">
                <span className="font-bold">{driverName(p.author)} → {p.accused ? driverName(p.accused) : "без указания нарушителя"}</span>
                <span className="text-white/50">{STATUS_RU[p.status]}</span>
              </div>
              <p className="mt-1 text-white/70">{p.description}</p>
              {p.decision && <p className="mt-2 text-white/90"><b>Решение стюардов:</b> {p.decision}</p>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Form({ ev, people, onClose, onSent }: { ev: RaceEvent; people: Profile[]; onClose: () => void; onSent: () => void }) {
  const { profile } = useAuth();
  const [f, setF] = useState({ accused_id: "", lap: "", race_time: "", description: "", video_url: "" });
  const [err, setErr] = useState<string | null>(null);
  const send = async () => {
    setErr(null);
    if (f.description.trim().length < 20) return setErr("Опишите инцидент подробнее: что произошло и где");
    const { error } = await supabase.from("protests").insert({
      event_id: ev.id, author_id: profile!.id, accused_id: f.accused_id || null, lap: f.lap ? Number(f.lap) : null,
      race_time: f.race_time || null, description: f.description.trim(), video_url: f.video_url || null,
    });
    if (error) return setErr(error.message.includes("row-level") ? "Протест может подать только участник этапа" : error.message);
    onSent();
  };
  return (
    <div className="mb-6 space-y-3 rounded-xl border border-white/10 p-5">
      <div className="grid gap-3 md:grid-cols-[1fr_6rem_8rem]">
        <Field label="Нарушитель"><select className={input} value={f.accused_id} onChange={(e) => setF({ ...f, accused_id: e.target.value })}>
          <option value="">Не указан</option>{people.map((p) => <option key={p.id} value={p.id}>{driverName(p)} #{p.race_number ?? "—"}</option>)}
        </select></Field>
        <Field label="Круг"><input className={input} value={f.lap} onChange={(e) => setF({ ...f, lap: e.target.value.replace(/\D/g, "") })} /></Field>
        <Field label="Время в гонке"><input className={input} placeholder="23:41" value={f.race_time} onChange={(e) => setF({ ...f, race_time: e.target.value })} /></Field>
      </div>
      <Field label="Что произошло"><textarea className={`${input} min-h-24`} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      <Field label="Ссылка на видео"><input className={input} placeholder="https://…" value={f.video_url} onChange={(e) => setF({ ...f, video_url: e.target.value })} /></Field>
      {err && <p className="text-sm text-red-400">{err}</p>}
      <div className="flex gap-3"><button className={btn} onClick={send}>Отправить стюардам</button><button className={btnGhost} onClick={onClose}>Отмена</button></div>
    </div>
  );
}
