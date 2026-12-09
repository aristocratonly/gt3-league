"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import type { Season } from "@/lib/types";
import { fmtDate } from "@/lib/format";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { docOf, FALLBACK_DOC, RULE_TOKENS, RuleBody, type RuleDoc, type RuleSection, type RuleVersion } from "@/components/rules/RuleBody";
import { btn, btnGhost, Field, input } from "./common";

/** Редактор регламента: разделы слева, текст и живой предпросмотр справа. */
export function RulesAdmin() {
  const { data, error, reload } = useQuery(async () => {
    const [sections, versions, seasons, docs] = await Promise.all([
      must(supabase.from("rule_sections").select("*").order("num")),
      must(supabase.from("rule_versions").select("*").order("published_at", { ascending: false })),
      must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })),
      supabase.from("rule_docs").select("*").order("num"),
    ]);
    const ss = seasons as Season[];
    const dd = (docs.data as RuleDoc[] | null)?.length ? (docs.data as RuleDoc[]) : [FALLBACK_DOC];
    return { docs: dd, hasDocs: !!(docs.data as RuleDoc[] | null)?.length, sections: sections as RuleSection[], versions: versions as RuleVersion[], season: ss.find((s) => s.is_active) ?? ss[0] ?? null };
  });
  const [sel, setSel] = useState<string | null>(null);
  const [docSel, setDocSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ title: string; body: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pub, setPub] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);

  if (error) return <Empty>Ошибка: {error}. Примените миграцию 0009.</Empty>;
  if (!data) return <Loading />;

  const doc = data.docs.find((x) => x.slug === docSel) ?? data.docs[0];
  const list = data.sections.filter((s) => docOf(s) === doc.slug);
  const cur = list.find((s) => s.id === sel) ?? list[0] ?? null;
  const code = (s: RuleSection) => data.docs.find((x) => x.slug === docOf(s))?.code ?? "";
  const d = draft ?? (cur ? { title: cur.title, body: cur.body } : { title: "", body: "" });
  const dirty = !!cur && (d.title !== cur.title || d.body !== cur.body);
  const lastPub = data.versions[0]?.published_at ?? "";
  const changedSince = data.sections.filter((s) => s.updated_at > lastPub);
  const pickDoc = (slug: string) => {
    if (dirty && !confirm("Есть несохранённые правки. Перейти без сохранения?")) return;
    setDocSel(slug); setSel(null); setDraft(null); setMsg(null);
  };

  const pick = (id: string) => {
    if (dirty && !confirm("Есть несохранённые правки. Перейти без сохранения?")) return;
    setSel(id); setDraft(null); setMsg(null);
  };
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ ok: true, t: ok }); setDraft(null); reload(); } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    setBusy(false);
  };
  const save = () => cur && run(() => must(supabase.from("rule_sections").update({ title: d.title.trim(), body: d.body }).eq("id", cur.id)), "Раздел сохранён — уже виден на сайте");
  const add = () => run(async () => {
    const num = (list.at(-1)?.num ?? 0) + 1;
    const [row] = await must(supabase.from("rule_sections").insert({ ...(data.hasDocs ? { doc: doc.slug } : {}), num, title: "Новая глава", body: "Текст главы" }).select()) as RuleSection[];
    setSel(row.id);
  }, "Раздел добавлен");
  const remove = () => cur && confirm(`Удалить раздел «${cur.title}»?`) && run(async () => { await must(supabase.from("rule_sections").delete().eq("id", cur.id)); setSel(null); }, "Раздел удалён");
  const move = (dir: -1 | 1) => {
    if (!cur) return;
    const i = list.indexOf(cur), other = list[i + dir];
    if (!other) return;
    run(async () => {
      // через временный номер, чтобы не нарушить уникальность
      await must(supabase.from("rule_sections").update({ num: -1 }).eq("id", cur.id));
      await must(supabase.from("rule_sections").update({ num: cur.num }).eq("id", other.id));
      await must(supabase.from("rule_sections").update({ num: other.num }).eq("id", cur.id));
    }, "Порядок изменён");
  };
  const insert = (text: string) => {
    const el = area.current;
    const at = el?.selectionStart ?? d.body.length;
    const body = d.body.slice(0, at) + text + d.body.slice(at);
    setDraft({ ...d, body });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + text.length, at + text.length); });
  };
  const nextPoint = () => {
    const nums = [...d.body.matchAll(new RegExp(`^${cur?.num}\\.(\\d+)\\.`, "gm"))].map((m) => Number(m[1]));
    insert(`\n\n${cur?.num}.${(nums.length ? Math.max(...nums) : 0) + 1}. `);
  };

  return (
    <div>
      {/* Публикация редакции */}
      <div className={`mb-6 flex flex-wrap items-center gap-3 rounded-xl border p-4 ${changedSince.length ? "border-amber-500/30 bg-amber-500/5" : "border-white/10 bg-white/[0.03]"}`}>
        <div className="text-sm">
          <b>Редакция {data.versions[0]?.version ?? "—"}</b>
          <span className="text-white/50"> · {lastPub ? fmtDate(lastPub) : "не публиковалась"}</span>
          {changedSince.length > 0 && <div className="text-amber-300">Изменено после публикации: {changedSince.map((s) => `${code(s)} ${s.num}`).join(", ")}. Опубликуйте редакцию, чтобы пилоты получили уведомление.</div>}
        </div>
        <div className="ml-auto flex gap-2">
          <Link href="/rules/" target="_blank" className={btnGhost}>Открыть на сайте ↗</Link>
          <button className={btn} onClick={() => setPub(!pub)}>Опубликовать редакцию</button>
        </div>
        {pub && <PublishForm versions={data.versions} changed={changedSince} code={code} onDone={() => { setPub(false); reload(); }} />}
      </div>

      {data.docs.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {data.docs.map((x) => (
            <button key={x.slug} onClick={() => pickDoc(x.slug)}
              className={`rounded-lg border px-3 py-1.5 text-sm ${x.slug === doc.slug ? "border-red-600 bg-red-600/15 font-bold" : "border-white/10 text-white/60 hover:border-white/30"}`}>
              <span className="mr-1.5 font-mono text-xs text-white/40">{x.code}</span>{x.short}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[14rem_1fr]">
        <div className="space-y-1">
          {list.map((s) => (
            <button key={s.id} onClick={() => pick(s.id)}
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${cur?.id === s.id ? "bg-white/10 font-bold" : "text-white/60 hover:bg-white/5"}`}>
              <span className="w-5 text-white/40">{s.num}</span><span className="flex-1 truncate">{s.title}</span>
              {s.updated_at > lastPub && <span className="h-2 w-2 rounded-full bg-amber-400" title="Изменён после публикации" />}
            </button>
          ))}
          <button onClick={add} disabled={busy} className="w-full rounded-lg border border-dashed border-white/15 px-3 py-2 text-sm text-white/50 hover:border-white/40 hover:text-white">+ Глава</button>
        </div>

        {!cur ? <Empty>Разделов нет — добавьте первый</Empty> : (
          <div className="grid min-w-0 gap-6 2xl:grid-cols-2">
            <div className="space-y-3">
              <div className="flex items-end gap-2">
                <div className="flex-1"><Field label={`${doc.code} · глава ${cur.num}`}><input className={input} value={d.title} onChange={(e) => setDraft({ ...d, title: e.target.value })} /></Field></div>
                <button className={btnGhost} onClick={() => move(-1)} title="Выше">↑</button>
                <button className={btnGhost} onClick={() => move(1)} title="Ниже">↓</button>
                <button className={`${btnGhost} text-red-400`} onClick={remove} title="Удалить раздел">✕</button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button className="rounded border border-white/15 px-2 py-1 text-xs hover:bg-white/10" onClick={nextPoint}>+ Пункт {cur.num}.N</button>
                <button className="rounded border border-white/15 px-2 py-1 text-xs hover:bg-white/10" onClick={() => insert("\n\n### Подзаголовок\n\n")}>Подзаголовок</button>
                <button className="rounded border border-white/15 px-2 py-1 text-xs hover:bg-white/10" onClick={() => insert("\n\n| Столбец | Столбец |\n|---|---|\n| Значение | Значение |\n\n")}>Таблица</button>
                <button className="rounded border border-white/15 px-2 py-1 text-xs hover:bg-white/10" onClick={() => insert("\n- ")}>• Список</button>
                <button className="rounded border border-white/15 px-2 py-1 text-xs hover:bg-white/10" onClick={() => insert("**жирный**")}><b>Ж</b></button>
                <select className="rounded border border-white/15 bg-transparent px-2 py-1 text-xs" value="" onChange={(e) => e.target.value && insert(`\n{{${e.target.value}}}\n`)}>
                  <option value="">+ Блок с данными сайта…</option>
                  {RULE_TOKENS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                </select>
              </div>
              <textarea ref={area} className={`${input} min-h-[28rem] font-mono text-[13px] leading-relaxed`} value={d.body} onChange={(e) => setDraft({ ...d, body: e.target.value })} />
              <div className="flex items-center gap-3">
                <button className={btn} disabled={busy || !dirty} onClick={save}>Сохранить раздел</button>
                {dirty && <button className={btnGhost} onClick={() => setDraft(null)}>Отменить</button>}
                {msg && <span className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</span>}
              </div>
              <p className="text-xs text-white/35">«4.2. текст» — пункт со ссылкой · «1. » — нумерованный список · «- » — список · «### » — подзаголовок · «| a | b |» — таблица · «ст. 17.9» становится ссылкой · пустая строка — новый абзац</p>
            </div>
            <div className="min-w-0 rounded-xl border border-white/10 bg-black/30 p-5">
              <div className="mb-3 text-[10px] font-bold uppercase tracking-widest text-white/35">Предпросмотр</div>
              <h3 className="mb-2 text-xl font-black uppercase italic"><span className="mr-3 text-red-600">{String(cur.num).padStart(2, "0")}</span>{d.title}</h3>
              <RuleBody body={d.body} season={data.season} idPrefix={doc.slug} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PublishForm({ versions, changed, code, onDone }: { versions: RuleVersion[]; changed: RuleSection[]; code: (s: RuleSection) => string; onDone: () => void }) {
  const last = versions[0]?.version ?? "1.0";
  const [maj, min] = last.split(".").map((n) => Number(n) || 0);
  const [ver, setVer] = useState(`${maj}.${min + 1}`);
  const [sum, setSum] = useState(changed.map((s) => `• ${code(s)}, глава ${s.num} «${s.title}»: `).join("\n"));
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    if (!confirm(`Опубликовать редакцию ${ver}? Все пилоты получат уведомление.`)) return;
    try { await rpc("publish_rules_version", { ver, summary: sum }); onDone(); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <div className="w-full space-y-3 border-t border-white/10 pt-4">
      <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
        <Field label="Номер"><input className={input} value={ver} onChange={(e) => setVer(e.target.value)} /></Field>
        <Field label="Что изменилось (увидят пилоты)"><textarea className={input} rows={3} value={sum} onChange={(e) => setSum(e.target.value)} /></Field>
      </div>
      <div className="flex items-center gap-3"><button className={btn} onClick={go}>Опубликовать и уведомить</button>{err && <span className="text-sm text-red-400">{err}</span>}</div>
    </div>
  );
}
