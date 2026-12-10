"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { fmtDate } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { coverSrc, NEWS_KIND, type News } from "@/lib/news";
import { Empty, Loading, Page } from "@/components/ui";

export default function Wrapper() {
  return <Suspense fallback={<Page><Loading /></Page>}><NewsView /></Suspense>;
}

function NewsView() {
  const id = useSearchParams().get("id") ?? "";
  const { data, error, loading } = useQuery(async () =>
    must(supabase.from("news").select("*").eq("id", id).maybeSingle()) as Promise<News | null>, [id]);
  if (error) return <Page><Empty>Ошибка: {error}</Empty></Page>;
  if (loading && !data) return <Page><Loading /></Page>;
  if (!data) return <Page><Empty>Новость не найдена</Empty></Page>;
  const cover = coverSrc(data.cover_url);
  const k = NEWS_KIND[data.kind] ?? NEWS_KIND.post;
  return (
    <Page>
      <article className="mx-auto max-w-3xl">
        <Link href="/news/" className="text-sm text-white/50 hover:text-white">← Все новости</Link>
        <div className="mt-6 flex items-center gap-3 text-sm text-white/45">
          <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${k.cls}`}>{k.label}</span>{fmtDate(data.published_at)}
        </div>
        <h1 className="mt-3 text-4xl font-bold italic leading-tight sm:text-5xl">{data.title}</h1>
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" className="mt-8 w-full rounded-2xl object-cover" />
        )}
        <div className="mt-8 whitespace-pre-line text-lg leading-relaxed text-white/80">
          {data.body.split(/(https?:\/\/[^\s)]+)/g).map((part, i) => i % 2
            ? <span key={i}><a href={part.replace(/[.,;]$/, "")} target="_blank" rel="noreferrer" className="text-red-400 underline hover:text-red-300">{part.replace(/[.,;]$/, "")}</a>{/[.,;]$/.test(part) ? part.slice(-1) : ""}</span>
            : part)}
        </div>
        {data.event_id && (
          <Link href={`/events/view/?id=${data.event_id}`} className="mt-10 inline-block rounded-full bg-red-600 px-6 py-3 text-sm font-bold hover:bg-red-500">Полные результаты этапа →</Link>
        )}
      </article>
    </Page>
  );
}
