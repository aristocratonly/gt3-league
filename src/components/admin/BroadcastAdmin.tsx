"use client";

import { useState } from "react";
import { rpc } from "@/lib/useQuery";
import { btn, Field, input } from "./common";

/** Объявление всем пилотам — придёт в колокольчик. */
export function BroadcastAdmin() {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const send = async () => {
    if (!confirm("Отправить объявление всем пилотам?")) return;
    setBusy(true); setMsg(null);
    try {
      const n = await rpc<number>("broadcast_notification", { t: title.trim(), b: body.trim() || null, l: link.trim() || null });
      setMsg({ ok: true, t: `Отправлено ${n} пилотам` }); setTitle(""); setBody(""); setLink("");
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    setBusy(false);
  };

  return (
    <div className="max-w-xl space-y-4">
      <p className="text-sm text-white/50">Результаты, допуски, штрафы и решения по протестам рассылаются автоматически. Здесь — ручные объявления для всех.</p>
      <Field label="Заголовок"><input className={input} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Регистрация на R5 открыта" /></Field>
      <Field label="Текст"><textarea className={input} rows={3} value={body} maxLength={500} onChange={(e) => setBody(e.target.value)} /></Field>
      <Field label="Ссылка (необязательно)"><input className={input} value={link} onChange={(e) => setLink(e.target.value)} placeholder="/calendar/" /></Field>
      <div className="flex items-center gap-3">
        <button className={btn} disabled={busy || !title.trim()} onClick={send}>Отправить всем</button>
        {msg && <span className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</span>}
      </div>
    </div>
  );
}
