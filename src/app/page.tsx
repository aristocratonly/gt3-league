"use client";

import { useState } from "react";

import Link from "next/link";
import { supabase, type Profile } from "@/lib/supabase";
import type { ConstructorRow, RaceEvent, Result, Team } from "@/lib/types";
import { RACE_TYPE_LABEL } from "@/lib/types";
import { fmtDate, fmtDateTime, fmtLap, flag } from "@/lib/format";
import { driverName } from "@/lib/name";
import { must, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { startRobloxLogin } from "@/lib/roblox-auth";
import { Countdown } from "@/components/Countdown";
import { HeroStage, type GridSlot } from "@/components/HeroStage";
import { driverCode } from "@/components/DriverCard";
import type { News } from "@/lib/news";

/** Порядок на решётке: по Кубку конструкторов, до первых очков по алфавиту. */
function buildGrid(teams: Team[], cons: { team_id: string; total_points: number | string }[], roster: { role: string; profiles: Profile }[]): GridSlot[] {
  const pts = new Map(cons.map((c) => [c.team_id, Number(c.total_points)]));
  return teams.filter((t) => t.status === "active")
    .map((t) => ({
      team: t, pts: pts.get(t.id) ?? 0,
      drivers: roster.filter((r) => r.role === "driver" && r.profiles?.team_id === t.id)
        .map((r) => ({ id: r.profiles.id, code: driverCode(r.profiles), number: r.profiles.race_number })),
    }))
    .sort((a, b) => b.pts - a.pts || a.team.name.localeCompare(b.team.name));
}

type Row = { p: Profile; team: Team | null; pts: number; wins: number };

export default function Home() {
  const { profile } = useAuth();
  const { data } = useQuery(async () => {
    const now = new Date().toISOString();
    const [next, season, last, news, teams, tracks, pilots, roster] = await Promise.all([
      must(supabase.from("events").select("*, tracks(*)").eq("status", "scheduled").gt("starts_at", now).order("starts_at").limit(1)),
      must(supabase.from("seasons").select("id, name, starts_on").eq("is_active", true).maybeSingle()),
      must(supabase.from("events").select("*, tracks(*)").eq("status", "finished").order("starts_at", { ascending: false }).limit(1)),
      must(supabase.from("news").select("*").order("published_at", { ascending: false }).limit(3)),
      must(supabase.from("teams").select("*")),
      must(supabase.from("tracks").select("slug, name, country").eq("kind", "road").not("slug", "is", null)),
      supabase.from("profiles").select("id", { count: "exact", head: true }).not("team_id", "is", null).then((r) => r.count ?? 0),
      must(supabase.from("contracts").select("role, profiles!contracts_profile_id_fkey(*)").eq("status", "active")),
    ]);
    const tm = new Map((teams as Team[]).map((t) => [t.id, t]));
    const s = season as { id: string; name: string; starts_on: string | null } | null;
    const tr = tracks as { slug: string; name: string; country: string | null }[];
    const featured = tr.length ? tr[Math.floor(Date.now() / 86400000) % tr.length] : null;
    const day = tr.length ? Math.floor(Date.now() / 86400000) % tr.length : 0;
    let tower: Row[] = [];
    let cons: (ConstructorRow & { team: Team | undefined })[] = [];
    let rounds = { done: 0, total: 0 };
    if (s) {
      const evs = await must(supabase.from("events").select("id, status").eq("season_id", s.id)) as { id: string; status: string }[];
      rounds = { done: evs.filter((e) => e.status === "finished").length, total: evs.length };
      if (evs.length) {
        const [results, profiles, cs] = await Promise.all([
          must(supabase.from("results").select("profile_id, points, finish_position, status").in("event_id", evs.map((e) => e.id))) as Promise<Result[]>,
          must(supabase.from("profiles").select("*").eq("is_banned", false)) as Promise<Profile[]>,
          must(supabase.from("constructors_standings").select("*").eq("season_id", s.id).order("total_points", { ascending: false }).limit(5)) as Promise<ConstructorRow[]>,
        ]);
        tower = profiles.map((p) => {
          const rs = results.filter((r) => r.profile_id === p.id);
          return { p, team: p.team_id ? tm.get(p.team_id) ?? null : null, pts: rs.reduce((a, r) => a + Number(r.points), 0), wins: rs.filter((r) => r.status === "finished" && r.finish_position === 1).length };
        }).filter((x) => x.pts > 0).sort((a, b) => b.pts - a.pts || b.wins - a.wins).slice(0, 10);
        cons = cs.map((c) => ({ ...c, team: tm.get(c.team_id) }));
      }
    }
    const lastEv = (last as RaceEvent[])[0] ?? null;
    let podium: (Result & { profiles: Profile })[] = [];
    if (lastEv) {
      podium = await must(supabase.from("results").select("*, profiles(*)").eq("event_id", lastEv.id).order("finish_position")) as (Result & { profiles: Profile })[];
    }
    return { next: (next as RaceEvent[])[0] ?? null, season: s, tower, cons, rounds, last: lastEv, podium, news: news as News[], tm, featured, tracks: tr, day, grid: buildGrid(teams as Team[], cons, roster as unknown as { role: string; profiles: Profile }[]), daysLeft: s?.starts_on ? Math.max(0, Math.ceil((new Date(s.starts_on).getTime() - Date.now()) / 86400000)) : 0, pilots: pilots as number, teamsN: (teams as Team[]).length };
  });

  const next = data?.next;
  const seasonStart = !next && data?.season?.starts_on && new Date(data.season.starts_on) > new Date() ? data.season.starts_on : null;
  const [pick, setPick] = useState<number | null>(null);
  const n = data?.tracks.length ?? 0;
  const track = n ? data!.tracks[(((pick ?? data!.day) % n) + n) % n] : null;
  const leader = data?.tower[0]?.pts ?? 0;
  const fastest = data?.podium.filter((r) => r.best_lap_ms).sort((a, b) => a.best_lap_ms! - b.best_lap_ms!)[0];

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
      <HeroStage
        eyebrow={<>
          {data?.season ? (next ? `Сезон ${data.season.name} · этап ${next.round}${data.rounds.total ? ` из ${data.rounds.total}` : ""}` : `Сезон ${data.season.name}`) : "IMF GT3"}
          {next && <span className="ml-2 rounded-full border border-line px-2 py-0.5 text-xs text-chalk">{RACE_TYPE_LABEL[next.race_type]}</span>}
        </>}
        title={!data ? <span className="block h-[2.1em] w-4/5 animate-pulse rounded-2xl bg-white/[0.04]" /> : next ? next.title : seasonStart ? "Гонки GT3 по правилам большого автоспорта" : "Гонки GT3 в Roblox"}
        text={!data ? <span className="block h-12 w-full max-w-md animate-pulse rounded-xl bg-white/[0.03]" /> : next ? <p>{flag(next.tracks?.country)} {next.tracks?.name} · {fmtDateTime(next.starts_at)}</p>
          : <p>{seasonStart
            ? `Сезон стартует ${new Date(seasonStart).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }).replace(/\s?г\.$/, " года")}. Календарь этапов появится, когда его утвердит администрация, а пока можно собрать команду и заполнить карточку пилота.`
            : "Следующий этап появится в календаре, как только его утвердит администрация."}</p>}
        countdown={next ? { to: next.starts_at, label: "До старта этапа" } : seasonStart ? { to: seasonStart, label: "До старта сезона" } : null}
        actions={<>
          {next && <Link href={`/events/view/?id=${next.id}`} className="rounded-full bg-red-600 px-6 py-3 font-bold transition hover:bg-red-500">{profile ? "Записаться на этап" : "Страница этапа"}</Link>}
          {!profile && <button onClick={startRobloxLogin} className={`rounded-full px-6 py-3 font-bold transition ${next ? "border border-line bg-night/60 hover:border-chalk/40" : "bg-red-600 hover:bg-red-500"}`}>Войти через Roblox</button>}
          {profile && <Link href={`/drivers/view/?id=${profile.id}`} className="rounded-full border border-line bg-night/60 px-6 py-3 font-bold transition hover:border-chalk/40">Моя карточка</Link>}
          <Link href="/teams/" className="px-2 py-3 font-semibold text-dim transition hover:text-chalk">Паддок →</Link>
        </>}
        grid={data?.grid ?? []}
        gridTitle={data?.cons.length ? "Кубок конструкторов" : "Стартовая решётка сезона"}
        ranked={!!data?.cons.length}
        track={next?.tracks?.slug ? { slug: next.tracks.slug, name: next.tracks.name } : track}
        trackLabel={next ? "Трасса этапа" : "Трасса дня"}
        onPrev={!next && n > 1 ? () => setPick((x) => (x ?? data!.day) - 1) : undefined}
        onNext={!next && n > 1 ? () => setPick((x) => (x ?? data!.day) + 1) : undefined}
        stats={data ? [
          { label: "команд", value: data.teamsN },
          { label: "пилотов с контрактом", value: data.pilots },
          { label: next ? "этапов в сезоне" : "дней до старта", value: next ? data.rounds.total : data.daysLeft },
        ] : []}
      />

      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {/* Табло чемпионата */}
        <section className="spot flex flex-col overflow-hidden rounded-3xl border border-line bg-panel">
          <div className="flex items-baseline justify-between px-5 pb-3 pt-5">
            <h2 className="text-base">Личный зачёт</h2>
            <span className="text-xs text-dim">{data ? `после ${data.rounds.done} эт.` : ""}</span>
          </div>
          <ol className="flex-1">
            {!data ? Array.from({ length: 8 }, (_, i) => <li key={i} className="mx-5 my-2 h-8 animate-pulse rounded bg-white/[0.03]" />)
              : data.tower.length === 0 ? <li className="px-5 py-10 text-sm leading-relaxed text-dim">Табло заполнится после первого этапа: здесь будут позиции пилотов и отставание от лидера в очках.</li>
              : data.tower.map((r, i) => (
                <li key={r.p.id}>
                  <Link href={`/drivers/view/?id=${r.p.id}`} title={driverName(r.p)}
                    className="group flex items-center gap-3 border-t border-line/60 px-5 py-2 transition hover:bg-white/[0.03]">
                    <span className={`timing w-5 text-right text-sm ${i === 0 ? "text-chalk" : "text-dim"}`}>{i + 1}</span>
                    <span className="h-5 w-1 rounded-full" style={{ background: r.team?.color_primary ?? "#475569" }} />
                    <span className="timing w-12 font-bold">{driverCode(r.p)}</span>
                    <span className="min-w-0 flex-1 truncate text-sm text-dim group-hover:text-chalk">{driverName(r.p)}</span>
                    <span className="timing text-sm">{i === 0 ? `${r.pts}` : `+${leader - r.pts}`}</span>
                  </Link>
                </li>
              ))}
          </ol>
          <Link href="/standings/" className="border-t border-line px-5 py-3 text-sm font-semibold text-dim transition hover:text-chalk">Таблицы чемпионата</Link>
        </section>

        {/* Последний этап */}
        <section className="spot rounded-3xl border border-line bg-panel p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base">Последний этап</h2>
            {data?.last && <span className="text-xs text-dim">{fmtDate(data.last.starts_at)}</span>}
          </div>
          {!data?.last ? <p className="mt-6 text-sm text-dim">Результаты появятся после первой гонки.</p> : (
            <Link href={`/events/view/?id=${data.last.id}`} className="group mt-3 block">
              <p className="font-semibold group-hover:text-red-400">{data.last.title}</p>
              <ol className="mt-4 space-y-2">
                {data.podium.filter((r) => r.status === "finished" && r.finish_position && r.finish_position <= 3).map((r) => {
                  const t = r.team_id ? data.tm.get(r.team_id) : null;
                  return (
                    <li key={r.id} className="flex items-center gap-3">
                      <span className={`timing grid h-7 w-7 place-items-center rounded-md text-sm font-bold ${r.finish_position === 1 ? "bg-chalk text-night" : "bg-white/5"}`}>{r.finish_position}</span>
                      <span className="h-4 w-1 rounded-full" style={{ background: t?.color_primary ?? "#475569" }} />
                      <span className="flex-1 truncate">{driverName(r.profiles)}</span>
                      <span className="timing text-sm text-dim">{Number(r.points)}</span>
                    </li>
                  );
                })}
              </ol>
              {fastest && (
                <p className="mt-4 flex items-center gap-2 border-t border-line pt-3 text-sm text-dim">
                  <span className="h-2 w-2 rounded-full bg-best" /> Лучший круг: <span className="text-chalk">{driverName(fastest.profiles)}</span>
                  <span className="timing ml-auto text-best">{fmtLap(fastest.best_lap_ms)}</span>
                </p>
              )}
            </Link>
          )}
        </section>

        {/* Кубок конструкторов */}
        <section className="spot rounded-3xl border border-line bg-panel p-5">
          <h2 className="text-base">Кубок конструкторов</h2>
          {!data?.cons.length ? <p className="mt-6 text-sm text-dim">Командные очки появятся после первого этапа.</p> : (
            <ol className="mt-4 space-y-3">
              {data.cons.map((c, i) => {
                const max = Number(data.cons[0].total_points) || 1;
                return (
                  <li key={c.team_id}>
                    <Link href={`/teams/view/?id=${c.team_id}`} className="group block">
                      <div className="flex items-baseline justify-between text-sm">
                        <span className="truncate group-hover:text-red-400"><span className="timing mr-2 text-dim">{i + 1}</span>{c.team?.name ?? "Команда"}</span>
                        <span className="timing">{Number(c.total_points)}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/5">
                        <div className="h-full rounded-full" style={{ width: `${(Number(c.total_points) / max) * 100}%`, background: c.team?.color_primary ?? "#64748b" }} />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* Новости */}
        <section className="spot rounded-3xl border border-line bg-panel p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base">Новости</h2>
            <Link href="/news/" className="text-xs text-dim hover:text-chalk">Все новости</Link>
          </div>
          {!data?.news.length ? <p className="mt-6 text-sm text-dim">Новостей пока нет.</p> : (
            <ul className="mt-3 divide-y divide-line/70">
              {data.news.map((n) => (
                <li key={n.id}>
                  <Link href={`/news/view/?id=${n.id}`} className="group block py-3">
                    <p className="text-xs text-dim">{fmtDate(n.published_at)}</p>
                    <p className="mt-0.5 font-semibold leading-snug group-hover:text-red-400">{n.title}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {!profile && (
        <section className="mt-4 grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-3">
          {[
            ["Войдите через Roblox", "Заполните анкету пилота и получите лицензию Bronze и свою карточку."],
            ["Найдите команду", "Подайте заявку в команду на сайте или оставьте анкету через кнопку в Discord."],
            ["Выходите на старт", "Запишитесь на этап в календаре, дождитесь допуска и ссылки на сервер."],
          ].map(([t, d], i) => (
            <div key={t} className="bg-panel p-6">
              <p className="timing text-sm text-red-400">Шаг {i + 1}</p>
              <h3 className="mt-2 font-semibold">{t}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-dim">{d}</p>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
