"use client";

import { driverName } from "@/lib/name";

import Link from "next/link";
import { useRef } from "react";
import type { Profile } from "@/lib/supabase";
import type { Team } from "@/lib/types";
import type { DriverStats } from "@/lib/stats";
import { flag } from "@/lib/format";
import { LICENSE_GRADIENT, LICENSE_LABEL } from "./ui";

interface Props {
  profile: Profile;
  team?: Team | null;
  stats: DriverStats;
  size?: "sm" | "lg";
  link?: boolean;
}

/** Карточка пилота в стиле FUT. Наклоняется за курсором. */
export function DriverCard({ profile, team, stats, size = "sm", link = true }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const lg = size === "lg";
  const dark = profile.license !== "bronze";

  const onMove = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(800px) rotateY(${x * 14}deg) rotateX(${-y * 14}deg) scale(1.03)`;
    el.style.setProperty("--gx", `${(x + 0.5) * 100}%`);
    el.style.setProperty("--gy", `${(y + 0.5) * 100}%`);
  };
  const onLeave = () => { if (ref.current) ref.current.style.transform = ""; };

  const card = (
    <div
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      className={`group relative overflow-hidden rounded-2xl bg-gradient-to-br shadow-xl transition-transform duration-200 ease-out ${LICENSE_GRADIENT[profile.license]} ${dark ? "text-black" : "text-white"} ${lg ? "w-80 p-6" : "w-56 p-4"}`}
      style={{ clipPath: "polygon(0 0,100% 0,100% 88%,50% 100%,0 88%)" }}
    >
      {/* блик */}
      <div
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100"
        style={{ background: "radial-gradient(circle at var(--gx,50%) var(--gy,50%), rgba(255,255,255,.45), transparent 45%)" }}
      />
      {/* полоса команды */}
      {team && <div className="absolute inset-y-0 right-0 w-1.5" style={{ background: team.color_primary }} />}

      <div className="relative flex items-start justify-between">
        <div className="leading-none">
          <div className={`font-black ${lg ? "text-6xl" : "text-4xl"}`}>{stats.ovr}</div>
          <div className={`mt-1 font-bold uppercase ${lg ? "text-sm" : "text-[10px]"} opacity-80`}>{LICENSE_LABEL[profile.license]}</div>
          {profile.race_number != null && (
            <div className={`mt-2 font-black italic ${lg ? "text-2xl" : "text-lg"}`}>#{profile.race_number}</div>
          )}
          <div className={`mt-1 ${lg ? "text-2xl" : "text-lg"}`}>{flag(profile.country)}</div>
        </div>
        {profile.avatar_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={profile.avatar_url} alt="" className={`${lg ? "h-36 w-36" : "h-24 w-24"} object-contain drop-shadow-lg`} />
        )}
      </div>

      <div className={`relative mt-2 truncate text-center font-black uppercase italic tracking-tight ${lg ? "text-2xl" : "text-base"}`}>
        {driverName(profile)}
      </div>
      <div className={`relative mb-2 truncate text-center ${lg ? "text-xs" : "text-[10px]"} font-semibold uppercase opacity-70`}>
        {team?.name ?? "Без команды"}
      </div>
      <div className={`relative mx-auto h-px ${dark ? "bg-black/20" : "bg-white/30"}`} />

      <div className={`relative mt-2 grid grid-cols-2 gap-x-4 ${lg ? "gap-y-1.5 text-sm" : "gap-y-0.5 text-[11px]"} pb-6`}>
        {stats.attrs.map((a) => (
          <div key={a.key} className="flex items-baseline gap-1.5">
            <span className="font-black">{a.value}</span>
            <span className="truncate font-semibold uppercase opacity-75">{a.label}</span>
          </div>
        ))}
      </div>
    </div>
  );

  return link ? <Link href={`/drivers/view/?id=${profile.id}`}>{card}</Link> : card;
}
