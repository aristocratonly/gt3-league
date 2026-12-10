"use client";

import { driverName } from "@/lib/name";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AwardsShelf } from "@/components/AwardsShelf";
import { DriverSafety } from "@/components/SafetyRating";
import { supabase, ROLE_LABELS, ROLE_ORDER, type Profile } from "@/lib/supabase";
import type { RaceEvent, Result, Team } from "@/lib/types";
import { computeStats } from "@/lib/stats";
import { flag, fmtDate, fmtLap } from "@/lib/format";
import { countryName } from "@/lib/countries";
import { must, useQuery } from "@/lib/useQuery";
import { LICENSE_TONE } from "@/components/DriverCard";
import { Radar } from "@/components/Radar";
import { CountUp } from "@/components/CountUp";
import { TeamTint } from "@/components/TeamTint";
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
  const [vs, setVs] = useState("avg");
  const { data, error, loading } = useQuery(async () => {
    const profile = await must(supabase.from("profiles").select("*").eq("id", id).maybeSingle()) as Profile | null;
    if (!profile) return null;
    const [team, results, all, contracted, led] = await Promise.all([
      profile.team_id ? must(supabase.from("teams").select("*").eq("id", profile.team_id).maybeSingle()) : null,
      must(supabase.from("results").select("*, events(id, title, round, starts_at, tracks(name))").eq("profile_id", id)),
      must(supabase.from("results").select("*")),
      must(supabase.from("profiles").select("*").eq("is_banned", false).not("team_id", "is", null)),
      must(supabase.from("teams").select("*").eq("owner_id", id).limit(1)),
    ]);
    // средний пилот лиги — пунктир на радаре
    const peers = (contracted as Profile[]).map((x) => ({ p: x, st: computeStats((all as Result[]).filter((r) => r.profile_id === x.id), Number(x.safety_rating), x.stat_overrides) }));
    const avg = peers.length > 1 ? peers[0].st.attrs.map((a, i) => ({ ...a, value: Math.round(peers.reduce((s, x) => s + x.st.attrs[i].value, 0) / peers.length) })) : null;
    const others = peers.filter((x) => x.p.id !== profile.id);
    const best = others.sort((a, b) => b.st.ovr - a.st.ovr)[0] ?? null;
    const mate = profile.team_id ? others.find((x) => x.p.team_id === profile.team_id) ?? null : null;
    return { profile, team: team as Team | null, led: (led as Team[])[0] ?? null, results: results as (Result & { events: RaceEvent })[], avg, best, mate };
  }, [id]);

  if (error) return <Page><Empty>Не удалось загрузить пилота: {error}</Empty></Page>;
  if (loading && !data) return <Page><Loading /></Page>;
  if (!data) return <Page><Empty>Пилот не найден. Возможно, ссылка устарела.</Empty></Page>;

  const { profile: p, team, results, avg, best, mate, led } = data;
  const vsOpts = [
    avg && { k: "avg", label: "Средний пилот", axes: avg, name: "средний пилот лиги" },
    mate && { k: "mate", label: "Напарник", axes: mate.st.attrs, name: driverName(mate.p) },
    best && { k: "best", label: "Сильнейший", axes: best.st.attrs, name: driverName(best.p) },
  ].filter(Boolean) as { k: string; label: string; axes: typeof stats.attrs; name: string }[];
  const cur = vs === "none" ? null : vsOpts.find((o) => o.k === vs) ?? vsOpts[0] ?? null;
  const stats = computeStats(results, Number(p.safety_rating), p.stat_overrides);
  const history = [...results].sort((a, b) => b.events.starts_at.localeCompare(a.events.starts_at));
  const accent = p.accent_color || team?.color_primary || led?.color_primary || LICENSE_TONE[p.license];
  const form = history.slice(0, 10).reverse();

  const links = p.prefs?.hide_socials ? [] : [
    p.discord && { label: "Discord", value: p.discord, href: null },
    p.youtube && { label: "YouTube", value: "Канал", href: p.youtube },
    p.twitch && { label: "Twitch", value: "Стрим", href: p.twitch },
  ].filter(Boolean) as { label: string; value: string; href: string | null }[];
  const fav = [p.favorite_track && `Любимая трасса: ${p.favorite_track}`, p.favorite_car && `Любимая машина: ${p.favorite_car}`].filter(Boolean) as string[];

  return (
    <TeamTint color={accent}>
    <Page>
      {/* Шапка карточки: пилот слева, радар справа */}
      <section className="relative overflow-hidden rounded-3xl border border-line bg-panel">
        <div className="absolute inset-0" style={{ background: `radial-gradient(70% 90% at 100% 0%, ${accent}2e, transparent 65%)` }} />
        <div className="absolute inset-x-0 top-0 h-1" style={{ background: accent }} />
        {p.race_number != null && (
          <span className="timing pointer-events-none absolute -bottom-10 left-2 select-none text-[13rem] font-bold leading-none text-white/[0.035] sm:text-[18rem]">{p.race_number}</span>
        )}
        <div className="relative grid gap-8 p-6 sm:p-10 lg:grid-cols-[1fr_26rem] lg:items-center">
          <div>
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-line bg-night sm:h-28 sm:w-28">
                {p.avatar_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={p.avatar_url} alt="" className="h-full w-full object-cover" />
                  : <span className="grid h-full w-full place-items-center font-display text-4xl text-dim">{driverName(p).slice(0, 1)}</span>}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <LicenseBadge license={p.license} />
                  {p.race_number != null && <span className="timing rounded-md px-1.5 text-sm font-bold text-night" style={{ background: accent }}>#{p.race_number}</span>}
                  {p.country && <span className="text-sm text-dim">{flag(p.country)} {countryName(p.country)}</span>}
                </div>
                <h1 className="mt-2 text-[2rem] sm:text-5xl">{driverName(p)}</h1>
                <p className="mt-1 text-dim">@{p.username}</p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
              {team ? (
                <Link href={`/teams/view/?id=${team.id}`} className="flex items-center gap-2 rounded-full border border-line bg-night/50 px-3 py-1.5 hover:border-chalk/30">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: team.color_primary }} />{team.name}
                </Link>
              ) : !led && <span className="rounded-full border border-line px-3 py-1.5 text-dim">Свободный агент</span>}
              {led && (
                <Link href={`/teams/view/?id=${led.id}`} className="flex items-center gap-2 rounded-full border border-line bg-night/50 px-3 py-1.5 hover:border-chalk/30">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: led.color_primary }} />Директор {led.name}
                </Link>
              )}
              {ROLE_ORDER.filter((r) => r !== "driver" && p.roles?.includes(r)).map((r) => (
                <span key={r} className="rounded-full bg-white/5 px-3 py-1.5 text-dim">{ROLE_LABELS[r]}</span>
              ))}
            </div>

            {p.bio && <p className="mt-5 max-w-xl leading-relaxed text-chalk/85">{p.bio}</p>}

            <div className="mt-6 flex flex-wrap gap-2">
              {me && me.id !== p.id && <Link href={`/drivers/compare/?a=${me.id}&b=${p.id}`} className="rounded-full bg-chalk px-4 py-2 text-sm font-bold text-night hover:bg-white">Сравнить со мной</Link>}
              {me?.id === p.id && <Link href="/settings/" className="rounded-full bg-chalk px-4 py-2 text-sm font-bold text-night hover:bg-white">Редактировать карточку</Link>}
              {links.map((l) => l.href && /^https?:\/\//.test(l.href)
                ? <a key={l.label} href={l.href} target="_blank" rel="noreferrer" className="rounded-full border border-line px-4 py-2 text-sm hover:border-chalk/30">{l.label}</a>
                : <span key={l.label} className="rounded-full border border-line px-4 py-2 text-sm">{l.label}: {l.value}</span>)}
            </div>
          </div>

          <div className="mx-auto w-full max-w-sm">
            <Radar key={cur?.k ?? "none"} axes={stats.attrs} center={stats.ovr} color={accent} compare={cur?.axes} compareLabel={cur?.name} />
            {vsOpts.length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5 text-xs">
                <span className="self-center pr-1 text-dim">Пунктир:</span>
                {[...vsOpts, { k: "none", label: "Скрыть" }].map((o) => (
                  <button key={o.k} onClick={() => setVs(o.k)}
                    className={`rounded-full px-3 py-1.5 transition ${(cur?.k ?? "none") === o.k ? "bg-chalk text-night" : "border border-line text-dim hover:text-chalk"}`}>{o.label}</button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Ключевые цифры одной полосой */}
        <dl className="relative grid grid-cols-4 border-t border-line sm:grid-cols-8">
          {([
            ["Safety Rating", Number(p.safety_rating)],
            ["Рейтинг", p.rating],
            ["Очки", stats.points],
            ["Старты", stats.starts],
            ["Победы", stats.wins],
            ["Подиумы", stats.podiums],
            ["Поулы", stats.poles],
            ["Сходы", stats.dnf],
          ] as const).map(([l, v], i) => (
            <div key={l} className={`px-4 py-4 ${i % 4 ? "border-l" : ""} ${i >= 4 ? "border-t sm:border-t-0" : ""} border-line sm:border-l sm:first:border-l-0`}>
              <dd className="timing text-xl font-bold sm:text-2xl"><CountUp value={Number(v)} decimals={l === "Safety Rating" ? 2 : 0} /></dd>
              <dt className="mt-0.5 text-xs text-dim">{l}</dt>
            </div>
          ))}
        </dl>
      </section>

      {/* Форма: последние десять стартов */}
      {form.length > 0 && (
        <section className="mt-4 rounded-2xl border border-line bg-panel p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base">Форма</h2>
            <span className="text-xs text-dim">последние {form.length} старт.</span>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {form.map((r) => {
              const pos = r.status === "finished" ? r.finish_position : null;
              const cls = pos === 1 ? "bg-caution text-night" : pos && pos <= 3 ? "bg-chalk text-night" : pos && Number(r.points) > 0 ? "bg-pb/15 text-pb" : pos ? "bg-white/5 text-dim" : "bg-red-600/15 text-red-400";
              return (
                <Link key={r.id} href={`/events/view/?id=${r.event_id}`} title={`${r.events.title}: ${pos ? `P${pos}` : r.status.toUpperCase()}`}
                  className={`timing grid h-11 w-11 place-items-center rounded-lg text-sm font-bold transition hover:scale-105 ${cls}`}>
                  {pos ? pos : r.status.toUpperCase()}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {me?.id === p.id && <MyTeamBlock />}
      {team && <DriverLivery teamId={team.id} teamName={team.name} />}

      <AwardsShelf profileId={p.id} />

      <DriverSafety profileId={p.id} sr={Number(p.safety_rating)} license={p.license} starts={results.filter((r) => r.status !== "dns").length} />

      {(p.traits?.length || p.personality || p.past_results?.length || fav.length) ? (
        <div className="mt-10 grid gap-4 lg:grid-cols-2">
          <section className="spot rounded-2xl border border-line bg-panel p-6">
            <h2 className="mb-4 text-lg">О пилоте</h2>
            {!!p.traits?.length && (
              <div className="mb-4 flex flex-wrap gap-2">
                {p.traits.map((t) => <span key={t} className="rounded-full border border-line bg-night/50 px-3 py-1 text-sm">{t}</span>)}
              </div>
            )}
            {p.personality && <p className="whitespace-pre-line leading-relaxed text-chalk/80">{p.personality}</p>}
            {fav.length > 0 && <ul className="mt-4 space-y-1 text-sm text-dim">{fav.map((f) => <li key={f}>{f}</li>)}</ul>}
          </section>
          {!!p.past_results?.length && (
            <section className="spot rounded-2xl border border-line bg-panel p-6">
              <h2 className="mb-4 text-lg">Прошлые лиги</h2>
              <ul className="divide-y divide-line">
                {p.past_results.map((r, i) => (
                  <li key={i} className="flex flex-wrap items-baseline gap-x-3 py-2.5">
                    <span className="font-semibold">{r.league}</span>
                    {r.season && <span className="text-sm text-dim">{r.season}</span>}
                    {r.achievement && <span className="ml-auto text-sm text-chalk/80">{r.achievement}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      ) : null}

      <h2 className="mb-4 mt-12 text-xl">История гонок</h2>
      {history.length === 0 ? <Empty>Пилот ещё не выходил на старт. История появится после первого этапа.</Empty> : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-panel"><table className="w-full text-sm">
          <thead className="text-left">
            <tr><th className="px-4 py-3">Дата</th><th>Этап</th><th>Старт</th><th>Финиш</th><th>Лучший круг</th><th>Инциденты</th><th className="px-4 text-right">Очки</th></tr>
          </thead>
          <tbody>
            {history.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-4 py-2.5 text-dim">{fmtDate(r.events.starts_at)}</td>
                <td><Link href={`/events/view/?id=${r.event_id}`} className="hover:text-red-400">{r.events.title}</Link></td>
                <td className="timing">{r.grid_position ?? "—"}</td>
                <td className="timing font-bold">{r.status === "finished" ? `P${r.finish_position}` : r.status.toUpperCase()}</td>
                <td className="timing">{fmtLap(r.best_lap_ms)}</td>
                <td className="timing">{r.incidents}</td>
                <td className="timing px-4 text-right font-bold">{Number(r.points)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </Page>
    </TeamTint>
  );
}
