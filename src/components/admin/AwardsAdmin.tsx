"use client";

import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import { driverName } from "@/lib/name";
import type { Season } from "@/lib/types";
import type { Award, ProfileAward } from "@/lib/awards";
import { must, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { Field, btn, input } from "./common";

/** Сезонные титулы и особые награды выдаёт админ; достижения выдаются сами. */
export function AwardsAdmin() {
  const { data, error, reload } = useQuery(async () => {
    const [awards, given, profiles, seasons] = await Promise.all([
      must(supabase.from("awards").select("*").order("sort")),
      must(supabase.from("profile_awards").select("*, seasons(name)").order("awarded_at", { ascending: false }).limit(200)),
      must(supabase.from("profiles").select("*").eq("onboarded", true).order("display_name")),
      must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })),
    ]);
    return { awards: awards as Award[], given: given as ProfileAward[], profiles: profiles as Profile[], seasons: seasons as Season[] };
  });
  const [f, setF] = useState({ code: "", profile: "", season: "", note: "" });
  const [err, setErr] = useState<string | null>(null);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;
  const manual = data.awards.filter((a) => a.manual);
  const code = f.code || manual[0]?.code || "";
  const season = f.season || data.seasons.find((s) => s.is_active)?.id || "";
  const byCode = new Map(data.awards.map((a) => [a.code, a]));
  const prof = new Map(data.profiles.map((p) => [p.id, p]));

  const give = async () => {
    setErr(null);
    const { error } = await supabase.from("profile_awards").insert({ award_code: code, profile_id: f.profile, season_id: season || null, note: f.note || null });
    if (error) setErr(error.code === "23505" ? (error.message.includes("one_per_season") ? "Этот титул в выбранном сезоне уже вручён — сначала заберите его у прежнего владельца" : "У пилота уже есть эта награда за этот сезон") : error.message);
    else { setF({ ...f, profile: "", note: "" }); reload(); }
  };
  const revoke = async (id: number) => {
    if (!confirm("Забрать награду?")) return;
    await supabase.from("profile_awards").delete().eq("id", id); reload();
  };

  return (
    <div className="max-w-4xl">
      <p className="mb-6 text-sm text-white/55">Достижения (победы, подиумы, поулы, хет-трик…) выдаются автоматически после публикации результатов. Здесь — титулы сезона и особые награды. Чемпион, вице-чемпион, призёр и новичок года вручаются один раз за сезон. Пилот получит уведомление, а титул будет торжественно объявлен в Discord-канале объявлений.</p>
      <div className="mb-8 grid gap-3 rounded-2xl border border-white/10 p-4 sm:grid-cols-2">
        <Field label="Награда">
          <select className={input} value={code} onChange={(e) => setF({ ...f, code: e.target.value })}>
            {manual.map((a) => <option key={a.code} value={a.code}>{a.icon} {a.title}</option>)}
          </select>
        </Field>
        <Field label="Пилот">
          <select className={input} value={f.profile} onChange={(e) => setF({ ...f, profile: e.target.value })}>
            <option value="">— выберите —</option>
            {data.profiles.map((p) => <option key={p.id} value={p.id}>{driverName(p)} (@{p.username})</option>)}
          </select>
        </Field>
        <Field label="Сезон">
          <select className={input} value={season} onChange={(e) => setF({ ...f, season: e.target.value })}>
            <option value="">Без сезона</option>
            {data.seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Комментарий (необязательно)"><input className={input} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="напр. «За обгон в последнем круге Monza»" /></Field>
        <div className="sm:col-span-2">
          <button className={btn} disabled={!code || !f.profile} onClick={give}>Вручить</button>
          {err && <span className="ml-3 text-sm text-red-400">{err}</span>}
        </div>
      </div>
      <h3 className="mb-3 font-black uppercase">Последние награды</h3>
      {data.given.length === 0 ? <Empty>Наград ещё нет</Empty> : (
        <div className="divide-y divide-white/5 rounded-2xl border border-white/10">
          {data.given.map((g) => {
            const a = byCode.get(g.award_code); const p = prof.get(g.profile_id);
            return (
              <div key={g.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="text-xl">{a?.icon}</span>
                <span className="min-w-0 flex-1"><b>{a?.title}</b> — {p ? driverName(p) : "пилот"}{g.seasons?.name && <span className="text-white/45"> · {g.seasons.name}</span>}</span>
                <span className="text-xs text-white/40">{a?.manual ? "лига" : "авто"}</span>
                <button onClick={() => revoke(g.id)} className="text-xs text-red-500 hover:underline">Забрать</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
