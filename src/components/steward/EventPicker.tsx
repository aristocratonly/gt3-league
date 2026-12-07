"use client";

import { supabase } from "@/lib/supabase";
import type { RaceEvent, Season } from "@/lib/types";
import { RACE_TYPE_LABEL } from "@/lib/types";
import { STATUS_LABEL, fmtDate } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { input } from "@/components/admin/common";

/** Выбор этапа активного сезона. По умолчанию — ближайший подходящий. */
export function useSeasonEvents() {
  return useQuery(async () => {
    const seasons = await must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })) as Season[];
    const season = seasons.find((s) => s.is_active) ?? seasons[0];
    if (!season) return { season: null, events: [] as RaceEvent[] };
    const events = await must(supabase.from("events").select("*, tracks(*)").eq("season_id", season.id).order("round")) as RaceEvent[];
    return { season, events };
  });
}

export function EventSelect({ events, value, onChange }: { events: RaceEvent[]; value: string; onChange: (id: string) => void }) {
  return (
    <select className={`${input} max-w-md`} value={value} onChange={(e) => onChange(e.target.value)}>
      {events.map((e) => (
        <option key={e.id} value={e.id}>R{e.round} · {e.title} · {RACE_TYPE_LABEL[e.race_type]} · {fmtDate(e.starts_at)} · {STATUS_LABEL[e.status]}</option>
      ))}
    </select>
  );
}
