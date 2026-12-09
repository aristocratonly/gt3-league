"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { must, rpc, useQuery } from "@/lib/useQuery";
import type { Press } from "@/lib/teamExtras";
import { Empty, Loading } from "@/components/ui";
import { btn, input } from "@/components/admin/common";
import { Section, type TeamCtx } from "./shared";

/** Пресс-центр: директор пишет релиз от имени команды — он выходит на сайте и в Discord. */
export function PressTab({ ctx }: { ctx: TeamCtx }) {
  const { team, canEdit } = ctx;
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [cover, setCover] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const { data, error, reload } = useQuery(async () =>
    must(supabase.from("team_press").select("*").eq("team_id", team.id).order("created_at", { ascending: false })) as Promise<Press[]>, [team.id]);

  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      await rpc("publish_press", { t: team.id, ttl: title, txt: body, cover: cover || null });
      setTitle(""); setBody(""); setCover("");
      setMsg({ ok: true, t: "Релиз опубликован на странице команды и в Discord." }); reload();
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    setBusy(false);
  };

  if (error) return <Empty>Ошибка: {error}. Примените миграцию 0028.</Empty>;
  return (
    <div>
      {canEdit && (
        <Section title="Новый пресс-релиз">
          <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <input className={input} placeholder="Заголовок: например, «Команда продлевает контракт с лидером»" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
            <textarea className={`${input} min-h-40`} placeholder="Текст релиза. Пишите от лица команды: новости состава, планы на этап, итоги гонки, слова директора." value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} />
            <input className={input} placeholder="Ссылка на обложку (необязательно, картинка https://…)" value={cover} onChange={(e) => setCover(e.target.value)} />
            <div className="flex flex-wrap items-center gap-3">
              <button className={btn} disabled={busy || title.trim().length < 5 || body.trim().length < 30} onClick={send}>{busy ? "Публикуем…" : "Опубликовать"}</button>
              <span className="text-xs text-white/40">{title.trim().length < 5 ? "Заголовок — от 5 символов" : body.trim().length < 30 ? `Текст — от 30 символов, ещё ${30 - body.trim().length}` : `${body.length} / 4000 · не чаще раза в 6 часов`}</span>
            </div>
            {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</p>}
          </div>
        </Section>
      )}
      <Section title="Архив релизов">
        {!data ? <Loading /> : data.length === 0 ? <Empty>Команда ещё не выпускала релизов</Empty> : (
          <div className="space-y-3">
            {data.map((p) => (
              <article key={p.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                <div className="text-xs text-white/40">{new Date(p.created_at).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</div>
                <h3 className="mt-1 text-lg font-black">{p.title}</h3>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-white/70">{p.body}</p>
              </article>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
