"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import { driverName } from "@/lib/name";
import type { Season } from "@/lib/types";
import { must, useQuery } from "@/lib/useQuery";
import { Empty, Loading, Page, PageHeader } from "@/components/ui";

type Row = { season_id: string; profile_id: string; points: number; exact: number; made: number };

export default function PredictionsPage() {
  const [picked, setPicked] = useState<string | null>(null);
  const base = useQuery(async () => {
    const [seasons, profiles] = await Promise.all([
      must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })),
      must(supabase.from("profiles").select("id, username, display_name, first_name, last_name, avatar_url")),
    ]);
    return { seasons: seasons as Season[], profiles: profiles as Profile[] };
  });
  const seasonId = picked ?? (base.data?.seasons.find((s) => s.is_active) ?? base.data?.seasons[0])?.id ?? null;
  const q = useQuery(async () => {
    if (!seasonId) return [] as Row[];
    return (await must(supabase.from("prediction_table").select("*").eq("season_id", seasonId).order("points", { ascending: false }))) as Row[];
  }, [seasonId]);

  if (base.error || q.error) return <Page><Empty>Ошибка: {base.error ?? q.error}</Empty></Page>;
  if (!base.data) return <Page><Loading /></Page>;
  const prof = new Map(base.data.profiles.map((p) => [p.id, p]));
  const rows = [...(q.data ?? [])].sort((a, b) => b.points - a.points || b.exact - a.exact || a.made - b.made);

  return (
    <Page>
      <PageHeader title="Прогнозы" subtitle="Кто лучше всех угадывает подиум">
        {base.data.seasons.length > 1 && (
          <select value={seasonId ?? ""} onChange={(e) => setPicked(e.target.value)} className="rounded-lg border border-white/15 bg-black px-3 py-2 text-sm">
            {base.data.seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
      </PageHeader>
      <p className="mb-6 max-w-2xl text-sm text-white/55">
        Перед каждым спринтом на странице этапа можно назвать тройку призёров. Точное место приносит три очка, пилот на подиуме, но не на своей ступени, — одно.
        Прогнозы других участников открываются в момент старта.
      </p>
      {!q.data ? <Loading /> : rows.length === 0 ? <Empty>В этом сезоне ещё не подведено ни одного прогноза</Empty> : (
        <div className="overflow-x-auto"><table className="w-full max-w-3xl text-sm">
          <thead className="text-left text-xs uppercase text-white/40">
            <tr><th className="w-12 py-2">#</th><th>Участник</th><th className="text-right">Прогнозов</th><th className="text-right">Точных мест</th><th className="text-right">Очки</th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const p = prof.get(r.profile_id);
              return (
                <tr key={r.profile_id} className="border-t border-white/5 hover:bg-white/5">
                  <td className={`py-2.5 font-black ${i < 3 ? "text-amber-300" : "text-white/40"}`}>{i + 1}</td>
                  <td>
                    <Link href={`/drivers/view/?id=${r.profile_id}`} className="flex items-center gap-3 hover:underline">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p?.avatar_url ? <img src={p.avatar_url} alt="" className="h-7 w-7 rounded-full bg-white/10" /> : <span className="h-7 w-7 rounded-full bg-white/10" />}
                      {p ? driverName(p) : "—"}
                    </Link>
                  </td>
                  <td className="text-right text-white/60">{r.made}</td>
                  <td className="text-right text-white/60">{r.exact}</td>
                  <td className="text-right font-black">{r.points}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      )}
    </Page>
  );
}
