"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { btn, btnGhost, Field, input } from "./common";

type Partner = { id: string; name: string; kind: string; url: string | null; handle: string | null; description: string | null; active: boolean; sort: number; since: string | null };
type Feed = { partner_id: string; tg_bot_token: string | null; tg_chat_id: string | null; kinds: string[]; enabled: boolean; last_sent_at: string | null; last_error: string | null };

const KINDS: [string, string][] = [["results", "Итоги этапов"], ["calendar", "Календарь, анонсы и изменения расписания"], ["news", "Новости и регламент"], ["transfers", "Трансферы"], ["stewards", "Решения стюардов"]];
const blank: Partner = { id: "", name: "", kind: "media", url: "", handle: "", description: "", active: true, sort: 100, since: null };

/** Информационные партнёры и передача им материалов лиги. */
export function PartnersAdmin() {
  const { data, error, reload } = useQuery(async () => {
    const [partners, feeds] = await Promise.all([
      must(supabase.from("partners").select("*").order("sort")),
      must(supabase.from("partner_feeds").select("*")),
    ]);
    return { partners: partners as Partner[], feeds: new Map((feeds as Feed[]).map((f) => [f.partner_id, f])) };
  });
  const [open, setOpen] = useState<Partner | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  if (error) return <Empty>Ошибка: {error}. Примените миграцию 0043.</Empty>;
  if (!data) return <Loading />;
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try { await fn(); setMsg({ ok: true, t: ok }); reload(); } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-2xl text-sm text-dim">
          Информационные партнёры показываются внизу каждой страницы сайта. Всё, что лига публикует в Discord, сразу уходит партнёру в Telegram:
          итоги этапов, календарь, новости и трансферы. За двое суток до каждого этапа партнёр получает отдельный анонс.
        </p>
        <button className={btn} onClick={() => setOpen(blank)}>+ Партнёр</button>
      </div>
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</p>}
      {data.partners.length === 0 ? <Empty>Партнёров пока нет</Empty> : (
        <div className="divide-y divide-white/5 rounded-xl border border-line">
          {data.partners.map((p) => {
            const f = data.feeds.get(p.id);
            const linked = !!(f?.tg_bot_token && f?.tg_chat_id && f.enabled);
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-4 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{p.name}{!p.active && <span className="ml-2 text-xs text-dim">скрыт</span>}</span>
                  <span className="block text-xs text-dim">{p.handle || p.url}</span>
                </span>
                <span className={`text-xs ${f?.last_error ? "text-red-400" : linked ? "text-emerald-400" : "text-dim"}`}>
                  {f?.last_error ? `Ошибка: ${f.last_error}` : linked ? (f?.last_sent_at ? `Последняя отправка ${new Date(f.last_sent_at).toLocaleString("ru-RU")}` : "Telegram подключён") : "Telegram не подключён"}
                </span>
                {linked && <button className={btnGhost} onClick={() => act(() => rpc("partner_test", { p: p.id }), "Проверочное сообщение отправлено")}>Проверить</button>}
                <button className={btnGhost} onClick={() => setOpen(p)}>Изменить</button>
              </div>
            );
          })}
        </div>
      )}
      {open && <PartnerForm p={open} feed={data.feeds.get(open.id)} onClose={() => setOpen(null)} onSaved={(t) => { setOpen(null); setMsg({ ok: true, t }); reload(); }} />}
    </div>
  );
}

function PartnerForm({ p, feed, onClose, onSaved }: { p: Partner; feed?: Feed; onClose: () => void; onSaved: (t: string) => void }) {
  const [f, setF] = useState({ name: p.name, url: p.url ?? "", handle: p.handle ?? "", description: p.description ?? "", active: p.active, sort: String(p.sort) });
  const [tg, setTg] = useState({ token: feed?.tg_bot_token ?? "", chat: feed?.tg_chat_id ?? "", kinds: feed?.kinds ?? ["results", "calendar", "news", "transfers"], enabled: feed?.enabled ?? true });
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    setErr(null);
    if (!f.name.trim()) return setErr("Укажите название");
    const row = { name: f.name.trim(), url: f.url.trim() || null, handle: f.handle.trim() || null, description: f.description.trim() || null, active: f.active, sort: Number(f.sort) || 100, kind: "media" };
    const { data, error } = p.id
      ? await supabase.from("partners").update(row).eq("id", p.id).select().single()
      : await supabase.from("partners").insert(row).select().single();
    if (error) return setErr(error.message);
    const { error: e2 } = await supabase.from("partner_feeds").upsert({
      partner_id: (data as Partner).id, tg_bot_token: tg.token.trim() || null, tg_chat_id: tg.chat.trim() || null,
      kinds: tg.kinds, enabled: tg.enabled, updated_at: new Date().toISOString(),
    });
    if (e2) return setErr(e2.message);
    onSaved("Партнёр сохранён");
  };

  return (
    <div className="space-y-4 rounded-xl border border-line bg-white/[0.03] p-5">
      <h3 className="text-lg font-bold">{p.id ? p.name : "Новый партнёр"}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Название"><input className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Ссылка на канал"><input className={input} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://t.me/…" /></Field>
        <Field label="Подпись под названием"><input className={input} value={f.handle} onChange={(e) => setF({ ...f, handle: e.target.value })} placeholder="@channel" /></Field>
        <Field label="Порядок в списке"><input className={input} value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value.replace(/\D/g, "") })} /></Field>
        <div className="sm:col-span-2"><Field label="Описание"><input className={input} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field></div>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Показывать на сайте</label>

      <div className="rounded-lg border border-line p-4">
        <h4 className="font-bold">Передача материалов в Telegram</h4>
        <p className="mb-3 text-xs text-dim">
          Создайте бота у @BotFather, добавьте его в чат или канал партнёра и укажите здесь токен бота и номер чата.
          Номер чата для канала выглядит как -100… , для личного чата это число из профиля.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Токен бота"><input className={input} type="password" autoComplete="off" value={tg.token} onChange={(e) => setTg({ ...tg, token: e.target.value })} placeholder="123456:ABC…" /></Field>
          <Field label="Номер чата"><input className={input} value={tg.chat} onChange={(e) => setTg({ ...tg, chat: e.target.value })} placeholder="-100…" /></Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {KINDS.map(([k, label]) => (
            <label key={k} className="flex items-center gap-2">
              <input type="checkbox" checked={tg.kinds.includes(k)} onChange={(e) => setTg({ ...tg, kinds: e.target.checked ? [...tg.kinds, k] : tg.kinds.filter((x) => x !== k) })} /> {label}
            </label>
          ))}
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={tg.enabled} onChange={(e) => setTg({ ...tg, enabled: e.target.checked })} /> Передача включена</label>
      </div>

      <div className="flex items-center gap-3">
        <button className={btn} onClick={save}>Сохранить</button>
        <button className={btnGhost} onClick={onClose}>Отмена</button>
        {err && <span className="text-sm text-red-400">{err}</span>}
      </div>
    </div>
  );
}
