"use client";

import { Fragment } from "react";
import type { Season } from "@/lib/types";
import { PENALTY_LABEL } from "@/lib/types";
import { LicenseBadge } from "@/components/ui";

export interface RuleSection { id: string; doc?: string; num: number; title: string; body: string; updated_at: string }
export interface RuleVersion { id: number; version: string; summary: string; published_at: string }

/** Живые блоки, которые можно вставить в текст регламента строкой {{key}}. */
export const RULE_TOKENS: { key: string; label: string }[] = [
  { key: "points_sprint", label: "Таблица очков спринта" },
  { key: "points_endurance", label: "Таблица очков выносливости" },
  { key: "penalties", label: "Список штрафов" },
  { key: "licenses", label: "Лицензии" },
  { key: "sr_formula", label: "Формула Safety Rating" },
  { key: "rating_formula", label: "Формула рейтинга" },
  { key: "economy", label: "Экономика: бюджет, взнос, призовые" },
];

const PENALTY_EFFECT: Record<string, string> = {
  warning: "Запись в истории пилота, без последствий для очков",
  time: "Секунды добавляются к времени гонки",
  points: "Очки за этап уменьшаются на указанное число",
  sr: "Safety Rating уменьшается сразу",
  dsq: "Результат этапа аннулируется, очки — 0",
  ban: "Пилот не может участвовать в лиге",
  fine: "Сумма списывается с бюджета команды пилота",
};

function PointsTable({ tbl }: { tbl: number[] | undefined }) {
  if (!tbl?.length) return <p className="text-sm text-white/40">Таблица очков задаётся в настройках сезона.</p>;
  return (
    <div className="my-3 flex flex-wrap gap-1.5">
      {tbl.map((p, i) => (
        <div key={i} className={`min-w-14 rounded-lg px-3 py-2 text-center ${i === 0 ? "bg-yellow-500/15 ring-1 ring-yellow-500/40" : i < 3 ? "bg-white/10" : "bg-white/5"}`}>
          <div className="text-[10px] font-bold uppercase text-white/45">P{i + 1}</div>
          <div className="text-lg font-black">{p}</div>
        </div>
      ))}
    </div>
  );
}

function Token({ k, season }: { k: string; season: Season | null }) {
  const box = "my-3 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]";
  switch (k) {
    case "points_sprint": return <PointsTable tbl={season?.points_table} />;
    case "points_endurance": return <PointsTable tbl={season?.points_table_endurance} />;
    case "licenses": return (
      <div className="my-3 flex flex-wrap items-center gap-2">
        {(["bronze", "silver", "gold", "platinum"] as const).map((l, i) => <Fragment key={l}>{i > 0 && <span className="text-white/25">→</span>}<LicenseBadge license={l} /></Fragment>)}
      </div>
    );
    case "penalties": return (
      <div className={box}>
        {Object.entries(PENALTY_LABEL).map(([key, label]) => (
          <div key={key} className="flex flex-wrap gap-x-4 border-b border-white/5 px-4 py-2.5 text-sm last:border-0">
            <span className="w-48 font-bold text-amber-300">{label}</span>
            <span className="text-white/65">{PENALTY_EFFECT[key]}</span>
          </div>
        ))}
      </div>
    );
    case "sr_formula": return (
      <div className={`${box} grid grid-cols-2 sm:grid-cols-4`}>
        {[["Чистый финиш спринта", "+0.15", "text-emerald-400"], ["Финиш с нарушением", "+0.05", "text-emerald-400"], ["Инцидент без решения", "−0.05", "text-red-400"], ["Виновное столкновение", "−0.15", "text-red-400"]].map(([l, v, c]) => (
          <div key={l} className="border-white/5 p-4 sm:border-r last:border-0"><div className={`text-2xl font-black ${c}`}>{v}</div><div className="text-xs text-white/50">{l}</div></div>
        ))}
      </div>
    );
    case "rating_formula": return (
      <div className={`${box} grid grid-cols-2 sm:grid-cols-4`}>
        {[["Старт", "1500", "text-white"], ["Коэффициент K", "32", "text-white"], ["Сход / DSQ", "0", "text-white/50"], ["Не стартовал", "0", "text-white/50"]].map(([l, v, c]) => (
          <div key={l} className="border-white/5 p-4 sm:border-r last:border-0"><div className={`text-2xl font-black ${c}`}>{v}</div><div className="text-xs text-white/50">{l}</div></div>
        ))}
        <p className="col-span-full border-t border-white/5 px-4 py-2 text-xs text-white/45">Эло: каждый финишировавший сравнивается с каждым, изменение равно 32/(N−1) × сумму (результат − ожидание). Сходы, дисквалификации и неявки в расчёт не входят.</p>
      </div>
    );
    case "economy": {
      const f = (n?: number) => `${new Intl.NumberFormat("ru-RU").format(n ?? 0)} €`;
      return (
        <div className={box}>
          <div className="grid grid-cols-2 sm:grid-cols-3">
            {[["Стартовый бюджет", f(season?.start_budget ?? 100000), "text-emerald-400"], ["Взнос за машину на этап", f(season?.entry_fee), "text-red-400"], ["Спонсоров на команду", String(season?.max_sponsors ?? 2), "text-white"]].map(([l, v, c]) => (
              <div key={l} className="border-white/5 p-4 sm:border-r last:border-0"><div className={`text-2xl font-black ${c}`}>{v}</div><div className="text-xs text-white/50">{l}</div></div>
            ))}
          </div>
          {[["Призовые · спринт", season?.prize_table], ["Призовые · выносливость", season?.prize_table_endurance]].map(([l, t]) => (t as number[] | undefined)?.length ? (
            <div key={l as string} className="border-t border-white/5 px-4 py-3">
              <div className="mb-2 text-xs font-bold uppercase text-white/45">{l as string}</div>
              <div className="flex flex-wrap gap-1.5">{(t as number[]).map((p, i) => <span key={i} className="rounded bg-white/5 px-2 py-1 text-xs"><b>P{i + 1}</b> {f(p)}</span>)}</div>
            </div>
          ) : null)}
        </div>
      );
    }
    default: return <span className="rounded bg-red-600/20 px-1 text-xs text-red-300">неизвестный блок {`{{${k}}}`}</span>;
  }
}

