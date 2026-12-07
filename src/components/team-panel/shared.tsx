"use client";

import type { Profile } from "@/lib/supabase";
import type { Season, Team } from "@/lib/types";

export interface TeamCtx {
  team: Team;
  /** владелец этой команды или админ; остальные (модераторы, стюарды) только смотрят */
  canEdit: boolean;
  isOwner: boolean;
  me: Profile;
  seasons: Season[];
  season: Season | null;
}

export const ROLE_RU = { driver: "Основной", reserve: "Резервный" } as const;

export function Section({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="mb-10">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="text-xl font-black uppercase italic">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <div className="text-3xl font-black">{value}</div>
      <div className="mt-1 text-[11px] font-bold uppercase tracking-wider text-white/40">{label}</div>
    </div>
  );
}

export function ReadOnlyNote() {
  return <p className="mb-6 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2 text-sm text-white/50">Режим просмотра: менять состав может только владелец команды или администратор.</p>;
}

export const toIsoDate = (d: string | null) => (d ? d.slice(0, 10) : "");
export const fromIsoDate = (d: string) => (d ? new Date(`${d}T23:59:59`).toISOString() : null);
