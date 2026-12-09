"use client";

import { driverName } from "@/lib/name";

import Link from "next/link";
import { TeamEmblem } from "@/components/TeamEmblem";
import { TeamFinanceBlock } from "@/components/TeamFinanceBlock";
import { TeamSafetyBlock } from "@/components/SafetyRating";
import { TeamGoalsPublic, TeamPressFeed } from "@/components/TeamPublicExtras";
import { TeamLiveries } from "@/components/Liveries";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabase, type Profile } from "@/lib/supabase";
import type { RaceEvent, Result, Team } from "@/lib/types";
import { computeStats } from "@/lib/stats";
import { fmtDate } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { DriverCard } from "@/components/DriverCard";
import { Empty, Loading, Page } from "@/components/ui";

export default function Wrapper() {
  return <Suspense fallback={<Page><Loading /></Page>}><TeamView /></Suspense>;
}

function TeamView() {
  const id = useSearchParams().get("id") ?? "";
  const { profile: me } = useAuth();
  const [msg, setMsg] = useState<string | null>(null);

  const { data, error, loading } = useQuery(async () => {
    const team = await must(supabase.from("teams").select("*").eq("id", id).maybeSingle()) as Team | null;
    if (!team) return null;
    const [roster, results, manager] = await Promise.all([
      must(supabase.from("profiles").select("*").eq("team_id", id)),
      must(supabase.from("results").select("*, events(id, title, round, starts_at)").eq("team_id", id)),
      team.owner_id ? must(supabase.from("profiles").select("*").eq("id", team.owner_id).maybeSingle()) : null,
    ]);
    const ids = (roster as Profile[]).map((p) => p.id);
    const allResults = ids.length
      ? await must(supabase.from("results").select("*").in("profile_id", ids)) as Result[]
      : [];
    return {
      team,
      roster: roster as Profile[],
      results: results as (Result & { events: RaceEvent })[],
      allResults,
      manager: manager as Profile | null,
    };
  }, [id]);

  if (error) return <Page><Empty>Ошибка: {error}</Empty></Page>;
  if (loading && !data) return <Page><Loading /></Page>;
  if (!data) return <Page><Empty>Команда не найдена</Empty></Page>;

  const { team: t, roster, results, allResults, manager } = data;
  const points = results.reduce((s, r) => s + Number(r.points), 0);
  const wins = results.filter((r) => r.finish_position === 1).length;

  // результаты по этапам
  const byEvent = new Map<string, { ev: RaceEvent; pts: number; best: number | null }>();
  for (const r of results) {
    const cur = byEvent.get(r.event_id) ?? { ev: r.events, pts: 0, best: null };
    cur.pts += Number(r.points);
    if (r.finish_position && (cur.best == null || r.finish_position < cur.best)) cur.best = r.finish_position;
    byEvent.set(r.event_id, cur);
  }
  const events = [...byEvent.values()].sort((a, b) => b.ev.starts_at.localeCompare(a.ev.starts_at));

  const canApply = me && !me.team_id && !roster.some((p) => p.id === me.id);
  const apply = async () => {
    const { error } = await supabase.rpc("apply_to_team", { t: t.id });
    setMsg(error ? error.message : "Заявка отправлена владельцу команды. Ответ появится в вашем профиле.");
  };

  return (
    <>
      <div className="relative overflow-hidden border-b border-white/10">
        <div className="absolute inset-0 opacity-30" style={{ background: `linear-gradient(120deg, ${t.color_primary}, transparent 60%)` }} />
        <div className="relative mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-8 sm:gap-6 sm:px-6 sm:py-12">
          <TeamEmblem team={t} size={96} className="h-16 w-16 shrink-0 sm:h-24 sm:w-24" />
          <div className="min-w-0">
            <h1 className="break-words text-3xl font-black italic uppercase sm:text-5xl">{t.name}</h1>
            <p className="mt-1 text-white/60">{t.car_brand ?? "Марка не указана"}{manager && <> · Владелец: <Link href={`/drivers/view/?id=${manager.id}`} className="underline">{driverName(manager)}</Link></>}</p>
          </div>
          <div className="flex w-full gap-8 sm:ml-auto sm:w-auto sm:text-right">
            <div><div className="text-4xl font-black">{points}</div><div className="text-xs uppercase text-white/50">очков</div></div>
            <div><div className="text-4xl font-black">{wins}</div><div className="text-xs uppercase text-white/50">побед</div></div>
            <div><div className="text-4xl font-black">{roster.length}</div><div className="text-xs uppercase text-white/50">пилотов</div></div>
          </div>
        </div>
      </div>

      <Page>
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-2xl font-black italic uppercase">Состав</h2>
          {canApply && !msg && (
            <button onClick={apply} className="rounded bg-red-600 px-4 py-2 text-sm font-bold uppercase hover:bg-red-500">Подать заявку</button>
          )}
          {msg && <span className="text-sm text-white/60">{msg}</span>}
        </div>
        {roster.length === 0 ? <Empty>В команде пока нет пилотов</Empty> : (
          <div className="flex flex-wrap gap-8">
            {roster.map((p) => (
              <DriverCard key={p.id} profile={p} team={t}
                stats={computeStats(allResults.filter((r) => r.profile_id === p.id), Number(p.safety_rating), p.stat_overrides)} />
            ))}
          </div>
        )}

        <h2 className="mt-14 mb-4 text-2xl font-black italic uppercase">Результаты</h2>
        {events.length === 0 ? <Empty>Команда ещё не набирала очков</Empty> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-white/40">
              <tr><th className="py-2">Дата</th><th>Этап</th><th>Лучший финиш</th><th className="text-right">Очки</th></tr>
            </thead>
            <tbody>
              {events.map(({ ev, pts, best }) => (
                <tr key={ev.id} className="border-t border-white/5 hover:bg-white/5">
                  <td className="py-2.5 text-white/50">{fmtDate(ev.starts_at)}</td>
                  <td><Link href={`/events/view/?id=${ev.id}`} className="hover:text-red-500">R{ev.round} · {ev.title}</Link></td>
                  <td className="font-bold">{best ? `P${best}` : "—"}</td>
                  <td className="text-right font-bold">{pts}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        <TeamFinanceBlock teamId={t.id} />
        <TeamSafetyBlock teamId={t.id} />
        <TeamLiveries teamId={t.id} color={t.color_primary} />
        <TeamGoalsPublic teamId={t.id} />
        <TeamPressFeed teamId={t.id} color={t.color_primary} />
      </Page>
    </>
  );
}
