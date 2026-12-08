"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { Team } from "@/lib/types";
import { driverName } from "@/lib/name";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { btn, btnGhost } from "./common";

type App = { id: number; team_id: string; profile_id: string; message: string; created_at: string; profiles: Profile; teams: Team };

/** Заявки на пост директора существующих команд. */
export function DirectorAppsAdmin() {
  const [err, setErr] = useState<string | null>(null);
  const { data, error, reload } = useQuery(async () =>
    (await must(supabase.from("director_applications").select("*, profiles(*), teams(*)").eq("status", "pending").order("created_at"))) as App[]);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;
  const decide = async (a: App, accept: boolean) => {
    if (accept && !confirm(`Назначить ${driverName(a.profiles)} директором ${a.teams.name}? Объявление уйдёт в Discord.`)) return;
    setErr(null);
    try { await rpc("decide_director_application", { a: a.id, accept }); reload(); } catch (e) { setErr((e as Error).message); }
  };

  return (
    <section className="mb-10">
      <h3 className="mb-3 font-black uppercase">Заявки на пост директора</h3>
      {err && <p className="mb-3 text-sm text-red-400">{err}</p>}
      {data.length === 0 ? <Empty>Новых заявок нет</Empty> : (
        <div className="space-y-3">
          {data.map((a) => (
            <div key={a.id} className="rounded-xl border border-white/10 p-4">
              <div className="mb-2 flex flex-wrap items-center gap-3">
                <span className="h-6 w-1.5 rounded" style={{ background: a.teams.color_primary }} />
                <b>{a.teams.name}</b>
                <span className="text-white/40">←</span>
                <Link href={`/drivers/view/?id=${a.profile_id}`} className="font-bold hover:underline">{driverName(a.profiles)}</Link>
                <span className="text-xs text-white/40">@{a.profiles.username} · {new Date(a.created_at).toLocaleDateString("ru-RU")}</span>
              </div>
              <p className="whitespace-pre-line text-sm text-white/70">{a.message}</p>
              <div className="mt-3 flex gap-2">
                <button className={btn} onClick={() => decide(a, true)}>Назначить</button>
                <button className={btnGhost} onClick={() => decide(a, false)}>Отклонить</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
