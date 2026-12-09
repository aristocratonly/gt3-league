"use client";

import { driverName } from "@/lib/name";

import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AwardsShelf } from "@/components/AwardsShelf";
import { DriverSafety } from "@/components/SafetyRating";
import { supabase, ROLE_LABELS, ROLE_ORDER, type Profile } from "@/lib/supabase";
import type { RaceEvent, Result, Team } from "@/lib/types";
import { computeStats } from "@/lib/stats";
import { flag, fmtDate, fmtLap } from "@/lib/format";
import { countryName } from "@/lib/countries";
import { must, useQuery } from "@/lib/useQuery";
import { DriverCard } from "@/components/DriverCard";
import { Empty, LicenseBadge, Loading, Page } from "@/components/ui";
import { useAuth } from "@/components/AuthProvider";
import { MyTeamBlock } from "@/components/MyTeamBlock";
import { DriverLivery } from "@/components/Liveries";

export default function Wrapper() {
  return <Suspense fallback={<Page><Loading /></Page>}><DriverView /></Suspense>;
}

function DriverView() {
  const id = useSearchParams().get("id") ?? "";
  const { profile: me } = useAuth();
  const { data, error, loading } = useQuery(async () => {
    const profile = await must(supabase.from("profiles").select("*").eq("id", id).maybeSingle()) as Profile | null;
    if (!profile) return null;
    const [team, results] = await Promise.all([
      profile.team_id ? must(supabase.from("teams").select("*").eq("id", profile.team_id).maybeSingle()) : null,
      must(supabase.from("results").select("*, events(id, title, round, starts_at, tracks(name))").eq("profile_id", id)),
    ]);
    return { profile, team: team as Team | null, results: results as (Result & { events: RaceEvent })[] };
  }, [id]);

  if (error) return <Page><Empty>Ошибка: {error}</Empty></Page>;
  if (loading && !data) return <Page><Loading /></Page>;
  if (!data) return <Page><Empty>Пилот не найден</Empty></Page>;

  const { profile: p, team, results } = data;
  const stats = computeStats(results, Number(p.safety_rating), p.stat_overrides);
  const history = [...results].sort((a, b) => b.events.starts_at.localeCompare(a.events.starts_at));

  return (
    <Page>
      <div className="grid gap-12 lg:grid-cols-[auto_1fr]">
        <DriverCard profile={p} team={team} stats={stats} size="lg" link={false} />
        <div>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-5xl font-black italic uppercase">{driverName(p)}</h1>
              <p className="mt-1 text-white/50">@{p.username}</p>
            </div>
            {me && me.id !== p.id && (
              <Link href={`/drivers/compare/?a=${me.id}&b=${p.id}`} className="rounded-full border border-white/15 px-4 py-2 text-xs font-bold uppercase hover:bg-white/10">⇄ Сравнить со мной</Link>
            )}
            {me?.id === p.id && (
              <Link href="/settings/" className="rounded-full border border-white/15 px-4 py-2 text-xs font-bold uppercase hover:bg-white/10">✎ Редактировать</Link>
            )}
          </div>
          {p.bio && <p className="mt-3 max-w-2xl text-lg text-white/80">{p.bio}</p>}
          {(() => {
            const links = p.prefs?.hide_socials ? [] : [
              p.discord && { label: "Discord", value: p.discord, href: null },
              p.youtube && { label: "YouTube", value: "Канал", href: p.youtube },
              p.twitch && { label: "Twitch", value: "Стрим", href: p.twitch },
            ].filter(Boolean) as { label: string; value: string; href: string | null }[];
            const fav = [p.favorite_track && `🏁 ${p.favorite_track}`, p.favorite_car && `🏎️ ${p.favorite_car}`].filter(Boolean);
            if (!links.length && !fav.length) return null;
            return (
              <div className="mt-4 flex flex-wrap gap-2 text-sm">
                {fav.map((f) => <span key={f as string} className="rounded-full bg-white/5 px-3 py-1 text-white/70">{f}</span>)}
                {links.map((l) => l.href && /^https?:\/\//.test(l.href)
                  ? <a key={l.label} href={l.href} target="_blank" rel="noreferrer" className="rounded-full border border-white/15 px-3 py-1 hover:bg-white/10">{l.label} ↗</a>
                  : <span key={l.label} className="rounded-full border border-white/15 px-3 py-1">{l.label}: <b>{l.value}</b></span>)}
              </div>
            );
          })()}
          {me?.id === p.id && <MyTeamBlock />}
          {team && <DriverLivery teamId={team.id} teamName={team.name} />}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <LicenseBadge license={p.license} />
            {ROLE_ORDER.filter((r) => p.roles?.includes(r)).map((r) => (
              <span key={r} className="rounded bg-white/10 px-2.5 py-0.5 text-xs font-bold uppercase">{ROLE_LABELS[r]}</span>
            ))}
            {team && (
              <Link href={`/teams/view/?id=${team.id}`} className="rounded px-2.5 py-0.5 text-xs font-bold uppercase" style={{ background: team.color_primary }}>
                {team.name}
              </Link>
            )}
          </div>
          <div className="mt-8 grid grid-cols-3 gap-3 sm:grid-cols-4">
            {[
              ["Safety Rating", Number(p.safety_rating).toFixed(2)],
              ["Рейтинг", p.rating],
              ["Очки", stats.points],
              ["Старты", stats.starts],
              ["Победы", stats.wins],
              ["Подиумы", stats.podiums],
              ["Поулы", stats.poles],
              ["Сходы", stats.dnf],
            ].map(([l, v]) => (
              <div key={l} className="rounded-xl border border-white/10 bg-white/5 p-4">
                <div className="text-[11px] uppercase tracking-wider text-white/50">{l}</div>
                <div className="mt-1 text-2xl font-black">{v}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <AwardsShelf profileId={p.id} />

      <DriverSafety profileId={p.id} sr={Number(p.safety_rating)} license={p.license} starts={results.filter((r) => r.status !== "dns").length} />

      {(p.traits?.length || p.personality || p.past_results?.length) ? (
        <div className="mt-14 grid gap-8 lg:grid-cols-2">
          <div>
            <h2 className="mb-4 text-2xl font-black italic uppercase">О пилоте</h2>
            {!!p.traits?.length && (
              <div className="mb-4 flex flex-wrap gap-2">
                {p.traits.map((t) => <span key={t} className="rounded-full border border-red-600/50 bg-red-600/10 px-3 py-1 text-sm">{t}</span>)}
              </div>
            )}
            {p.personality && <p className="whitespace-pre-line text-white/70">{p.personality}</p>}
            {p.country && <p className="mt-4 text-sm text-white/50">Национальность: {flag(p.country)} {countryName(p.country)}</p>}
          </div>
          {!!p.past_results?.length && (
            <div>
              <h2 className="mb-4 text-2xl font-black italic uppercase">Прошлые лиги</h2>
              <div className="space-y-2">
                {p.past_results.map((r, i) => (
                  <div key={i} className="flex items-baseline gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-3">
                    <span className="font-bold">{r.league}</span>
                    {r.season && <span className="text-sm text-white/40">{r.season}</span>}
                    {r.achievement && <span className="ml-auto text-sm text-white/70">{r.achievement}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : null}

      <h2 className="mt-14 mb-4 text-2xl font-black italic uppercase">История гонок</h2>
      {history.length === 0 ? <Empty>Пилот ещё не стартовал</Empty> : (
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-white/40">
            <tr><th className="py-2">Дата</th><th>Этап</th><th>Старт</th><th>Финиш</th><th>Лучший круг</th><th>Инц.</th><th className="text-right">Очки</th></tr>
          </thead>
          <tbody>
            {history.map((r) => (
              <tr key={r.id} className="border-t border-white/5 hover:bg-white/5">
                <td className="py-2.5 text-white/50">{fmtDate(r.events.starts_at)}</td>
                <td><Link href={`/events/view/?id=${r.event_id}`} className="hover:text-red-500">R{r.events.round} · {r.events.title}</Link></td>
                <td>{r.grid_position ?? "—"}</td>
                <td className="font-bold">{r.status === "finished" ? `P${r.finish_position}` : r.status.toUpperCase()}</td>
                <td className="font-mono">{fmtLap(r.best_lap_ms)}</td>
                <td>{r.incidents}</td>
                <td className="text-right font-bold">{Number(r.points)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </Page>
  );
}
