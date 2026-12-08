"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { GOAL_DEFS, goalProgress, goalText, type Goal, type GoalKind } from "@/lib/teamExtras";
import { eur } from "@/lib/economy";
import { Empty, Loading } from "@/components/ui";
import { btn, input } from "@/components/admin/common";
import { Section, type TeamCtx } from "./shared";

export function GoalCard({ g, onDelete }: { g: Goal; onDelete?: () => void }) {
  const pr = goalProgress(g);
  const done = g.status === "achieved", failed = g.status === "failed";
  const col = done ? "#34d399" : failed ? "#f87171" : g.on_track ? "#34d399" : "#eab308";
  return (
    <div className={`rounded-2xl border p-4 ${done ? "border-emerald-500/40 bg-emerald-500/[0.06]" : failed ? "border-red-500/30 bg-red-500/[0.04]" : "border-white/10 bg-white/[0.03]"}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-bold">{goalText(g)}</div>
          <div className="mt-0.5 text-xs text-white/45">{done ? "Выполнена" : failed ? "Не выполнена" : g.on_track ? "Идёт по плану" : "Пока не выполняется"} · {pr.text}</div>
        </div>
        {onDelete && <button onClick={onDelete} className="text-sm text-white/30 hover:text-red-400">Убрать</button>}
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-white/10"><div className="h-full rounded-full transition-all" style={{ width: `${pr.pct}%`, background: col }} /></div>
    </div>
  );
}

/** Цели сезона: директор ставит до пяти, после первого этапа они фиксируются. */
export function GoalsTab({ ctx }: { ctx: TeamCtx }) {
  const { team, season, canEdit } = ctx;
  const [kind, setKind] = useState<GoalKind>("constructors_top");
  const [param, setParam] = useState("3");
  const [title, setTitle] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const { data, error, reload } = useQuery(async () => {
    if (!season) return null;
    const [goals, locked] = await Promise.all([
      must(supabase.from("team_goal_progress").select("*").eq("team_id", team.id).eq("season_id", season.id).order("created_at")),
      rpc<boolean>("goals_locked", { s: season.id }),
    ]);
    return { goals: goals as Goal[], locked };
  }, [team.id, season?.id]);

  if (!season) return <Empty>Нет активного сезона</Empty>;
  if (error) return <Empty>Ошибка: {error}. Примените миграцию 0028.</Empty>;
  if (!data) return <Loading />;
  const def = GOAL_DEFS.find((d) => d.kind === kind)!;
  const reward = (season as { goal_reward?: number }).goal_reward ?? 50000;
  const editable = canEdit && !data.locked;

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try { await fn(); setMsg({ ok: true, t: ok }); reload(); } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
  };

  return (
    <div>
      <Section title={`Цели на сезон ${season.name}`}>
        <p className="mb-5 max-w-2xl text-sm text-white/55">
          Цели видны всем на странице команды. За каждую выполненную лига платит премию {eur(reward)} по итогам сезона.
          {data.locked ? " Сезон начался, цели зафиксированы." : " Пока не опубликован первый этап, цели можно менять."}
        </p>
        {data.goals.length === 0 ? <Empty>Цели ещё не поставлены</Empty> : (
          <div className="grid gap-3 md:grid-cols-2">
            {data.goals.map((g) => <GoalCard key={g.id} g={g} onDelete={editable ? () => act(() => rpc("delete_team_goal", { g: g.id }), "Цель убрана") : undefined} />)}
          </div>
        )}
      </Section>
      {editable && data.goals.length < 5 && (
        <Section title="Новая цель">
          <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:flex-row sm:flex-wrap sm:items-end">
            <select className={`${input} sm:max-w-sm`} value={kind} onChange={(e) => { const k = e.target.value as GoalKind; setKind(k); setParam(String(GOAL_DEFS.find((d) => d.kind === k)?.def ?? "")); }}>
              {GOAL_DEFS.map((d) => <option key={d.kind} value={d.kind}>{d.label}</option>)}
            </select>
            {def.param ? (
              <input className={`${input} sm:w-32`} type="number" step={def.step ?? 1} min={0} value={param} onChange={(e) => setParam(e.target.value)} placeholder={def.param} />
            ) : (
              <input className={`${input} sm:flex-1`} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Например: вывести пилота академии в основной состав" maxLength={140} />
            )}
            <button className={btn} onClick={() => act(() => rpc("set_team_goal", { t: team.id, k: kind, p: def.param ? Number(param) : null, ttl: def.param ? null : title }), "Цель поставлена")}>Поставить</button>
          </div>
        </Section>
      )}
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</p>}
    </div>
  );
}
