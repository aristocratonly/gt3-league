"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { goalProgress, goalText, type Goal } from "@/lib/teamExtras";
import { eur } from "@/lib/economy";
import { Empty, Loading } from "@/components/ui";
import { btn, btnGhost } from "./common";

/** Цели команд: особые цели решает администрация, итог сезона подводится здесь или при закрытии сезона. */
export function GoalsAdmin() {
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const { data, error, reload } = useQuery(async () => {
    const { data: s } = await supabase.from("seasons").select("id, name, goal_reward").eq("is_active", true).maybeSingle();
    if (!s) return null;
    const goals = await must(supabase.from("team_goal_progress").select("*, teams(name, color_primary)").eq("season_id", s.id).order("team_id")) as (Goal & { teams: { name: string; color_primary: string | null } })[];
    return { season: s as { id: string; name: string; goal_reward: number }, goals };
  });
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try { await fn(); setMsg({ ok: true, t: ok }); reload(); } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
  };
  if (error) return <Empty>Цели команд: {error}. Примените миграцию 0028.</Empty>;
  if (!data) return data === null ? null : <Loading />;

  return (
    <section className="mt-12 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <h2 className="text-xl font-black uppercase italic">Цели команд · {data.season.name}</h2>
          <p className="text-sm text-white/50">Премия за выполненную цель {eur(data.season.goal_reward)}. Итоги подводятся сами при закрытии сезона.</p>
        </div>
        <button className={btnGhost} onClick={() => confirm("Подвести итоги целей сейчас? Премии выплатятся один раз.") && act(async () => { const n = await rpc<number>("settle_team_goals", { s: data.season.id }); return n; }, "Итоги подведены")}>Подвести итоги сейчас</button>
      </div>
      {data.goals.length === 0 ? <p className="mt-4 text-sm text-white/40">Команды ещё не поставили цели.</p> : (
        <div className="mt-4 divide-y divide-white/5">
          {data.goals.map((g) => (
            <div key={g.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="h-5 w-1.5 rounded-full" style={{ background: g.teams?.color_primary ?? "#666" }} />
              <span className="w-32 truncate font-bold">{g.teams?.name}</span>
              <span className="min-w-0 flex-1">{goalText(g)} <span className="text-white/40">· {goalProgress(g).text}</span></span>
              <span className={g.status === "achieved" ? "text-emerald-400" : g.status === "failed" ? "text-red-400" : "text-white/40"}>
                {g.status === "achieved" ? "выполнена" : g.status === "failed" ? "не выполнена" : "в процессе"}
              </span>
              {g.kind === "custom" && g.status === "active" && (
                <>
                  <button className={btn} onClick={() => act(() => rpc("mark_custom_goal", { g: g.id, ok: true }), "Цель засчитана")}>Засчитать</button>
                  <button className={btnGhost} onClick={() => act(() => rpc("mark_custom_goal", { g: g.id, ok: false }), "Цель не засчитана")}>Нет</button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {msg && <p className={`mt-3 text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</p>}
    </section>
  );
}
