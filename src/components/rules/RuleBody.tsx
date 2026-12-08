"use client";

import { Fragment } from "react";
import type { Season } from "@/lib/types";
import { PENALTY_LABEL } from "@/lib/types";
import { LicenseBadge } from "@/components/ui";

export interface RuleSection { id: string; num: number; title: string; body: string; updated_at: string }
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
        {[["Чистый финиш", "+0.08", "text-emerald-400"], ["Каждый инцидент", "−0.04", "text-red-400"], ["Сход (DNF)", "−0.05", "text-red-400"], ["Дисквалификация", "−0.30", "text-red-400"]].map(([l, v, c]) => (
          <div key={l} className="border-white/5 p-4 sm:border-r last:border-0"><div className={`text-2xl font-black ${c}`}>{v}</div><div className="text-xs text-white/50">{l}</div></div>
        ))}
      </div>
    );
    case "rating_formula": return (
      <div className={`${box} grid grid-cols-2 sm:grid-cols-4`}>
        {[["Победа", "+30", "text-emerald-400"], ["Последнее место", "−30", "text-red-400"], ["Сход / DSQ", "−15", "text-red-400"], ["Не стартовал", "0", "text-white/50"]].map(([l, v, c]) => (
          <div key={l} className="border-white/5 p-4 sm:border-r last:border-0"><div className={`text-2xl font-black ${c}`}>{v}</div><div className="text-xs text-white/50">{l}</div></div>
        ))}
        <p className="col-span-full border-t border-white/5 px-4 py-2 text-xs text-white/45">Места между первым и последним — пропорционально. В выносливости — по месту экипажа, если пилот выполнил норму времени за рулём.</p>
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

/** **жирный** → <b> */
function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <b key={i} className="font-bold text-white">{part.slice(2, -2)}</b> : <Fragment key={i}>{part}</Fragment>);
}

export const pointId = (n: string) => `p-${n.replace(/\.$/, "").replace(/\./g, "-")}`;

/** Текст раздела → оформленные пункты. highlight подсвечивает найденное. */
export function RuleBody({ body, season, highlight }: { body: string; season: Season | null; highlight?: string }) {
  const lines = body.trim().split("\n");
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (!list.length) return;
    out.push(<ul key={`l${out.length}`} className="my-2 space-y-1.5 pl-1">{list.map((t, i) => <li key={i} className="flex gap-3 text-white/75"><span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-600" />{inline(t)}</li>)}</ul>);
    list = [];
  };
  const hl = highlight?.trim().toLowerCase();

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (line.startsWith("- ")) { list.push(line.slice(2)); continue; }
    flush();
    const tok = line.match(/^\{\{(\w+)\}\}$/);
    if (tok) { out.push(<Token key={`t${out.length}`} k={tok[1]} season={season} />); continue; }
    const num = line.match(/^(\d+(?:\.\d+)+\.?)\s+(.*)$/);
    const hit = hl && line.toLowerCase().includes(hl);
    if (num) {
      const id = pointId(num[1]);
      out.push(
        <p key={id} id={id} className={`group relative mt-4 scroll-mt-28 rounded-lg leading-relaxed text-white/80 transition ${hit ? "bg-yellow-400/10 ring-1 ring-yellow-400/30" : ""}`}>
          <a href={`#${id}`} className="mr-2 font-mono text-sm font-bold text-red-500 hover:underline" title="Ссылка на пункт">{num[1].replace(/\.$/, "")}</a>
          {inline(num[2])}
        </p>,
      );
    } else {
      out.push(<p key={`p${out.length}`} className={`mt-3 leading-relaxed text-white/75 ${hit ? "bg-yellow-400/10" : ""}`}>{inline(line)}</p>);
    }
  }
  flush();
  return <>{out}</>;
}
