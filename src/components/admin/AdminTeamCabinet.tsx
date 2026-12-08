"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Season, Team } from "@/lib/types";
import { must, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { Empty, Loading } from "@/components/ui";
import { teamTabs } from "@/components/team-panel/tabs";
import { input } from "./common";

/** Кабинет любой команды внутри админки — с правами админа. */
export function AdminTeamCabinet({ team, onBack }: { team: Team; onBack: () => void }) {
  const { profile } = useAuth();
  const [tab, setTab] = useState("stats");
  const [seasonPick, setSeasonPick] = useState<string | null>(null);
  const { data: seasons, error } = useQuery(async () =>
    (await must(supabase.from("seasons").select("*").order("starts_on", { ascending: false }))) as Season[]);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!seasons || !profile) return <Loading />;
  const season = seasons.find((s) => s.id === seasonPick) ?? seasons.find((s) => s.is_active) ?? seasons[0] ?? null;
  const tabs = teamTabs({ team, me: profile, seasons, season, isOwner: team.owner_id === profile.id, canEdit: true });
  const active = tabs.find((t) => t.key === tab) ?? tabs[0];

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <button onClick={onBack} className="rounded-full border border-white/15 px-3 py-1.5 text-sm font-bold hover:bg-white/10">← Все команды</button>
        <span className="h-6 w-1.5 rounded" style={{ background: team.color_primary }} />
        <h2 className="text-2xl font-black uppercase italic">{team.name}</h2>
        {seasons.length > 1 && (
          <select className={`${input} ml-auto w-44`} value={season?.id ?? ""} onChange={(e) => setSeasonPick(e.target.value)}>
            {seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
      </div>
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-white/10">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`shrink-0 border-b-2 px-3 py-2 text-sm font-bold uppercase transition ${active.key === t.key ? "border-red-600 text-white" : "border-transparent text-white/50 hover:text-white"}`}>
            {t.label}
          </button>
        ))}
      </div>
      <div key={`${team.id}-${season?.id}`}>{active.render()}</div>
    </div>
  );
}
