"use client";

import Link from "next/link";

import { driverName } from "@/lib/name";

import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { Result, Team } from "@/lib/types";
import { must, useQuery } from "@/lib/useQuery";
import { Empty, Loading, Page, PageHeader } from "@/components/ui";
import { TeamApplicationButton } from "@/components/TeamApplicationForm";
import { TeamDetail } from "@/components/TeamDetail";
import { TeamEmblem } from "@/components/TeamEmblem";

export default function TeamsPage() {
  const [open, setOpen] = useState<Team | null>(null);
  const { data, error } = useQuery(async () => {
    const [teams, profiles, results] = await Promise.all([
      must(supabase.from("teams").select("*").eq("status", "active").order("name")),
      must(supabase.from("profiles").select("id, username, display_name, avatar_url, team_id")),
      must(supabase.from("results").select("team_id, points")),
    ]);
    return { teams: teams as Team[], profiles: profiles as Profile[], results: results as Pick<Result, "team_id" | "points">[] };
  });

  return (
    <Page>
      <PageHeader title="Команды" subtitle={data ? `${data.teams.length} команд` : undefined}>
        <Link href="/transfers/" className="rounded-full border border-white/15 px-4 py-2 text-sm font-bold uppercase hover:bg-white/10">Трансферы</Link>
        <TeamApplicationButton />
      </PageHeader>
      {error ? <Empty>Ошибка: {error}</Empty> : !data ? <Loading /> : data.teams.length === 0 ? <Empty>Команд пока нет</Empty> : (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {data.teams
            .map((t) => ({ t, pts: data.results.filter((r) => r.team_id === t.id).reduce((s, r) => s + Number(r.points), 0) }))
            .sort((a, b) => b.pts - a.pts)
            .map(({ t, pts }) => {
              const roster = data.profiles.filter((p) => p.team_id === t.id);
              return (
                <button
                  key={t.id}
                  onClick={() => setOpen(t)}
                  className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-left transition hover:-translate-y-1 hover:border-white/25"
                >
                  <div className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${t.color_primary}, ${t.color_secondary})` }} />
                  <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-20 blur-3xl transition group-hover:opacity-40" style={{ background: t.color_primary }} />
                  <div className="relative flex items-center gap-4">
                    <TeamEmblem team={t} size={56} className="shrink-0 transition group-hover:scale-110 group-hover:-rotate-3" />
                    <div className="min-w-0">
                      <div className="truncate text-xl font-black uppercase italic">{t.name}</div>
                      <div className="text-sm text-white/50">{t.car_brand ?? "—"}</div>
                    </div>
                    <div className="ml-auto text-right">
                      <div className="text-3xl font-black">{pts}</div>
                      <div className="text-[10px] uppercase text-white/40">очков</div>
                    </div>
                  </div>
                  <div className="relative mt-5 flex -space-x-2">
                    {roster.length === 0 && <span className="text-sm text-white/30">Состав набирается</span>}
                    {roster.slice(0, 6).map((p) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={p.id} src={p.avatar_url ?? undefined} alt={p.username} title={driverName(p)}
                        className="h-9 w-9 rounded-full border-2 border-[#0a0a0b] bg-white/10" />
                    ))}
                  </div>
                  <span className="absolute bottom-4 right-5 text-xs font-bold uppercase tracking-wider text-white/0 transition group-hover:text-white/50">Подробнее →</span>
                </button>
              );
            })}
        </div>
      )}
      {open && <TeamDetail team={open} onClose={() => setOpen(null)} />}
    </Page>
  );
}