export interface RuleDoc { slug: string; num: number; code: string; short: string; title: string; edition: string; preamble: string }

/** Ссылка на пункт: номер «17.9» → якорь в нужном документе. */
export type RefResolver = (num: string, code?: string) => { doc: string; id: string } | null;

const REF_RE = /((?:ст\.|статьи|статья|(?<![а-яё])п\.|СР|DS|JC|FR|TR)\s?)(\d+(?:\.\d+)?)/g;

function Inline({ text, refs, onRef }: { text: string; refs?: RefResolver; onRef?: (doc: string, id: string) => void }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return <>{parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) return <b key={i} className="font-bold text-white">{part.slice(2, -2)}</b>;
    if (!refs) return <Fragment key={i}>{part}</Fragment>;
    const out: React.ReactNode[] = [];
    let last = 0;
    for (const m of part.matchAll(REF_RE)) {
      const code = /^(СР|DS|JC|FR|TR)/.exec(m[1])?.[1];
      const hit = refs(m[2], code);
      if (!hit) continue;
      const at = m.index! + m[1].length;
      out.push(part.slice(last, at));
      out.push(
        <a key={at} href={`?doc=${hit.doc}#${hit.id}`} onClick={(e) => { if (onRef) { e.preventDefault(); onRef(hit.doc, hit.id); } }}
          className="text-red-400 underline decoration-red-400/40 underline-offset-2 hover:decoration-red-400">{m[2]}</a>,
      );
      last = at + m[2].length;
    }
    out.push(part.slice(last));
    return <Fragment key={i}>{out}</Fragment>;
  })}</>;
}

export const pointId = (n: string, prefix = "") => `${prefix ? `${prefix}-` : ""}p-${n.replace(/\.$/, "").replace(/\./g, "-")}`;

const cells = (row: string) => row.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

