"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { fmtDate } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { NEWS_KIND, type News } from "@/lib/news";
import { Empty, Loading } from "@/components/ui";
import { btn, btnGhost, Field, input } from "./common";

const blank = { title: "", body: "", cover_url: "" };

/** Новости: свои посты + автоматические итоги этапов (их тоже можно править). */
export function NewsAdmin() {
  const { data, error, reload } = useQuery(async () =>
    must(supabase.from("news").select("*").order("published_at", { ascending: false }).limit(100)) as Promise<News[]>);
  const [edit, setEdit] = useState<string | "new" | null>(null);
  const [f, setF] = useState(blank);
  const [msg, setMsg] = useState<string | null>(null);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;

  const open = (n?: News) => { setEdit(n?.id ?? "new"); setF(n ? { title: n.title, body: n.body, cover_url: n.cover_url ?? "" } : blank); setMsg(null); };
  const save = async () => {
    const row = { title: f.title.trim(), body: f.body.trim(), cover_url: f.cover_url.trim() || null };
    const { data: u } = await supabase.auth.getUser();
    const { error } = edit === "new"
      ? await supabase.from("news").insert({ ...row, author_id: u.user?.id, kind: "post" })
      : await supabase.from("news").update(row).eq("id", edit!);
    if (error) return setMsg(error.message);
    setEdit(null); reload();
  };
  const del = async (n: News) => {
    if (!confirm(`Удалить «${n.title}»?`)) return;
    await supabase.from("news").delete().eq("id", n.id); reload();
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-white/50">Итоги этапов публикуются сами после результатов. Здесь можно добавить свою новость или поправить итоги.</p>
        <button className={btn} onClick={() => open()}>+ Новость</button>
      </div>
      {edit && (
        <div className="mb-6 space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-5">
          <Field label="Заголовок"><input className={input} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Текст"><textarea className={input} rows={8} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
          <Field label="Обложка (ссылка на картинку, необязательно)"><input className={input} value={f.cover_url} onChange={(e) => setF({ ...f, cover_url: e.target.value })} placeholder="https://…" /></Field>
          <div className="flex items-center gap-3">
            <button className={btn} disabled={!f.title.trim() || !f.body.trim()} onClick={save}>{edit === "new" ? "Опубликовать" : "Сохранить"}</button>
            <button className={btnGhost} onClick={() => setEdit(null)}>Отмена</button>
            {msg && <span className="text-sm text-red-400">{msg}</span>}
          </div>
        </div>
      )}
      {data.length === 0 ? <Empty>Новостей пока нет</Empty> : (
        <div className="divide-y divide-white/5 rounded-xl border border-white/10">
          {data.map((n) => (
            <div key={n.id} className="flex items-center gap-4 px-4 py-3">
              <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${NEWS_KIND[n.kind]?.cls}`}>{NEWS_KIND[n.kind]?.label}</span>
              <span className="flex-1 truncate font-semibold">{n.title}</span>
              <span className="text-xs text-white/40">{fmtDate(n.published_at)}</span>
              <button className="text-sm text-white/50 hover:text-white" onClick={() => open(n)}>Изменить</button>
              <button className="text-sm text-red-400/70 hover:text-red-400" onClick={() => del(n)}>Удалить</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
