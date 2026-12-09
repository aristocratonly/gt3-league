"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { btn, btnGhost, Field, input } from "./common";

type Hook = { kind: string; url: string | null; enabled: boolean };

const KINDS: { kind: string; channel: string; what: string }[] = [
  { kind: "news", channel: "#объявления", what: "Новости с сайта и новые редакции регламента" },
  { kind: "calendar", channel: "#календарь", what: "Новый этап в календаре и напоминание за час до старта" },
  { kind: "results", channel: "#результаты", what: "Итоги этапа: подиум и лучший круг — сразу после публикации" },
  { kind: "stewards", channel: "#решения-стюардов", what: "Штрафы и решения по протестам" },
  { kind: "transfers", channel: "#трансферы", what: "Контракты, уходы и трансферные окна" },
  { kind: "licenses", channel: "#лицензии", what: "Повышение и понижение лицензии пилота" },
  { kind: "press", channel: "#пресс-релизы", what: "Пресс-релизы команд" },
  { kind: "info", channel: "#информация", what: "Оформление канала о лиге — публикуется кнопкой ниже" },
];
const valid = (u: string) => !u || /^https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(u.trim());

/** Вебхуки Discord: куда сайт сам публикует события лиги. */
export function DiscordAdmin() {
  const { data, error, reload } = useQuery(async () => {
    const [hooks, site] = await Promise.all([
      must(supabase.from("discord_webhooks").select("*")),
      must(supabase.from("app_settings").select("value").eq("key", "site_url").maybeSingle()),
    ]);
    return { hooks: new Map((hooks as Hook[]).map((h) => [h.kind, h])), site: (site as { value: string } | null)?.value ?? "" };
  });

  if (error) return <Empty>Ошибка: {error}. Включите pg_net и примените миграцию 0011.</Empty>;
  if (!data) return <Loading />;

  return (
    <div className="max-w-3xl space-y-4">
      <div className="rounded-xl border border-indigo-400/20 bg-indigo-500/5 p-4 text-sm text-white/70">
        <b className="text-white">Как подключить канал:</b> в Discord откройте настройки канала → «Интеграции» → «Вебхуки» → «Новый вебхук» → «Копировать URL вебхука» и вставьте ссылку ниже.
        Один вебхук можно вставить в несколько полей — тогда всё придёт в один канал. Пустое поле — не отправлять.
      </div>
      {KINDS.map((k) => <HookRow key={k.kind} meta={k} hook={data.hooks.get(k.kind)} onSaved={reload} />)}
      <InfoPublish ready={!!data.hooks.get("info")?.url} />
      <BotPanel />
      <SiteUrl value={data.site} onSaved={reload} />
    </div>
  );
}

