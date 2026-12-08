"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Season } from "@/lib/types";
import type { TransferWindow } from "@/lib/transfers";
import { must, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { TransferBanner } from "@/components/TransferBanner";
import { Field, btn, input } from "./common";

const toLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function TransfersAdmin() {
  const { data, error, reload } = useQuery(async () => {
    const [seasons, windows] = await Promise.all([
      must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })),
      must(supabase.from("transfer_windows").select("*").order("opens_at")),
    ]);
    return { seasons: seasons as Season[], windows: windows as TransferWindow[] };
  });
  const [f, setF] = useState(() => ({ title: "Трансферное окно", opens: toLocal(new Date()), closes: toLocal(new Date(Date.now() + 7 * 864e5)), season: "" }));
  const [now] = useState(() => Date.now());
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;
  const season = f.season || data.seasons.find((s) => s.is_active)?.id || data.seasons[0]?.id || "";

  const add = async () => {
    setErr(null);
    const { error } = await supabase.from("transfer_windows").insert({
      season_id: season, title: f.title, opens_at: new Date(f.opens).toISOString(), closes_at: new Date(f.closes).toISOString(),
    });
    if (error) setErr(error.message); else { reload(); setTick((t) => t + 1); }
  };
  const del = async (id: string) => {
    if (!confirm("Удалить окно?")) return;
    await supabase.from("transfer_windows").delete().eq("id", id); reload(); setTick((t) => t + 1);
  };
  const closeNow = async (id: string) => {
    await supabase.from("transfer_windows").update({ closes_at: new Date().toISOString() }).eq("id", id); reload(); setTick((t) => t + 1);
  };

  return (
    <div className="max-w-3xl">
      <TransferBanner key={tick} />
      <p className="mb-6 text-sm text-white/55">
        До первой гонки сезона рынок открыт сам. После неё пилоты, уже стартовавшие в сезоне, переходят только в окна ниже.
        Новички — в любое время. Админ может подписывать контракты всегда. Анонс, открытие и закрытие окна сами публикуются в Discord-канал трансферов.
      </p>
      <div className="mb-8 grid gap-3 rounded-2xl border border-white/10 p-4 sm:grid-cols-2">
        <Field label="Название"><input className={input} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Сезон">
          <select className={input} value={season} onChange={(e) => setF({ ...f, season: e.target.value })}>
            {data.seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Открывается"><input type="datetime-local" className={input} value={f.opens} onChange={(e) => setF({ ...f, opens: e.target.value })} /></Field>
        <Field label="Закрывается"><input type="datetime-local" className={input} value={f.closes} onChange={(e) => setF({ ...f, closes: e.target.value })} /></Field>
        <div className="sm:col-span-2">
          <button className={btn} disabled={!season} onClick={add}>+ Добавить окно</button>
          {err && <span className="ml-3 text-sm text-red-400">{err}</span>}
        </div>
      </div>
      {data.windows.length === 0 ? <Empty>Окон пока нет</Empty> : (
        <div className="space-y-2">
          {data.windows.map((w) => {
            const live = now >= +new Date(w.opens_at) && now <= +new Date(w.closes_at);
            return (
              <div key={w.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 p-3">
                <div className="min-w-0 flex-1">
                  <div className="font-bold">{w.title} {live && <span className="text-xs text-emerald-400">· открыто</span>}</div>
                  <div className="text-xs text-white/50">
                    {data.seasons.find((s) => s.id === w.season_id)?.name} · {new Date(w.opens_at).toLocaleString("ru-RU")} — {new Date(w.closes_at).toLocaleString("ru-RU")}
                  </div>
                </div>
                {live && <button onClick={() => closeNow(w.id)} className="text-sm text-white/60 hover:text-white">Закрыть сейчас</button>}
                <button onClick={() => del(w.id)} className="text-sm text-red-500 hover:underline">Удалить</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
