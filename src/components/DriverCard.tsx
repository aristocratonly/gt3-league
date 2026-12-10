"use client";

import Link from "next/link";
import { driverName } from "@/lib/name";
import type { License, Profile } from "@/lib/supabase";
import type { Team } from "@/lib/types";
import type { DriverStats } from "@/lib/stats";
import { flag } from "@/lib/format";
import { LicenseBadge } from "./ui";
import { Radar } from "./Radar";

interface Props {
  profile: Profile;
  team?: Team | null;
  stats: DriverStats;
  size?: "sm" | "lg";
  link?: boolean;
}

/** Трёхбуквенный код пилота для табло: по фамилии или нику. */
export function driverCode(p: Pick<Profile, "last_name" | "first_name" | "display_name" | "username">) {
  const src = (p.last_name || driverName(p).split(/\s+/).at(-1) || p.username || "").replace(/[^\p{L}]/gu, "");
  return src.slice(0, 3).toUpperCase() || "—";
}

export const LICENSE_TONE: Record<License, string> = { bronze: "#e0904a", silver: "#c9d1dc", gold: "#f3c548", platinum: "#8fe3f0" };

/** Карточка пилота: номер, цвет команды и радар характеристик. */
export function DriverCard({ profile, team, stats, size = "sm", link = true }: Props) {
  const lg = size === "lg";
  const accent = profile.accent_color || team?.color_primary || LICENSE_TONE[profile.license];

  const card = (
    <article className={`spot group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-panel transition hover:border-chalk/25 ${lg ? "w-80" : "w-full"}`}>
      <div className="h-1" style={{ background: accent }} />
      {/* номер на фоне */}
      {profile.race_number != null && (
        <span className="timing pointer-events-none absolute -right-2 top-1 select-none text-[6.5rem] font-bold leading-none text-white/[0.04]">{profile.race_number}</span>
      )}
      <div className="relative flex items-center gap-3 p-4 pb-0">
        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-white/5">
          {profile.avatar_url
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" loading="lazy" />
            : <span className="grid h-full w-full place-items-center font-display text-xl text-dim">{driverName(profile).slice(0, 1)}</span>}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold leading-tight group-hover:text-red-400">{driverName(profile)}</p>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-dim">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: team?.color_primary ?? "#475569" }} />
            {team?.name ?? "Свободный агент"}
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <LicenseBadge license={profile.license} />
            <span className="text-sm">{flag(profile.country)}</span>
            {profile.race_number != null && <span className="timing text-xs text-dim">#{profile.race_number}</span>}
          </div>
        </div>
      </div>
      <div className="relative mx-auto w-full px-6 pt-2">
        <Radar axes={stats.attrs} center={stats.ovr} color={accent} interactive={false} />
      </div>
      <dl className="mt-auto grid grid-cols-3 border-t border-line text-center">
        {[["Старты", stats.starts], ["Подиумы", stats.podiums], ["Очки", stats.points]].map(([l, v]) => (
          <div key={l} className="py-2.5"><dd className="timing font-bold">{v}</dd><dt className="text-[11px] text-dim">{l}</dt></div>
        ))}
      </dl>
    </article>
  );

  return link ? <Link href={`/drivers/view/?id=${profile.id}`} className="block h-full">{card}</Link> : card;
}
