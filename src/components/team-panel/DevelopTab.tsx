"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { AREAS, INVEST_COST } from "@/lib/teamExtras";
import { eur } from "@/lib/economy";
import { Empty, Loading } from "@/components/ui";
import { btn } from "@/components/admin/common";
import { Section, type TeamCtx } from "./shared";

/** Развитие команды: инвестиции в три направления, каждое до третьего уровня. */
export function DevelopTab({ ctx }: { ctx: TeamCtx }) {
  const { team, season, canEdit } = ctx;
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { data, error, reload } = useQuery(async () => {
    if (!season) return null;
    const [inv, tx] = await Promise.all([
      must(supabase.from("team_investments").select("area, level").eq("team_id", team.id).eq("season_id", season.id)),
      must(supabase.from("team_transactions").select("amount, kind").eq("team_id", team.id).eq("season_id", season.id)),
    ]);
    const t = tx as { amount: number; kind: string }[];
    return {
      levels: new Map((inv as { area: string; level: number }[]).map((x) => [x.area, x.level])),
      balance: t.reduce((s, x) => s + Number(x.amount), 0),
      bonus: t.filter((x) => x.kind === "bonus").reduce((s, x) => s + Number(x.amount), 0),
      spentInv: -t.filter((x) => x.kind === "investment").reduce((s, x) => s + Number(x.amount), 0),
    };
  }, [team.id, season?.id]);

  if (!season) return <Empty>Нет активного сезона</Empty>;
  if (error) return <Empty>Ошибка: {error}. Примените миграцию 0028.</Empty>;
  if (!data) return <Loading />;

  const buy = async (area: string) => {
    setBusy(area); setMsg(null);
    try { const l = await rpc<number>("invest", { t: team.id, a: area }); setMsg({ ok: true, t: `Готово, уровень ${l}.` }); reload(); }
    catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    setBusy(null);
  };

  return (
    <div>
      <Section title="Развитие команды">
        <p className="mb-5 max-w-2xl text-sm text-white/55">
          Каждый уровень стоит 10 000 € и приносит 500 € с каждого завершённого этапа, начиная со следующего после покупки; всего не больше 4 500 € за этап. Вложения действуют до конца сезона. С начала сезона вложено {eur(data.spentInv)}, бонусы уже вернули {eur(data.bonus)}.
          Бюджет сейчас {eur(data.balance)}.{data.balance < 0 && " Команда в минусе: новые контракты не подписываются, пока бюджет не выйдет в плюс."}
        </p>
        <div className="grid gap-4 lg:grid-cols-3">
          {AREAS.map((a) => {
            const lvl = data.levels.get(a.key) ?? 0;
            const cost = INVEST_COST[lvl + 1];
            return (
              <div key={a.key} className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-black uppercase italic">{a.name}</h3>
                  <div className="flex gap-1">{[1, 2, 3].map((i) => <span key={i} className={`h-2.5 w-6 rounded-full ${i <= lvl ? "bg-red-600" : "bg-white/10"}`} />)}</div>
                </div>
                <p className="mt-2 flex-1 text-sm text-white/55">{a.about}</p>
                <div className="mt-4 text-sm">
                  <div className="text-white/45">Сейчас: <span className="font-bold text-white">{lvl ? a.effect(lvl) : "не развито"}</span></div>
                  {lvl < 3 && <div className="text-white/45">Уровень {lvl + 1}: <span className="font-bold text-emerald-400">{a.effect(lvl + 1)}</span></div>}
                </div>
                {canEdit && (lvl < 3 ? (
                  <button className={`${btn} mt-4`} disabled={!!busy || data.balance < cost} onClick={() => buy(a.key)}>
                    {busy === a.key ? "Вкладываем…" : `Вложить ${eur(cost)}`}
                  </button>
                ) : <div className="mt-4 rounded bg-white/5 py-2 text-center text-sm font-bold uppercase text-white/50">Максимум</div>)}
              </div>
            );
          })}
        </div>
        {msg && <p className={`mt-4 text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</p>}
      </Section>
    </div>
  );
}