function HookRow({ meta, hook, onSaved }: { meta: (typeof KINDS)[number]; hook?: Hook; onSaved: () => void }) {
  const [url, setUrl] = useState(hook?.url ?? "");
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const dirty = url.trim() !== (hook?.url ?? "");
  const set = async (patch: Partial<Hook>, ok: string) => {
    setMsg(null);
    const { error } = await supabase.from("discord_webhooks").update({ ...patch, updated_at: new Date().toISOString() }).eq("kind", meta.kind);
    setMsg(error ? { ok: false, t: error.message } : { ok: true, t: ok });
    if (!error) onSaved();
  };
  const test = async () => {
    setMsg(null);
    try { await rpc("discord_test", { k: meta.kind }); setMsg({ ok: true, t: "Отправлено — проверьте канал" }); } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
  };
  const on = !!hook?.url && hook.enabled;

  return (
    <div className={`rounded-xl border p-4 ${on ? "border-emerald-500/25 bg-emerald-500/[0.03]" : "border-white/10 bg-white/[0.03]"}`}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <span className={`h-2.5 w-2.5 rounded-full ${on ? "bg-emerald-400" : "bg-white/20"}`} />
        <span className="font-black">{meta.channel}</span>
        <span className="text-sm text-white/50">{meta.what}</span>
        {hook?.url && (
          <label className="ml-auto flex items-center gap-2 text-sm text-white/60">
            <input type="checkbox" checked={hook.enabled} onChange={(e) => set({ enabled: e.target.checked }, e.target.checked ? "Включено" : "Выключено")} /> Отправлять
          </label>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <input type={show ? "text" : "password"} className={`${input} min-w-0 flex-1 font-mono text-xs`} value={url} placeholder="https://discord.com/api/webhooks/…"
          onChange={(e) => setUrl(e.target.value)} autoComplete="off" />
        <button className={btnGhost} onClick={() => setShow(!show)}>{show ? "Скрыть" : "Показать"}</button>
        <button className={btn} disabled={!dirty || !valid(url)} onClick={() => set({ url: url.trim() || null }, url.trim() ? "Сохранено" : "Канал отключён")}>Сохранить</button>
        <button className={btnGhost} disabled={!hook?.url || dirty} onClick={test}>Тест</button>
      </div>
      {!valid(url) && <p className="mt-2 text-sm text-red-400">Это не похоже на ссылку вебхука Discord</p>}
      {msg && <p className={`mt-2 text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</p>}
    </div>
  );
}

function SiteUrl({ value, onSaved }: { value: string; onSaved: () => void }) {
  const [v, setV] = useState(value);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <Field label="Адрес сайта (для ссылок в сообщениях)"><input className={input} value={v} onChange={(e) => setV(e.target.value)} /></Field>
      <div className="mt-3 flex items-center gap-3">
        <button className={btnGhost} disabled={v.trim() === value} onClick={async () => {
          const { error } = await supabase.from("app_settings").upsert({ key: "site_url", value: v.trim() });
          setMsg(error ? error.message : "Сохранено"); if (!error) onSaved();
        }}>Сохранить</button>
        {msg && <span className="text-sm text-white/60">{msg}</span>}
      </div>
    </div>
  );
}

function InfoPublish({ ready }: { ready: boolean }) {
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const go = async () => {
    if (!confirm("Опубликовать оформление в канал «информация»? Каждое нажатие — новое сообщение.")) return;
    setMsg(null);
    try { await rpc("discord_publish_info"); setMsg({ ok: true, t: "Опубликовано — проверьте канал" }); } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
  };
  return (
    <div className="rounded-xl border border-red-500/25 bg-gradient-to-r from-red-600/10 to-transparent p-4">
      <div className="font-black">📌 Оформление канала «информация»</div>
      <p className="mt-1 text-sm text-white/60">Одно сообщение из 7 карточек с баннерами: обложка, о лиге, как начать, формат, лицензии, навигация по каналам и ссылки на сайт. Закрепите его в канале.</p>
      <div className="mt-3 flex items-center gap-3">
        <button className={btn} disabled={!ready} onClick={go}>Опубликовать</button>
        {!ready && <span className="text-sm text-white/40">Сначала сохраните вебхук #информация</span>}
        {msg && <span className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</span>}
      </div>
    </div>
  );
}

/** Бот лиги: роли и ники участников по данным сайта. */
export function BotPanel() {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const call = async (action: string, ok: (d: Record<string, unknown>) => string) => {
    setBusy(action); setMsg(null);
    const { data, error } = await supabase.functions.invoke("discord-bot", { body: { action } });
    const err = error ? (await (error as { context?: Response }).context?.json?.().catch(() => null))?.error ?? error.message : (data as { error?: string })?.error;
    setMsg(err ? { ok: false, t: String(err) } : { ok: true, t: ok(data as Record<string, unknown>) });
    setBusy(null);
  };
  const b = (action: string, label: string, ok: (d: Record<string, unknown>) => string) => (
    <button className={btnGhost} disabled={!!busy} onClick={() => call(action, ok)}>{busy === action ? "Работаю…" : label}</button>
  );
  return (
    <div className="rounded-xl border border-[#5865f2]/30 bg-[#5865f2]/5 p-4">
      <div className="font-black">Бот лиги</div>
      <p className="mt-1 text-sm text-white/60">
        Бот подписывает участников сервера именем и фамилией пилота и выдаёт роли по данным сайта: команда, лицензия, должность, статус и титулы.
        Пилот подключает Discord при регистрации на сайте, дальше всё обновляется само.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {b("status", "Проверить связь", (d) => (d.ok ? `Бот видит сервер «${d.guild}»` : `Сервер недоступен (код ${d.status})`))}
        {b("setup", "Создать роли", (d) => `Готово: создано ${d.created}, найдено готовых ${d.linked} из ${d.total}. Поднимите роль бота выше ролей лиги.`)}
        {b("register", "Зарегистрировать команды", () => "Команды /привязать, /обновить и /пилот появились на сервере")}
        {b("sync_all", "Обновить всех", (d) => `Обновлено ${d.ok}, пропущено ${d.skipped}` + ((d.problems as string[] | undefined)?.length ? `. ${(d.problems as string[]).join("; ")}` : ""))}
      </div>
      {msg && <p className={`mt-3 text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</p>}
    </div>
  );
}