function Table({ rows, hl, ...ref }: { rows: string[]; hl?: string; refs?: RefResolver; onRef?: (doc: string, id: string) => void }) {
  const head = cells(rows[0]);
  const sep = rows[1] && /^\|[\s:|-]+\|?$/.test(rows[1]) ? cells(rows[1]) : null;
  const body = rows.slice(sep ? 2 : 1).map(cells);
  const right = (i: number) => !!sep?.[i]?.endsWith(":");
  const wide = head.length > 4;
  return (
    <div className="my-5 overflow-x-auto rounded-xl border border-white/10">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-white/[0.06]">
            {head.map((h, i) => <th key={i} className={`whitespace-nowrap px-3 py-2.5 text-[11px] font-bold uppercase tracking-wider text-white/55 ${wide && i > 0 ? "text-center" : right(i) ? "text-right" : "text-left"}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {body.map((r, ri) => {
            const hit = hl && r.join(" ").toLowerCase().includes(hl);
            return (
              <tr key={ri} className={`border-t border-white/5 ${hit ? "bg-yellow-400/10" : ri % 2 ? "bg-white/[0.02]" : ""}`}>
                {r.map((c, ci) => (
                  <td key={ci} className={`px-3 py-2 align-top ${ci === 0 ? "font-semibold text-white" : "text-white/70"} ${wide && ci > 0 ? "text-center tabular-nums" : right(ci) ? "text-right tabular-nums" : ""} ${wide ? "whitespace-nowrap" : ""}`}>
                    <Inline text={c} {...ref} />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Текст раздела → оформленные пункты, таблицы, списки. highlight подсвечивает найденное. */
export function RuleBody({ body, season, highlight, idPrefix = "", refs, onRef }: {
  body: string; season: Season | null; highlight?: string; idPrefix?: string;
  refs?: RefResolver; onRef?: (doc: string, id: string) => void;
}) {
  const lines = body.trim().split("\n");
  const out: React.ReactNode[] = [];
  const ref = { refs, onRef };
  const hl = highlight?.trim().toLowerCase();
  let list: string[] = [];
  let olist: string[] = [];
  let table: string[] = [];
  const flush = () => {
    if (list.length) {
      out.push(<ul key={`l${out.length}`} className="my-3 space-y-1.5 pl-1">{list.map((t, i) => <li key={i} className="flex gap-3 leading-relaxed text-white/75"><span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-600" /><span><Inline text={t} {...ref} /></span></li>)}</ul>);
      list = [];
    }
    if (olist.length) {
      out.push(
        <ol key={`o${out.length}`} className="my-3 space-y-2 border-l-2 border-red-600/30 pl-4">
          {olist.map((t, i) => {
            const m = t.match(/^(\d+)\.\s+(.*)$/)!;
            const hit = hl && t.toLowerCase().includes(hl);
            return <li key={i} className={`flex gap-3 leading-relaxed text-white/75 ${hit ? "bg-yellow-400/10" : ""}`}><span className="w-4 shrink-0 font-mono text-sm font-bold text-red-500">{m[1]}</span><span><Inline text={m[2]} {...ref} /></span></li>;
          })}
        </ol>,
      );
      olist = [];
    }
    if (table.length) { out.push(<Table key={`t${out.length}`} rows={table} hl={hl} {...ref} />); table = []; }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (line.startsWith("|")) { if (list.length || olist.length) flush(); table.push(line); continue; }
    if (table.length) flush();
    if (line.startsWith("- ")) { list.push(line.slice(2)); continue; }
    if (/^\d+\.\s/.test(line)) { olist.push(line); continue; }
    flush();
    if (line.startsWith("### ")) {
      out.push(<h3 key={`h${out.length}`} className="mb-1 mt-8 flex items-center gap-3 text-sm font-black uppercase tracking-[0.15em] text-white/90"><span className="h-px w-6 bg-red-600" />{line.slice(4)}</h3>);
      continue;
    }
    const tok = line.match(/^\{\{(\w+)\}\}$/);
    if (tok) { out.push(<Token key={`k${out.length}`} k={tok[1]} season={season} />); continue; }
    const num = line.match(/^(\d+(?:\.\d+)+\.?)\s+(.*)$/);
    const hit = hl && line.toLowerCase().includes(hl);
    if (num) {
      const id = pointId(num[1], idPrefix);
      out.push(
        <p key={id} id={id} className={`group relative mt-4 scroll-mt-28 rounded-lg leading-relaxed text-white/80 transition target:bg-red-600/10 target:ring-1 target:ring-red-600/30 ${hit ? "bg-yellow-400/10 ring-1 ring-yellow-400/30" : ""}`}>
          <a href={`#${id}`} className="mr-2 font-mono text-sm font-bold text-red-500 hover:underline" title="Ссылка на пункт">{num[1].replace(/\.$/, "")}</a>
          <Inline text={num[2]} {...ref} />
        </p>,
      );
    } else {
      out.push(<p key={`p${out.length}`} className={`mt-3 leading-relaxed text-white/75 ${hit ? "bg-yellow-400/10" : ""}`}><Inline text={line} {...ref} /></p>);
    }
  }
  flush();
  return <>{out}</>;
}

/** Если миграция 0039 ещё не применена: весь текст — один документ. */
export const FALLBACK_DOC: RuleDoc = { slug: "sporting", num: 1, code: "СР", short: "Регламент", title: "Спортивный регламент", edition: "", preamble: "" };

export const docOf = (s: RuleSection) => s.doc ?? "sporting";

/** Индекс всех пунктов: «17.9» → документ и якорь; «24» → первый пункт статьи 24. */
export function buildRefs(docs: RuleDoc[], sections: RuleSection[], current: string): RefResolver {
  const idx = new Map<string, { doc: string; id: string }[]>();
  const add = (k: string, v: { doc: string; id: string }) => { const a = idx.get(k) ?? []; if (!a.some((x) => x.doc === v.doc)) a.push(v); idx.set(k, a); };
  for (const s of sections) {
    for (const m of s.body.matchAll(/^(\d+)((?:\.\d+)+)\.?\s/gm)) {
      const v = { doc: docOf(s), id: pointId(m[1] + m[2], docOf(s)) };
      add(m[1] + m[2], v);
      add(m[1], v);
    }
  }
  const byCode = new Map(docs.map((d) => [d.code, d.slug]));
  return (num, code) => {
    const a = idx.get(num);
    if (!a?.length) return null;
    const want = code ? byCode.get(code) : current;
    return a.find((x) => x.doc === want) ?? (code ? null : a[0]);
  };
}
