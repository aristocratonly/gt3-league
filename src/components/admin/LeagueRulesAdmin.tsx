"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { btn, btnGhost, Field, input } from "./common";

/** Правила сезона, которые читает база. Значение по умолчанию совпадает с регламентом 1.2. */
type Rule = { key: string; label: string; def: number; step?: number; hint?: string };
const GROUPS: { title: string; note: string; rules: Rule[] }[] = [
  {
    title: "Классификация и зачёты",
    note: "Кого классифицировать и сколько машин команды идут в Кубок конструкторов и призовые.",
    rules: [
      { key: "classify_pct", label: "Классификация, % кругов победителя", def: 90 },
      { key: "cup_best_cars", label: "Машин команды в Кубок конструкторов", def: 2 },
      { key: "prize_best_cars", label: "Машин команды с призовыми", def: 2 },
      { key: "elo_k", label: "Коэффициент рейтинга Эло (K)", def: 32 },
    ],
  },
  {
    title: "Safety Rating",
    note: "Начисления за финиш и снижение по решению стюардов. Снижение указывается положительным числом.",
    rules: [
      { key: "sr_clean_sprint", label: "Чистый финиш спринта", def: 0.15, step: 0.01 },
      { key: "sr_clean_endurance", label: "Чистый финиш выносливости", def: 0.25, step: 0.01 },
      { key: "sr_finish_violation", label: "Финиш с нарушением", def: 0.05, step: 0.01 },
      { key: "sr_incident", label: "Инцидент без решения, снижение", def: 0.05, step: 0.01 },
      { key: "sr_minor", label: "Незначительное нарушение, снижение", def: 0.05, step: 0.01 },
      { key: "sr_collision", label: "Виновное столкновение, снижение", def: 0.15, step: 0.01 },
      { key: "sr_serious", label: "Серьёзная авария, снижение", def: 0.3, step: 0.01 },
      { key: "sr_ramming", label: "Намеренный таран, снижение", def: 1, step: 0.01 },
    ],
  },
  {
    title: "Деньги",
    note: "Потолки за этап и стоимость инвестиций. Взнос, призовые и стартовый бюджет настраиваются во вкладке «Экономика».",
    rules: [
      { key: "salary_cap_driver", label: "Зарплата пилота, не более €", def: 6000 },
      { key: "salary_cap_team", label: "Зарплаты команды, не более €", def: 12000 },
      { key: "sponsor_cap", label: "Спонсорские за этап, не более €", def: 12000 },
      { key: "invest_cost", label: "Уровень инвестиций, €", def: 10000 },
      { key: "invest_bonus", label: "Доход с уровня за этап, €", def: 500 },
      { key: "invest_bonus_cap", label: "Доход с инвестиций за этап, не более €", def: 4500 },
    ],
  },
  {
    title: "Порядок",
    note: "Ноль отключает правило.",
    rules: [
      { key: "team_max_drivers", label: "Пилотов в команде", def: 0, hint: "Ноль: у каждой команды свой лимит" },
      { key: "contract_warn_days", label: "Предупреждать о конце контракта за, дней", def: 3 },
      { key: "results_lock_days", label: "Закрывать протокол через, дней", def: 7, hint: "Если по этапу нет открытых протестов" },
      { key: "weekly_digest", label: "Сводка недели в Discord (1 вкл, 0 выкл)", def: 1 },
    ],
  },
];

type Season = { id: string; name: string; rules: Record<string, number> | null; points_table: number[]; points_table_endurance: number[] };
type Ev = { id: string; round: number; title: string; status: string; results_published_at: string | null; results_locked_at: string | null };

const list = (s: string) => s.split(/[,\s]+/).map((x) => Number(x.replace(/[^\d.]/g, ""))).filter((n) => n > 0);

export function LeagueRulesAdmin() {
  const { data, error, reload } = useQuery(async () => {
    const seasons = await must(supabase.from("seasons").select("id, name, is_active, starts_on, rules, points_table, points_table_endurance").order("starts_on", { ascending: false })) as (Season & { is_active: boolean })[];
    const season = seasons.find((s) => s.is_active) ?? seasons[0] ?? null;
    const events = season ? await must(supabase.from("events").select("id, round, title, status, results_published_at, results_locked_at").eq("season_id", season.id).order("round")) as Ev[] : [];
    return { season, events };
  });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  if (error) return <Empty>Ошибка: {error}. Примените миграцию 0042.</Empty>;
  if (!data) return <Loading />;
  if (!data.season) return <Empty>Сначала создайте сезон во вкладке «Календарь».</Empty>;
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try { await fn(); setMsg({ ok: true, t: ok }); reload(); } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
  };

  return (
    <div className="space-y-10">
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</p>}
      <RulesForm key={data.season.id} season={data.season}
        onSave={(patch) => act(() => must(supabase.from("seasons").update(patch).eq("id", data.season!.id)), "Правила сезона сохранены")}
        onTeamSize={() => act(async () => { const n = await rpc<number>("apply_team_size"); if (!n) throw new Error("У всех команд уже такой лимит"); }, "Лимит пилотов применён ко всем командам")} />
      <Protocols events={data.events} onToggle={(ev, locked) => act(() => rpc("set_results_lock", { ev: ev.id, locked }), locked ? `Протокол этапа «${ev.title}» закрыт` : `Протокол этапа «${ev.title}» открыт для правок`)} />
    </div>
  );
}

