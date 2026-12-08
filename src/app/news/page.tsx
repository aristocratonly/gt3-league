"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { must, useQuery } from "@/lib/useQuery";
import { NEWS_KIND, type News } from "@/lib/news";
import { NewsCard } from "@/components/NewsCard";
import { Empty, Loading, Page, PageHeader } from "@/components/ui";
import { LatestPress } from "@/components/TeamPublicExtras";

export default function NewsPage() {
  const [kind, setKind] = useState<"all" | News["kind"]>("all");
  const { data, error } = useQuery(async () =>
    must(supabase.from("news").select("*").order("published_at", { ascending: false }).limit(100)) as Promise<News[]>);
  const list = (data ?? []).filter((n) => kind === "all" || n.kind === kind);
  return (
    <Page>
      <PageHeader title="Новости" subtitle="Итоги этапов, объявления и изменения регламента" />
      <div className="mb-6 flex flex-wrap gap-2">
        {([["all", "Все"], ...Object.entries(NEWS_KIND).map(([k, v]) => [k, v.label])] as [string, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setKind(k as typeof kind)}
            className={`rounded-full px-3 py-1.5 text-sm transition ${kind === k ? "bg-red-600 font-bold" : "border border-white/15 text-white/70 hover:border-white/40"}`}>{l}</button>
        ))}
      </div>
      {error ? <Empty>Ошибка: {error}</Empty> : !data ? <Loading /> : list.length === 0 ? <Empty>Новостей пока нет</Empty> : (
        <div className="grid auto-rows-auto gap-5 md:grid-cols-2 xl:grid-cols-3">
          {list.map((n, i) => <NewsCard key={n.id} n={n} big={i === 0 && kind === "all"} />)}
        </div>
      )}
      <LatestPress />
    </Page>
  );
}
