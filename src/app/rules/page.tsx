"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Season } from "@/lib/types";
import { fmtDate } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { Empty, Loading, Page } from "@/components/ui";
import { RuleBody, type RuleSection, type RuleVersion } from "@/components/rules/RuleBody";

export default function RulesPage() {
  const { hasRole } = useAuth();
  const [q, setQ] = useState("");
  const [active, setActive] = useState<number | null>(null);
  const { data, error } = useQuery(async () => {
    const [sections, versions, seasons] = await Promise.all([
      must(supabase.from("rule_sections").select("*").order("num")),
      must(supabase.from("rule_versions").select("*").order("published_at", { ascending: false })),
      must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })),
    ]);
    const ss = seasons as Season[];
    return { sections: sections as RuleSection[], versions: versions as RuleVersion[], season: ss.find((s) => s.is_active) ?? ss[0] ?? null };
  });

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.sections ?? []).filter((x) => !s || x.title.toLowerCase().includes(s) || x.body.toLowerCase().includes(s));
  }, [data, q]);

  // подсветка раздела в оглавлении при прокрутке
  useEffect(() => {
    if (!data) return;
    const obs = new IntersectionObserver((es) => {
      const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setActive(Number(vis.target.getAttribute("data-num")));
    }, { rootMargin: "-20% 0px -70% 0px" });
    document.querySelectorAll("[data-num]").forEach((el) => obs.observe(el));
    // переход по ссылке на пункт после загрузки
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    return () => obs.disconnect();
  }, [data, shown.length]);

  if (error) return <Page><Empty>Ошибка: {error}</Empty></Page>;
  if (!data) return <Page><Loading /></Page>;
  const current = data.versions[0];
  const updated = data.sections.reduce((m, s) => (s.updated_at > m ? s.updated_at : m), "");

  return (
    <>
      <div className="relative overflow-hidden border-b border-white/10">
        <div className="absolute inset-0 bg-[radial-gradient(80%_120%_at_0%_0%,rgba(220,38,38,.25),transparent_60%)]" />
        <div className="absolute inset-0 opacity-[0.04]" style={{ backgroundImage: "repeating-linear-gradient(45deg,#fff 0 12px,transparent 12px 24px)" }} />
        <div className="relative mx-auto max-w-7xl px-6 py-14">
          <div className="text-xs font-bold uppercase tracking-[0.3em] text-red-500">IMF GT3</div>
          <h1 className="mt-2 text-5xl font-black italic uppercase sm:text-6xl">Спортивный регламент</h1>
          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-white/60">
            {current && <span className="rounded-full bg-white/10 px-3 py-1 font-bold text-white">Редакция {current.version}</span>}
            {updated && <span>Обновлено {fmtDate(updated)}</span>}
            <span>· {data.sections.length} разделов</span>
            {hasRole("admin") && <Link href="/admin/?tab=rules" className="rounded-full border border-white/15 px-3 py-1 font-bold hover:bg-white/10">✎ Редактировать</Link>}
          </div>
        </div>
      </div>

      <Page>
        {data.sections.length === 0 ? <Empty>Регламент ещё не опубликован</Empty> : (
          <div className="grid gap-10 lg:grid-cols-[16rem_1fr]">
            <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по регламенту"
                className="mb-4 w-full rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm outline-none focus:border-red-600" />
              <nav className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
                {data.sections.map((s) => (
                  <a key={s.id} href={`#s-${s.num}`}
                    className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${active === s.num ? "bg-red-600/15 font-bold text-white" : "text-white/55 hover:bg-white/5 hover:text-white"} ${shown.includes(s) ? "" : "opacity-30"}`}>
                    <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-md text-xs font-black ${active === s.num ? "bg-red-600" : "bg-white/10"}`}>{s.num}</span>
                    <span className="whitespace-nowrap lg:whitespace-normal">{s.title}</span>
                  </a>
                ))}
                {data.versions.length > 0 && <a href="#changes" className="shrink-0 rounded-lg px-3 py-2 text-sm text-white/55 hover:bg-white/5 hover:text-white">↻ История изменений</a>}
              </nav>
            </aside>

            <div className="min-w-0 max-w-3xl">
              {q && <p className="mb-6 text-sm text-white/50">Найдено разделов: {shown.length}. <button onClick={() => setQ("")} className="underline">Сбросить</button></p>}
              {shown.map((s) => (
                <section key={s.id} id={`s-${s.num}`} data-num={s.num} className="mb-14 scroll-mt-24">
                  <div className="mb-2 flex items-baseline gap-4 border-b border-white/10 pb-3">
                    <span className="text-5xl font-black italic leading-none text-red-600/80">{String(s.num).padStart(2, "0")}</span>
                    <h2 className="text-2xl font-black uppercase italic">{s.title}</h2>
                  </div>
                  <RuleBody body={s.body} season={data.season} highlight={q} />
                </section>
              ))}

              {data.versions.length > 0 && (
                <section id="changes" className="scroll-mt-24 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
                  <h2 className="mb-4 text-xl font-black uppercase">История изменений</h2>
                  <ol className="relative space-y-5 border-l border-white/10 pl-6">
                    {data.versions.map((v, i) => (
                      <li key={v.id} className="relative">
                        <span className={`absolute -left-[1.85rem] top-1 h-3 w-3 rounded-full ${i === 0 ? "bg-red-600 ring-4 ring-red-600/20" : "bg-white/30"}`} />
                        <div className="text-sm"><b>Редакция {v.version}</b> <span className="text-white/40">· {fmtDate(v.published_at)}</span></div>
                        <p className="mt-1 whitespace-pre-line text-sm text-white/65">{v.summary}</p>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
            </div>
          </div>
        )}
      </Page>
    </>
  );
}
