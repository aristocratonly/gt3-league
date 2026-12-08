"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { RaceEvent } from "@/lib/types";
import { driverName } from "@/lib/name";
import { fmtLap } from "@/lib/format";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";

const card = "mb-8 rounded-2xl border border-white/10 bg-white/[0.03] p-5";

/** Результаты квалификации — когда решётка опубликована. */
export function QualifyingBlock({ ev }: { ev: RaceEvent }) {
  const { data } = useQuery(async () => {
    if (!ev.quali_published_at) return [];
    return (await must(supabase.from("qualifying").select("*, profiles(*)").eq("event_id", ev.id).order("position"))) as { position: number; lap_ms: number | null; profiles: Profile }[];
  }, [ev.id, ev.quali_published_at]);
  if (!data?.length) return null;
  const pole = data[0]?.lap_ms;
  return (
    <section className={card}>
      <h2 className="mb-1 text-lg font-black uppercase italic">Квалификация</h2>
      <p className="mb-4 text-sm text-white/50">Поул-позиция у {driverName(data[0].profiles)}{pole ? `, ${fmtLap(pole)}` : ""}.</p>
      <ol className="grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
        {data.map((q) => (
          <li key={q.profiles.id} className="flex items-center gap-3 border-b border-white/5 py-1.5">
            <span className={`w-7 font-black ${q.position === 1 ? "text-violet-400" : "text-white/40"}`}>P{q.position}</span>
            <Link href={`/drivers/view/?id=${q.profiles.id}`} className="flex-1 truncate hover:underline">{driverName(q.profiles)}</Link>
            <span className="font-mono text-white/60">{q.lap_ms ? fmtLap(q.lap_ms) : "—"}</span>
            <span className="w-16 text-right font-mono text-xs text-white/35">{q.lap_ms && pole && q.position > 1 ? `+${((q.lap_ms - pole) / 1000).toFixed(3)}` : ""}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Голосование болельщиков за пилота дня: 48 часов после публикации результатов. */
export function DriverOfDay({ ev, drivers }: { ev: RaceEvent; drivers: Profile[] }) {
  const { profile } = useAuth();
  const [err, setErr] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const { data, reload } = useQuery(async () => {
    const [votes, award] = await Promise.all([
      must(supabase.from("dotd_votes").select("voter_id, profile_id").eq("event_id", ev.id)),
      must(supabase.from("profile_awards").select("profile_id, note").eq("event_id", ev.id).eq("award_code", "driver_of_day").maybeSingle()),
    ]);
    return { votes: votes as { voter_id: string; profile_id: string }[], award: award as { profile_id: string; note: string | null } | null };
  }, [ev.id]);
  if (ev.status !== "finished" || !ev.results_published_at || !data || drivers.length === 0) return null;
  const until = +new Date(ev.results_published_at) + 48 * 3600e3;
  const open = !ev.dotd_awarded && now < until;
  const total = data.votes.length;
  const count = (id: string) => data.votes.filter((v) => v.profile_id === id).length;
  const mine = data.votes.find((v) => v.voter_id === profile?.id)?.profile_id;
  const winner = data.award ? drivers.find((d) => d.id === data.award!.profile_id) : null;

  if (!open) {
    if (!winner) return null;
    return (
      <section className={`${card} flex items-center gap-4 border-amber-400/30 bg-gradient-to-r from-amber-500/10 to-transparent`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={winner.avatar_url ?? undefined} alt="" className="h-14 w-14 rounded-full bg-white/10" />
        <div>
          <div className="text-xs font-bold uppercase tracking-widest text-amber-300">Пилот дня</div>
          <Link href={`/drivers/view/?id=${winner.id}`} className="text-xl font-black italic hover:underline">{driverName(winner)}</Link>
          <div className="text-sm text-white/50">Выбор болельщиков · {count(winner.id)} из {total} голосов</div>
        </div>
      </section>
    );
  }

  const sorted = [...drivers].sort((a, b) => count(b.id) - count(a.id));
  return (
    <section className={card}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-black uppercase italic">Пилот дня</h2>
        <span className="text-xs text-white/40">Голосование открыто до {new Date(until).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} · {total} голосов</span>
      </div>
      <p className="mb-4 text-sm text-white/55">Кто запомнился вам больше всех в этой гонке? Победитель голосования получит награду «Пилот дня» в профиль.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {sorted.map((d) => {
          const n = count(d.id), pct = total ? Math.round((n / total) * 100) : 0;
          return (
            <button key={d.id} disabled={!profile}
              onClick={async () => { setErr(null); try { await rpc("vote_dotd", { ev: ev.id, driver: d.id }); reload(); } catch (e) { setErr((e as Error).message); } }}
              className={`relative overflow-hidden rounded-xl border px-4 py-2.5 text-left text-sm transition disabled:cursor-default ${mine === d.id ? "border-amber-400/60" : "border-white/10 hover:border-white/30"}`}>
              <span className="absolute inset-y-0 left-0 bg-amber-400/10" style={{ width: `${pct}%` }} />
              <span className="relative flex items-center justify-between gap-3">
                <span className="truncate font-bold">{driverName(d)}{mine === d.id && <span className="ml-2 text-xs font-normal text-amber-300">ваш голос</span>}</span>
                <span className="font-mono text-white/50">{pct}%</span>
              </span>
            </button>
          );
        })}
      </div>
      {!profile && <p className="mt-3 text-xs text-white/40">Войдите на сайт, чтобы проголосовать.</p>}
      {err && <p className="mt-3 text-xs text-red-400">{err}</p>}
    </section>
  );
}

/** Прогноз на подиум: до старта, только спринт. */
export function PodiumPrediction({ ev, drivers }: { ev: RaceEvent; drivers: Profile[] }) {
  const { profile } = useAuth();
  const [pick, setPick] = useState<[string, string, string] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [now] = useState(() => Date.now());
  const { data, reload } = useQuery(async () => {
    if (!profile) return null;
    return (await must(supabase.from("predictions").select("*").eq("event_id", ev.id).eq("profile_id", profile.id).maybeSingle())) as { p1: string; p2: string; p3: string; points: number | null; exact: number | null } | null;
  }, [ev.id, profile?.id]);
  if (ev.race_type !== "sprint") return null;
  const open = ev.status === "scheduled" && +new Date(ev.starts_at) > now;
  const name = (id?: string) => { const d = drivers.find((x) => x.id === id); return d ? driverName(d) : "—"; };

  if (!open) {
    if (!data) return null;
    return (
      <section className={card}>
        <h2 className="mb-2 text-lg font-black uppercase italic">Ваш прогноз</h2>
        <p className="text-sm text-white/60">1. {name(data.p1)} · 2. {name(data.p2)} · 3. {name(data.p3)}</p>
        {data.points != null && <p className="mt-2 text-sm"><span className="font-black text-emerald-400">{data.points} очк.</span> <span className="text-white/45">· угадано мест: {data.exact}</span></p>}
        <Link href="/predictions/" className="mt-3 inline-block text-xs text-white/50 hover:text-white">Таблица прогнозистов →</Link>
      </section>
    );
  }
  if (drivers.length < 3) return null;
  const cur = pick ?? (data ? [data.p1, data.p2, data.p3] as [string, string, string] : ["", "", ""] as [string, string, string]);
  const set = (i: number, v: string) => { const n = [...cur] as [string, string, string]; n[i] = v; setPick(n); };

  return (
    <section className={card}>
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-black uppercase italic">Прогноз на подиум</h2>
        <Link href="/predictions/" className="text-xs text-white/50 hover:text-white">Таблица прогнозистов →</Link>
      </div>
      <p className="mb-4 text-sm text-white/55">Угадайте тройку призёров. Точное место приносит три очка, пилот на подиуме, но не на своей ступени, — одно. Прогноз можно менять до старта.</p>
      {!profile ? <p className="text-sm text-white/40">Войдите на сайт, чтобы сделать прогноз.</p> : (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <label key={i} className="text-xs uppercase tracking-wider text-white/40">{i + 1} место
                <select value={cur[i]} onChange={(e) => set(i, e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-black px-3 py-2 text-sm normal-case tracking-normal text-white">
                  <option value="">— выберите —</option>
                  {drivers.filter((d) => !cur.some((c, j) => j !== i && c === d.id)).map((d) => <option key={d.id} value={d.id}>{driverName(d)}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-3">
            <button disabled={cur.some((c) => !c)} className="rounded bg-red-600 px-4 py-2 text-sm font-bold uppercase hover:bg-red-500 disabled:opacity-40"
              onClick={async () => { setMsg(null); try { await rpc("predict_podium", { ev: ev.id, a: cur[0], b: cur[1], c: cur[2] }); setMsg({ ok: true, t: "Прогноз сохранён" }); reload(); } catch (e) { setMsg({ ok: false, t: (e as Error).message }); } }}>
              {data ? "Обновить прогноз" : "Сохранить прогноз"}
            </button>
            {msg && <span className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</span>}
          </div>
        </>
      )}
    </section>
  );
}

/** Ссылка YouTube/Twitch → адрес для встраивания. */
export function embedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = typeof window !== "undefined" ? window.location.hostname : "localhost";
    if (/youtu\.be$/.test(u.hostname)) return `https://www.youtube.com/embed/${u.pathname.slice(1)}`;
    if (/youtube\.com$/.test(u.hostname)) {
      const id = u.searchParams.get("v") ?? u.pathname.match(/\/(live|embed|shorts)\/([\w-]+)/)?.[2];
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (/twitch\.tv$/.test(u.hostname)) {
      const ch = u.pathname.split("/").filter(Boolean)[0];
      return ch ? `https://player.twitch.tv/?channel=${ch}&parent=${host}&muted=true` : null;
    }
  } catch { /* не ссылка */ }
  return null;
}

/** Блок трансляции этапа: встроенный плеер, если ссылка YouTube/Twitch. */
export function StreamBlock({ ev }: { ev: RaceEvent }) {
  const [now] = useState(() => Date.now());
  if (!ev.stream_url) return null;
  const src = embedUrl(ev.stream_url);
  const start = +new Date(ev.starts_at);
  const live = ev.status === "live" || (ev.status === "scheduled" && now >= start - 15 * 60e3 && now < start + 4 * 3600e3);
  const label = live ? "Прямой эфир" : ev.status === "finished" ? "Запись трансляции" : "Трансляция";
  return (
    <section className={`${card} overflow-hidden p-0`}>
      <div className="flex items-center gap-3 px-5 py-3">
        {live && <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />}
        <h2 className="text-lg font-black uppercase italic">{label}</h2>
        {!live && ev.status === "scheduled" && <span className="text-sm text-white/45">начнётся к старту, {new Date(start).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</span>}
        <a href={ev.stream_url} target="_blank" rel="noreferrer" className="ml-auto text-sm text-white/50 hover:text-white">Открыть отдельно ↗</a>
      </div>
      {src ? (
        <div className="aspect-video w-full bg-black">
          <iframe src={src} title="Трансляция" className="h-full w-full" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        </div>
      ) : (
        <p className="px-5 pb-4 text-sm text-white/55">Трансляция идёт на внешней площадке — откройте её по ссылке выше.</p>
      )}
    </section>
  );
}
