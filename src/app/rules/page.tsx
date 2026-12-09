"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Season } from "@/lib/types";
import { fmtDate } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { Empty, Loading, Page } from "@/components/ui";
import { buildRefs, docOf, FALLBACK_DOC, RuleBody, type RuleDoc, type RuleSection, type RuleVersion } from "@/components/rules/RuleBody";

export default function RulesPage() {
  const [q, setQ] = useState("");
  // документ из адреса: /rules/?doc=judicial#judicial-p-22-5 (до загрузки данных страница всё равно показывает «Загрузка…»)
  const [doc, setDoc] = useState<string | null>(() => (typeof window === "undefined" ? null : new URLSearchParams(location.search).get("doc")));
  const [active, setActive] = useState<number | null>(null);
  const jump = useRef<string | null>(typeof window === "undefined" ? null : location.hash.slice(1) || null);
  const { data, error } = useQuery(async () => {
    const [sections, versions, seasons, docs] = await Promise.all([
      must(supabase.from("rule_sections").select("*").order("num")),
      must(supabase.from("rule_versions").select("*").order("published_at", { ascending: false })),
      must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })),
      supabase.from("rule_docs").select("*").order("num"),
    ]);
    const ss = seasons as Season[];
    const dd = (docs.data as RuleDoc[] | null)?.length ? (docs.data as RuleDoc[]) : [FALLBACK_DOC];
    return { docs: dd, sections: sections as RuleSection[], versions: versions as RuleVersion[], season: ss.find((s) => s.is_active) ?? ss[0] ?? null };
  });

  const cur = data?.docs.find((d) => d.slug === doc) ?? data?.docs[0] ?? null;
  const hl = q.trim().toLowerCase();
  const match = useCallback((s: RuleSection) => !hl || s.title.toLowerCase().includes(hl) || s.body.toLowerCase().includes(hl), [hl]);
  const docSections = useMemo(() => (data?.sections ?? []).filter((s) => cur && docOf(s) === cur.slug), [data, cur]);
  const shown = useMemo(() => docSections.filter(match), [docSections, match]);
  const hits = useMemo(() => {
    const m = new Map<string, number>();
    if (hl) for (const s of data?.sections ?? []) if (match(s)) m.set(docOf(s), (m.get(docOf(s)) ?? 0) + 1);
    return m;
  }, [data, hl, match]);
  const refs = useMemo(() => buildRefs(data?.docs ?? [], data?.sections ?? [], cur?.slug ?? ""), [data, cur]);

  const flash = (id: string, smooth = true) => {
    const el = document.getElementById(id);
    if (!el) return false;
    el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    el.classList.add("bg-red-600/10", "ring-1", "ring-red-600/30");
    setTimeout(() => el.classList.remove("bg-red-600/10", "ring-1", "ring-red-600/30"), 2500);
    return true;
  };

  const open = (slug: string, anchor?: string) => {
    history.replaceState(null, "", `?doc=${slug}${anchor ? `#${anchor}` : ""}`);
    if (slug === cur?.slug) { if (anchor) flash(anchor); else window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    jump.current = anchor ?? null;
    setDoc(slug);
    if (!anchor) window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // прокрутка к пункту после загрузки или смены документа
  useEffect(() => {
    if (data && jump.current && flash(jump.current, false)) jump.current = null;
  }, [data, cur]);

  // подсветка главы в оглавлении при прокрутке
  useEffect(() => {
    if (!data) return;
    const obs = new IntersectionObserver((es) => {
      const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setActive(Number(vis.target.getAttribute("data-num")));
    }, { rootMargin: "-20% 0px -70% 0px" });
    document.querySelectorAll("[data-num]").forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [data, cur, shown.length]);

  if (error) return <Page><Empty>Ошибка: {error}</Empty></Page>;
  if (!data || !cur) return <Page><Loading /></Page>;

  const multi = data.docs.length > 1;
  const edition = cur.edition.split("·").map((x) => x.trim()).filter(Boolean);
  const curIdx = data.docs.indexOf(cur);
  const next = data.docs[curIdx + 1];
  const prev = data.docs[curIdx - 1];
  const sid = (n: number) => `${cur.slug}-s-${n}`;

  return (
    <>
      <div className="relative overflow-hidden border-b border-white/10">
        <div className="absolute inset-0 bg-[radial-gradient(80%_120%_at_0%_0%,rgba(220,38,38,.25),transparent_60%)]" />
        <div className="absolute inset-0 opacity-[0.04]" style={{ backgroundImage: "repeating-linear-gradient(45deg,#fff 0 12px,transparent 12px 24px)" }} />
        <div className="relative mx-auto max-w-7xl px-6 pb-8 pt-14">
          <div className="text-xs font-bold uppercase tracking-[0.3em] text-red-500">IMF GT3 · {multi ? "Пакет регламентов" : "Регламент"}</div>
          <h1 className="mt-2 text-[1.65rem] font-black italic uppercase leading-tight sm:text-5xl lg:text-6xl">{cur.title}</h1>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-white/60">
            {edition.map((e) => (
              <span key={e} className={`rounded-full px-3 py-1 font-bold ${/проект/i.test(e) ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30" : "bg-white/10 text-white"}`}>{e}</span>
            ))}
            {!edition.length && data.versions[0] && <span className="rounded-full bg-white/10 px-3 py-1 font-bold text-white">Редакция {data.versions[0].version}</span>}
            <span className="px-1">{docSections.length} глав</span>
          </div>
          {cur.preamble && <p className="mt-5 max-w-3xl text-sm leading-relaxed text-white/50">{cur.preamble}</p>}

          {multi && (
            <nav className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {data.docs.map((d) => {
                const on = d.slug === cur.slug;
                const n = hits.get(d.slug);
                return (
                  <button key={d.slug} onClick={() => open(d.slug)}
                    className={`group relative rounded-xl border px-3 py-3 text-left transition ${on ? "border-red-600 bg-red-600/15" : "border-white/10 bg-black/30 hover:border-white/30"} ${hl && !n ? "opacity-40" : ""}`}>
                    <div className={`font-mono text-[11px] font-black tracking-wider ${on ? "text-red-400" : "text-white/40"}`}>{d.code}</div>
                    <div className="mt-0.5 text-sm font-bold leading-tight">{d.short}</div>
                    {hl && n ? <span className="absolute right-2 top-2 rounded-full bg-yellow-400/20 px-1.5 text-[10px] font-bold text-yellow-300">{n}</span> : null}
                  </button>
                );
              })}
            </nav>
          )}
        </div>
      </div>

      <Page>
        {docSections.length === 0 ? <Empty>Регламент ещё не опубликован</Empty> : (
          <div className="grid gap-10 lg:grid-cols-[16rem_1fr]">
            <aside className="min-w-0 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по всем документам"
                className="mb-4 w-full rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm outline-none focus:border-red-600" />
              <div className="mb-2 hidden px-3 text-[10px] font-bold uppercase tracking-widest text-white/35 lg:block">{cur.code} · Содержание</div>
              <nav className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
                {docSections.map((s) => (
                  <a key={s.id} href={`#${sid(s.num)}`}
                    className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${active === s.num ? "bg-red-600/15 font-bold text-white" : "text-white/55 hover:bg-white/5 hover:text-white"} ${shown.includes(s) ? "" : "opacity-30"}`}>
                    <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-md text-xs font-black ${active === s.num ? "bg-red-600" : "bg-white/10"}`}>{s.num}</span>
                    <span className="whitespace-nowrap lg:whitespace-normal">{s.title}</span>
                  </a>
                ))}
                {data.versions.length > 0 && <a href="#changes" className="shrink-0 rounded-lg px-3 py-2 text-sm text-white/55 hover:bg-white/5 hover:text-white">↻ История редакций</a>}
              </nav>
            </aside>

            <div className="min-w-0 max-w-3xl">
              {hl && (
                <p className="mb-6 text-sm text-white/50">
                  {shown.length ? `В этом документе найдено глав: ${shown.length}. ` : "В этом документе ничего не найдено. "}
                  {[...hits].filter(([d]) => d !== cur.slug).map(([d, n]) => {
                    const x = data.docs.find((y) => y.slug === d);
                    return x ? <button key={d} onClick={() => open(d)} className="mr-2 rounded-full bg-white/10 px-2 py-0.5 text-white hover:bg-white/20">{x.short}: {n}</button> : null;
                  })}
                  <button onClick={() => setQ("")} className="underline">Сбросить</button>
                </p>
              )}
              {shown.map((s) => (
                <section key={s.id} id={sid(s.num)} data-num={s.num} className="mb-14 scroll-mt-24">
                  <div className="mb-2 flex items-baseline gap-4 border-b border-white/10 pb-3">
                    <span className="text-5xl font-black italic leading-none text-red-600/80">{String(s.num).padStart(2, "0")}</span>
                    <h2 className="text-2xl font-black uppercase italic">{s.title}</h2>
                  </div>
                  <RuleBody body={s.body} season={data.season} highlight={q} idPrefix={multi ? cur.slug : ""} refs={multi ? refs : undefined} onRef={open} />
                </section>
              ))}

              {multi && (
                <div className="mb-14 grid gap-3 sm:grid-cols-2">
                  {prev ? <button onClick={() => open(prev.slug)} className="rounded-xl border border-white/10 p-4 text-left hover:border-white/30"><div className="text-xs text-white/40">← Предыдущий документ</div><div className="font-bold">{prev.title}</div></button> : <span />}
                  {next && <button onClick={() => open(next.slug)} className="rounded-xl border border-white/10 p-4 text-right hover:border-white/30"><div className="text-xs text-white/40">Следующий документ →</div><div className="font-bold">{next.title}</div></button>}
                </div>
              )}

              {data.versions.length > 0 && (
                <section id="changes" className="scroll-mt-24 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
                  <h2 className="mb-4 text-xl font-black uppercase">История редакций</h2>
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
