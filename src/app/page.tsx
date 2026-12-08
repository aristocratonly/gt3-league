"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { heroScroll } from "@/components/hero/scroll";
import { Unbounded } from "next/font/google";
import { supabase, type Profile } from "@/lib/supabase";
import type { RaceEvent, Result, Team } from "@/lib/types";
import { computeStats } from "@/lib/stats";
import { fmtDateTime, flag } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { startRobloxLogin } from "@/lib/roblox-auth";
import { Countdown } from "@/components/Countdown";
import { DriverCard } from "@/components/DriverCard";
import { NewsCard } from "@/components/NewsCard";
import type { News } from "@/lib/news";

const display = Unbounded({ subsets: ["latin", "cyrillic"], weight: ["500", "800"] });
const CarScene = dynamic(() => import("@/components/hero/CarScene"), { ssr: false });

const CHAPTERS = [
  { at: 0.22, title: "Лицензия растёт вместе с\u00a0вами", text: "Все начинают с Bronze. Чистые гонки и результаты открывают Silver, Gold и Platinum." },
  { at: 0.44, title: "Каждый обгон попадает в\u00a0статистику", text: "Safety Rating, рейтинг и карточка пилота пересчитываются после каждого этапа." },
  { at: 0.66, title: "Команды, контракты, спонсоры", text: "Подписывайте контракты, выполняйте задания спонсоров и боритесь за кубок конструкторов." },
];

/** Прогресс прокрутки первого экрана: пишет в общий объект для 3D и в стили слоёв. */
function useHeroScroll() {
  const section = useRef<HTMLElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const chapters = useRef<(HTMLDivElement | null)[]>([]);
  const fade = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = section.current;
      if (!el) return;
      const total = el.offsetHeight - window.innerHeight;
      const p = Math.min(1, Math.max(0, -el.getBoundingClientRect().top / Math.max(total, 1)));
      heroScroll.p = p;
      if (intro.current) {
        const o = Math.max(0, 1 - p / 0.1);
        intro.current.style.opacity = String(o);
        intro.current.style.transform = `translateY(${-p * 300}px)`;
        intro.current.style.pointerEvents = o < 0.5 ? "none" : "";
      }
      CHAPTERS.forEach((c, i) => {
        const node = chapters.current[i];
        if (!node) return;
        // текст долго держится полностью видимым и только по краям проявляется
        const off = p - c.at;
        const edge = Math.max(0, Math.abs(off) - 0.07) / 0.035;
        const o = Math.max(0, 1 - edge);
        node.style.opacity = String(o * o * (3 - 2 * o));
        node.style.transform = `translateY(${Math.sign(off) * edge * -30}px)`;
      });
      if (fade.current) fade.current.style.opacity = String(Math.max(0, (p - 0.86) / 0.14));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); cancelAnimationFrame(raf); heroScroll.p = 0; };
  }, []);
  return { section, intro, chapters, fade };
}

