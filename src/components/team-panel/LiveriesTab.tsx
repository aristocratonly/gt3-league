"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { must, rpc, useQuery } from "@/lib/useQuery";
import type { Livery } from "@/lib/teamExtras";
import { Empty, Loading } from "@/components/ui";
import { btn, input } from "@/components/admin/common";
import { LiveryLightbox } from "@/components/Liveries";
import { Section, type TeamCtx } from "./shared";

const MAX_MB = 6;

/** Ливреи: директор загружает раскраску машины. Новая ливрея сразу уходит постом в Discord. */
export function LiveriesTab({ ctx }: { ctx: TeamCtx }) {
  const { team, canEdit, season } = ctx;
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [car, setCar] = useState("");
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [open, setOpen] = useState<Livery | null>(null);
  const { data, error, reload } = useQuery(async () =>
    must(supabase.from("team_liveries").select("*").eq("team_id", team.id)
      .order("is_primary", { ascending: false }).order("created_at", { ascending: false })) as Promise<Livery[]>, [team.id]);

  const pick = (f: File | null) => {
    setMsg(null);
    if (f && f.size > MAX_MB * 1024 * 1024) { setMsg({ ok: false, t: `Файл больше ${MAX_MB} МБ. Сожмите картинку или сохраните в JPG.` }); return; }
    setFile(f); setPreview(f ? URL.createObjectURL(f) : null);
  };

  const upload = async () => {
    if (!file) return;
    setBusy(true); setMsg(null);
    try {
      const ext = (file.name.split(".").pop() || "png").toLowerCase();
      const path = `${team.id}/${Date.now()}.${ext}`;
      const up = await supabase.storage.from("liveries").upload(path, file, { contentType: file.type, upsert: false });
      if (up.error) throw new Error(up.error.message);
      const url = supabase.storage.from("liveries").getPublicUrl(path).data.publicUrl;
      const { error: e } = await supabase.from("team_liveries").insert({
        team_id: team.id, season_id: season?.id ?? null, name: name.trim(), car: car.trim() || null,
        description: desc.trim() || null, image_url: url, storage_path: path,
      });
      if (e) { await supabase.storage.from("liveries").remove([path]); throw new Error(e.message); }
      setFile(null); setPreview(null); setName(""); setCar(""); setDesc("");
      setMsg({ ok: true, t: "Ливрея опубликована на странице команды и в Discord." }); reload();
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    setBusy(false);
  };

  const makePrimary = async (l: Livery) => { await rpc("set_primary_livery", { l: l.id }); reload(); };
  const remove = async (l: Livery) => {
    if (!confirm(`Удалить ливрею «${l.name}»?`)) return;
    await must(supabase.from("team_liveries").delete().eq("id", l.id));
    if (l.storage_path) await supabase.storage.from("liveries").remove([l.storage_path]);
    reload();
  };

  return (
    <>
      {canEdit && (
        <Section title="Новая ливрея">
          <div className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <label className="flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-white/20 bg-black/20 text-center hover:border-white/40">
              {preview ? <img src={preview} alt="" className="max-h-80 w-full object-contain" /> : (
                <div className="px-4 py-12 text-sm text-white/50">
                  Нажмите, чтобы выбрать картинку<br />PNG, JPG или WebP, до {MAX_MB} МБ. Лучше всего смотрится широкий кадр машины сбоку или три четверти.
                </div>
              )}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <input className={input} placeholder="Название, например «Сезон 2027» или «Ночная гонка»" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
              <input className={input} placeholder="Машина (необязательно)" value={car} onChange={(e) => setCar(e.target.value)} maxLength={80} />
            </div>
            <textarea className={`${input} min-h-24`} placeholder="Пара слов о раскраске (необязательно)" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={600} />
            <div className="flex flex-wrap items-center gap-3">
              <button className={btn} disabled={busy || !file || name.trim().length < 2} onClick={upload}>{busy ? "Загружаем…" : "Опубликовать"}</button>
              <span className="text-xs text-white/40">{!file ? "Выберите картинку" : name.trim().length < 2 ? "Укажите название" : "Первая ливрея станет основной"}</span>
            </div>
            {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</p>}
          </div>
        </Section>
      )}
      <Section title="Ливреи команды">
        {error ? <p className="text-red-400">{error}</p> : !data ? <Loading /> : data.length === 0 ? <Empty>Ливрей пока нет.</Empty> : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.map((l) => (
              <div key={l.id} className={`overflow-hidden rounded-2xl border ${l.is_primary ? "border-red-500/60" : "border-white/10"} bg-white/[0.03]`}>
                <button onClick={() => setOpen(l)} className="block w-full"><img src={l.image_url} alt={l.name} className="aspect-video w-full object-cover" /></button>
                <div className="p-4">
                  <div className="flex items-center gap-2">
                    <div className="truncate font-black">{l.name}</div>
                    {l.is_primary && <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold uppercase">Основная</span>}
                  </div>
                  {l.car && <div className="text-xs text-white/50">{l.car}</div>}
                  {canEdit && (
                    <div className="mt-3 flex gap-4 text-sm">
                      {!l.is_primary && <button onClick={() => makePrimary(l)} className="text-white/70 hover:text-white">Сделать основной</button>}
                      <button onClick={() => remove(l)} className="text-white/40 hover:text-red-400">Удалить</button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
      {open && <LiveryLightbox l={open} onClose={() => setOpen(null)} />}
    </>
  );
}