function RulesForm({ season, onSave, onTeamSize }: { season: Season; onSave: (patch: Partial<Season>) => void; onTeamSize: () => void }) {
  const [f, setF] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(season.rules ?? {}).map(([k, v]) => [k, String(v)])));
  const [pts, setPts] = useState(season.points_table.join(", "));
  const [ptsE, setPtsE] = useState(season.points_table_endurance.join(", "));
  const changed = GROUPS.flatMap((g) => g.rules).filter((r) => f[r.key] !== undefined && f[r.key] !== "" && Number(f[r.key]) !== r.def).length;

  const save = () => {
    const rules: Record<string, number> = {};
    for (const r of GROUPS.flatMap((g) => g.rules)) {
      const v = (f[r.key] ?? "").replace(",", ".").trim();
      if (v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0) rules[r.key] = Number(v);
    }
    onSave({ rules, points_table: list(pts), points_table_endurance: list(ptsE) });
  };

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold">Правила сезона «{season.name}»</h3>
          <p className="text-sm text-dim">
            Эти числа база берёт при каждом расчёте этапа. Пустое поле означает значение регламента 1.2, оно показано серым.
            Уже опубликованные этапы пересчитываются только при повторной публикации.
          </p>
        </div>
        <span className="timing text-xs text-dim">{changed ? `Изменено правил: ${changed}` : "Всё по регламенту"}</span>
      </div>

      <div className="space-y-6">
        <div className="rounded-xl border border-line p-4">
          <h4 className="font-bold">Очки</h4>
          <p className="mb-3 text-xs text-dim">Через запятую по местам: P1, P2 и дальше.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Спринт"><input className={input} value={pts} onChange={(e) => setPts(e.target.value)} /></Field>
            <Field label="Выносливость"><input className={input} value={ptsE} onChange={(e) => setPtsE(e.target.value)} /></Field>
          </div>
        </div>
        {GROUPS.map((g) => (
          <div key={g.title} className="rounded-xl border border-line p-4">
            <h4 className="font-bold">{g.title}</h4>
            <p className="mb-3 text-xs text-dim">{g.note}</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {g.rules.map((r) => {
                const v = f[r.key] ?? "";
                const off = v !== "" && Number(v.replace(",", ".")) !== r.def;
                return (
                  <Field key={r.key} label={r.label}>
                    <input className={`${input} timing ${off ? "border-red-600/60" : ""}`} inputMode="decimal" placeholder={String(r.def)} value={v}
                      onChange={(e) => setF({ ...f, [r.key]: e.target.value.replace(/[^\d.,]/g, "") })} />
                    {r.hint && <span className="mt-1 block text-[11px] text-dim">{r.hint}</span>}
                  </Field>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <button className={btn} onClick={save}>Сохранить правила</button>
        <button className={btnGhost} onClick={() => setF({})}>Вернуть регламент</button>
        <button className={btnGhost} onClick={onTeamSize} title="Сначала сохраните правила">Применить лимит пилотов ко всем командам</button>
      </div>
    </section>
  );
}

function Protocols({ events, onToggle }: { events: Ev[]; onToggle: (ev: Ev, locked: boolean) => void }) {
  const done = events.filter((e) => e.status === "finished");
  return (
    <section>
      <h3 className="text-lg font-bold">Протоколы этапов</h3>
      <p className="mb-3 text-sm text-dim">
        Закрытый протокол нельзя изменить: результаты, квалификация и экипажи защищены от правок и удаления.
        Каждую ночь база сама закрывает протоколы, по которым прошёл срок и нет открытых протестов.
      </p>
      {done.length === 0 ? <Empty>Завершённых этапов пока нет.</Empty> : (
        <div className="divide-y divide-white/5 rounded-xl border border-line">
          {done.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="timing w-10 text-dim">R{e.round}</span>
              <span className="min-w-0 flex-1 truncate font-bold">{e.title}</span>
              <span className={`text-xs ${e.results_locked_at ? "text-emerald-400" : "text-dim"}`}>
                {e.results_locked_at ? `закрыт ${new Date(e.results_locked_at).toLocaleDateString("ru-RU")}` : "открыт для правок"}
              </span>
              <button className={btnGhost} onClick={() => onToggle(e, !e.results_locked_at)}>{e.results_locked_at ? "Открыть" : "Закрыть"}</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