export default function Home() {
  const { profile } = useAuth();
  const [ready, setReady] = useState(false);
  const { section: heroRef, intro: introRef, chapters: chapterRefs, fade: fadeRef } = useHeroScroll();

  const { data } = useQuery(async () => {
    const [next, season] = await Promise.all([
      must(supabase.from("events").select("*, tracks(*)").eq("status", "scheduled").gt("starts_at", new Date().toISOString()).order("starts_at").limit(1)),
      must(supabase.from("seasons").select("id, name").eq("is_active", true).maybeSingle()),
    ]);
    let leaders: { p: Profile; team: Team | null; results: Result[]; pts: number }[] = [];
    if (season) {
      const evs = await must(supabase.from("events").select("id").eq("season_id", (season as { id: string }).id)) as { id: string }[];
      if (evs.length) {
        const [results, profiles, teams] = await Promise.all([
          must(supabase.from("results").select("*").in("event_id", evs.map((e) => e.id))) as Promise<Result[]>,
          must(supabase.from("profiles").select("*")) as Promise<Profile[]>,
          must(supabase.from("teams").select("*")) as Promise<Team[]>,
        ]);
        leaders = profiles
          .map((p) => {
            const rs = results.filter((r) => r.profile_id === p.id);
            return { p, team: teams.find((t) => t.id === p.team_id) ?? null, results: rs, pts: rs.reduce((s, r) => s + Number(r.points), 0) };
          })
          .filter((x) => x.pts > 0).sort((a, b) => b.pts - a.pts).slice(0, 3);
      }
    }
    return { next: (next as RaceEvent[])[0] ?? null, season: season as { name: string } | null, leaders };
  });

  return (
    <main className="flex-1">
      {/* ===== Первый экран ===== */}
      <section ref={heroRef} className="relative -mt-16 h-[400vh] bg-[#121417]">
       <div className="sticky top-0 h-[100svh] min-h-[640px] overflow-hidden">
        <div className={`absolute inset-0 transition-opacity duration-1000 ${ready ? "opacity-100" : "opacity-0"}`}>
          <CarScene onReady={() => setReady(true)} />
        </div>
        {/* затемнение слева под текст */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#121417] via-[#121417]/60 to-transparent md:via-transparent md:from-[#121417]/85" />

        <div ref={introRef} className="pointer-events-none relative mx-auto flex h-full max-w-7xl flex-col justify-end px-6 pb-24 will-change-transform">
          <h1 className={`${display.className} max-w-2xl text-[clamp(2.2rem,4.4vw,4.2rem)] font-extrabold leading-[0.98] tracking-[-0.03em] hero-rise`}>
            Гонки GT3 по&nbsp;правилам большого автоспорта
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#b9bec6] hero-rise" style={{ "--d": "1.55s" } as React.CSSProperties}>
            International Motorsport Federation — лига в Roblox с сезонами, командами, контрактами
            и лицензиями от Bronze до Platinum.
          </p>
          <div className="pointer-events-auto mt-9 flex flex-wrap gap-3 hero-rise" style={{ "--d": "1.7s" } as React.CSSProperties}>
            {profile ? (
              <Link href="/profile/" className="rounded-md bg-[#d5001c] px-7 py-3.5 font-semibold transition hover:bg-[#ec1230] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                Моя карточка пилота
              </Link>
            ) : (
              <button onClick={startRobloxLogin} className="rounded-md bg-[#d5001c] px-7 py-3.5 font-semibold transition hover:bg-[#ec1230] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                Войти через Roblox
              </button>
            )}
            <Link href="/calendar/" className="rounded-md border border-white/25 px-7 py-3.5 font-semibold transition hover:border-white/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              Календарь сезона
            </Link>
          </div>
        </div>

        <p className="pointer-events-none absolute bottom-8 right-6 hidden text-sm text-[#7c838c] md:block hero-rise" style={{ "--d": "2.6s" } as React.CSSProperties}>
          Потяните машину, чтобы повернуть. Нажмите на точки, чтобы узнать подробности
        </p>

        {/* главы, которые появляются при прокрутке */}
        {CHAPTERS.map((c, i) => (
          <div key={c.title} ref={(n) => { chapterRefs.current[i] = n; }} className="pointer-events-none absolute inset-0 opacity-0 will-change-transform">
            <div className="mx-auto flex h-full max-w-7xl flex-col justify-center px-6">
              <p className={`${display.className} text-[#d5001c] text-xl font-extrabold`}>{i + 1}/{CHAPTERS.length}</p>
              <h2 className={`${display.className} mt-4 max-w-xl text-[clamp(2rem,3.6vw,3.4rem)] font-extrabold leading-[1.02] tracking-[-0.03em]`}>{c.title}</h2>
              <p className="mt-5 max-w-md text-lg leading-relaxed text-[#b9bec6]">{c.text}</p>
            </div>
          </div>
        ))}
        <div ref={fadeRef} className="pointer-events-none absolute inset-0 bg-[#121417] opacity-0" />

        {/* поребрик — линия старта */}
        <div className="absolute inset-x-0 bottom-0 h-3" style={{ background: "repeating-linear-gradient(90deg,#d5001c 0 48px,#ededE8 48px 96px)" }} />
       </div>
      </section>

      {/* ===== Следующий этап ===== */}
      {data?.next && (
        <section className="border-b border-white/10 bg-[#121417]">
          <Link href={`/events/view/?id=${data.next.id}`} className="group mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-8 px-6 py-10">
            <div>
              <p className="text-sm text-[#7c838c]">Следующий старт{data.season ? `, ${data.season.name}` : ""}</p>
              <p className={`${display.className} mt-2 text-3xl font-extrabold tracking-tight group-hover:text-[#ff3349]`}>
                {data.next.title}
              </p>
              <p className="mt-1 text-[#b9bec6]">
                {flag(data.next.tracks?.country)} {data.next.tracks?.name}, {fmtDateTime(data.next.starts_at)}
              </p>
            </div>
            <Countdown to={data.next.starts_at} />
          </Link>
        </section>
      )}

      {/* ===== Как выйти на старт ===== */}
      <section className="mx-auto max-w-7xl px-6 py-24">
        <h2 className={`${display.className} max-w-xl text-4xl font-extrabold tracking-tight`}>Как выйти на старт</h2>
        <ol className="mt-12 grid gap-px overflow-hidden rounded-lg bg-white/10 md:grid-cols-3">
          {[
            ["Войдите через Roblox", "Заполните анкету пилота: имя, номер, национальность и прошлый опыт. Вы получите лицензию Bronze и свою карточку."],
            ["Запишитесь на этап", "Выберите гонку в календаре. Можно выступать самостоятельно или подать заявку в команду."],
            ["Дождитесь подтверждения", "Директор гонки проверит заявку и подтвердит участие. После этого откроется ссылка на сервер."],
          ].map(([t, d], i) => (
            <li key={t} className="bg-[#121417] p-8">
              <span className={`${display.className} text-5xl font-extrabold text-[#d5001c]`}>{i + 1}</span>
              <h3 className="mt-6 text-xl font-semibold">{t}</h3>
              <p className="mt-3 leading-relaxed text-[#9aa0a8]">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ===== Новости ===== */}
      <LatestNews font={display.className} />

      {/* ===== Лидеры ===== */}
      {!!data?.leaders.length && (
        <section className="border-t border-white/10 bg-[#0f1113]">
          <div className="mx-auto max-w-7xl px-6 py-24">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2 className={`${display.className} text-4xl font-extrabold tracking-tight`}>Лидеры сезона</h2>
              <Link href="/standings/" className="text-[#b9bec6] underline-offset-4 hover:text-white hover:underline">Вся таблица</Link>
            </div>
            <div className="mt-12 flex flex-wrap justify-center gap-10 md:justify-start">
              {data.leaders.map(({ p, team, results, pts }, i) => (
                <div key={p.id} className="flex flex-col items-center gap-4">
                  <DriverCard profile={p} team={team} stats={computeStats(results, Number(p.safety_rating), p.stat_overrides)} />
                  <p className="text-sm text-[#9aa0a8]"><span className="font-semibold text-white">P{i + 1}</span>, {pts} очков</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <footer className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-4 px-6 py-10 text-sm text-[#7c838c]">
          <span>International Motorsport Federation</span>
          <span>Независимая лига в Roblox. Не связана с Roblox Corporation и автопроизводителями.</span>
          <span className="w-full">
            3D-модель основана на{" "}
            <a className="underline hover:text-white" href="https://sketchfab.com/3d-models/2024-porsche-992-gt3-r-b76c9b2ae2d548c3869426eac4ab8a19" target="_blank" rel="noreferrer">«2024 Porsche 992 GT3 R»</a>{" "}
            от <a className="underline hover:text-white" href="https://sketchfab.com/Tyler_Dave" target="_blank" rel="noreferrer">Dave Love</a>,
            лицензия <a className="underline hover:text-white" href="http://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.
          </span>
        </div>
      </footer>
    </main>
  );
}

function LatestNews({ font }: { font: string }) {
  const { data } = useQuery(async () =>
    must(supabase.from("news").select("*").order("published_at", { ascending: false }).limit(3)) as Promise<News[]>);
  if (!data?.length) return null;
  return (
    <section className="border-t border-white/10">
      <div className="mx-auto max-w-7xl px-6 py-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className={`${font} text-4xl font-extrabold tracking-tight`}>Новости</h2>
          <Link href="/news/" className="text-[#b9bec6] underline-offset-4 hover:text-white hover:underline">Все новости</Link>
        </div>
        <div className="mt-12 grid gap-5 md:grid-cols-3">{data.map((n) => <NewsCard key={n.id} n={n} />)}</div>
      </div>
    </section>
  );
}
