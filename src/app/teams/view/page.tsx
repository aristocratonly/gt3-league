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
import { TeamTint } from "@/components/TeamTint";
import { CountUp } from "@/components/CountUp";
import { AREAS } from "@/lib/teamExtras";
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
    const season = await must(supabase.from("seasons").select("id").eq("is_active", true).maybeSingle()) as { id: string } | null;
    const [roster, results, manager, invest] = await Promise.all([
      must(supabase.from("profiles").select("*").eq("team_id", id)),
      must(supabase.from("results").select("*, events(id, title, round, starts_at)").eq("team_id", id)),
      team.owner_id ? must(supabase.from("profiles").select("*").eq("id", team.owner_id).maybeSingle()) : null,
      season ? must(supabase.from("team_investments").select("area, level").eq("team_id", id).eq("season_id", season.id)) : [],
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
      invest: invest as { area: string; level: number }[],
    };
  }, [id]);

  if (error) return <Page><Empty>Ошибка: {error}</Empty></Page>;
  if (loading && !data) return <Page><Loading /></Page>;
  if (!data) return <Page><Empty>Команда не найдена</Empty></Page>;

  const { team: t, roster, results, allResults, manager, invest } = data;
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

  const lead = roster.find((p) => p.race_number != null);
  const level = (k: string) => invest.filter((x) => x.area === k).reduce((m, x) => Math.max(m, x.level), 0);

  return (
    <TeamTint color={t.color_primary}>
      {/* Гараж: машина в ливрее команды стоит в боксе */}
      <section className="relative overflow-hidden border-b border-line">
        <div aria-hidden className="absolute inset-0 opacity-60" style={{ backgroundImage: "repeating-linear-gradient(90deg, rgb(255 255 255 / .025) 0 1px, transparent 1px 120px)" }} />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-[38%] bg-gradient-to-b from-transparent to-black/30" />
        <p aria-hidden className="pointer-events-none absolute inset-x-0 top-[18%] select-none text-center font-display text-[clamp(4rem,14vw,12rem)] font-bold leading-none text-transparent [-webkit-text-stroke:1px_rgb(255_255_255/.07)]">
          {(t.short_name ?? t.name).toUpperCase()}
        </p>

        <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-16">
          <div className="flex flex-wrap items-start gap-5">
            <TeamEmblem team={t} size={80} className="h-14 w-14 shrink-0 sm:h-20 sm:w-20" />
            <div className="min-w-0 flex-1 basis-56">
              <h1 className="break-words text-3xl sm:text-5xl">{t.name}</h1>
              <p className="mt-1 text-dim">{t.car_brand ?? "Машина не указана"}</p>
              {t.logo_url && t.logo_description && <p className="mt-2 max-w-prose break-words text-sm text-dim">{t.logo_description}</p>}
              {manager && (
                <Link href={`/drivers/view/?id=${manager.id}`} className="mt-3 inline-flex items-center gap-2 rounded-full border border-line bg-night/50 px-3 py-1.5 text-sm hover:border-chalk/30">
                  <span className="text-dim">Директор</span> {driverName(manager)}
                </Link>
              )}
            </div>
            <dl className="flex w-full gap-8 sm:w-auto sm:text-right">
              {([["очков", points], ["побед", wins], ["пилотов", roster.length]] as const).map(([l, v]) => (
                <div key={l}><dd className="timing text-3xl font-bold sm:text-4xl"><CountUp value={v} /></dd><dt className="text-xs text-dim">{l}</dt></div>
              ))}
            </dl>
          </div>

        </div>
      </section>

      <Page>
        <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
          <section>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl">В боксе</h2>
              {canApply && !msg && (
                <button onClick={apply} className="rounded-full bg-red-600 px-4 py-2 text-sm font-bold text-night hover:brightness-110">Подать заявку</button>
              )}
              {msg && <span className="text-sm text-dim">{msg}</span>}
            </div>
            {roster.length === 0 ? <Empty>Бокс пока пуст: команда набирает пилотов.</Empty> : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {roster.map((p) => (
                  <DriverCard key={p.id} profile={p} team={t}
                    stats={computeStats(allResults.filter((r) => r.profile_id === p.id), Number(p.safety_rating), p.stat_overrides)} />
                ))}
              </div>
            )}
          </section>

          <aside className="space-y-4">
            <section className="rounded-2xl border border-line bg-panel p-5">
              <h2 className="text-base">Мастерские</h2>
              <p className="mt-1 text-xs text-dim">Развитие команды в этом сезоне, до трёх уровней.</p>
              <ul className="mt-4 space-y-4">
                {AREAS.map((a) => {
                  const l = level(a.key);
                  return (
                    <li key={a.key} title={a.about}>
                      <div className="flex justify-between text-sm"><span>{a.name}</span><span className="timing text-dim">{l} / 3</span></div>
                      <div className="mt-1.5 grid grid-cols-3 gap-1">
                        {[1, 2, 3].map((n) => <span key={n} className="h-1.5 rounded-full" style={{ background: n <= l ? t.color_primary : "var(--color-line)" }} />)}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section className="rounded-2xl border border-line bg-panel p-5">
              <h2 className="text-base">Паспорт машины</h2>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-dim">Модель</dt><dd className="text-right">{t.car_brand ?? "не указана"}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-dim">Номер ведущего</dt><dd className="timing">{lead?.race_number ?? "—"}</dd></div>
                <div className="flex items-center justify-between gap-3"><dt className="text-dim">Цвета ливреи</dt>
                  <dd className="flex gap-1.5"><span className="h-4 w-4 rounded-full border border-line" style={{ background: t.color_primary }} /><span className="h-4 w-4 rounded-full border border-line" style={{ background: t.color_secondary }} /></dd></div>
              </dl>
            </section>
          </aside>
        </div>

        <h2 className="mb-4 mt-12 text-xl">Результаты</h2>
        {events.length === 0 ? <Empty>Команда ещё не набирала очков</Empty> : (
          <div className="overflow-x-auto rounded-2xl border border-line bg-panel"><table className="w-full text-sm">
            <thead className="text-left">
              <tr><th className="px-4 py-3">Дата</th><th>Этап</th><th>Лучший финиш</th><th className="px-4 text-right">Очки</th></tr>
            </thead>
            <tbody>
              {events.map(({ ev, pts, best }) => (
                <tr key={ev.id} className="border-t">
                  <td className="px-4 py-2.5 text-dim">{fmtDate(ev.starts_at)}</td>
                  <td><Link href={`/events/view/?id=${ev.id}`} className="hover:text-red-500">R{ev.round} · {ev.title}</Link></td>
                  <td className="timing font-bold">{best ? `P${best}` : "—"}</td>
                  <td className="timing px-4 text-right font-bold">{pts}</td>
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
    </TeamTint>
  );
}
