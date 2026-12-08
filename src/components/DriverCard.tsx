"use client";

import Link from "next/link";
import { useRef } from "react";
import { driverName } from "@/lib/name";
import type { License, Profile } from "@/lib/supabase";
import type { Team } from "@/lib/types";
import type { DriverStats } from "@/lib/stats";
import { flag } from "@/lib/format";
import { LICENSE_LABEL } from "./ui";
import { useAuth } from "./AuthProvider";

interface Props {
  profile: Profile;
  team?: Team | null;
  stats: DriverStats;
  size?: "sm" | "lg";
  link?: boolean;
}

/** Цвет рамки и свечения по лицензии. */
const LIC: Record<License, { ring: string; glow: string; text: string }> = {
  bronze: { ring: "linear-gradient(135deg,#7c2d12,#f59e0b 40%,#78350f 70%,#fdba74)", glow: "#f59e0b", text: "#fdba74" },
  silver: { ring: "linear-gradient(135deg,#52525b,#f4f4f5 40%,#71717a 70%,#e4e4e7)", glow: "#d4d4d8", text: "#e4e4e7" },
  gold: { ring: "linear-gradient(135deg,#854d0e,#fde047 40%,#a16207 70%,#fef08a)", glow: "#facc15", text: "#fde047" },
  platinum: { ring: "linear-gradient(135deg,#0e7490,#cffafe 35%,#a5b4fc 60%,#f0abfc 80%,#ecfeff)", glow: "#67e8f9", text: "#a5f3fc" },
};

const barColor = (v: number) => (v >= 85 ? "#22c55e" : v >= 70 ? "#84cc16" : v >= 55 ? "#eab308" : "#f97316");

/** Карточка пилота: голографическая рамка лицензии, наклон за курсором, полосы характеристик. */
export function DriverCard({ profile, team, stats, size = "sm", link = true }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const { profile: viewer } = useAuth();
  const tilt = viewer?.prefs?.card_tilt !== false;
  const lg = size === "lg";
  const lic = LIC[profile.license];
  const accent = profile.accent_color || team?.color_primary || lic.glow;

  const onMove = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el || !tilt) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(900px) rotateY(${x * 16}deg) rotateX(${-y * 16}deg) scale(1.03)`;
    el.style.setProperty("--gx", `${(x + 0.5) * 100}%`);
    el.style.setProperty("--gy", `${(y + 0.5) * 100}%`);
  };
  const onLeave = () => { if (ref.current) ref.current.style.transform = ""; };

  const card = (
    <div
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      className={`group relative rounded-[1.75rem] p-[2px] transition-transform duration-200 ease-out will-change-transform ${lg ? "w-80" : "w-56"}`}
      style={{ background: lic.ring, boxShadow: `0 20px 60px -20px ${lic.glow}66, 0 0 0 1px #0006` }}
    >
      <div className="relative overflow-hidden rounded-[calc(1.75rem-2px)] bg-[#0d0d10]">
        {/* фон: цвет акцента + гигантский номер */}
        <div className="absolute inset-0" style={{ background: `radial-gradient(120% 70% at 80% 0%, ${accent}55, transparent 60%), radial-gradient(80% 60% at 0% 100%, ${lic.glow}22, transparent 70%)` }} />
        {profile.race_number != null && (
          <div className={`pointer-events-none absolute -right-3 top-6 select-none font-black italic leading-none text-white/[0.06] ${lg ? "text-[11rem]" : "text-[7.5rem]"}`}>
            {profile.race_number}
          </div>
        )}
        <div className="absolute inset-x-0 top-0 h-1" style={{ background: accent }} />
        {/* голографический блик */}
        <div className="pointer-events-none absolute inset-0 z-20 opacity-0 mix-blend-overlay transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: "radial-gradient(circle at var(--gx,50%) var(--gy,50%), rgba(255,255,255,.55), transparent 40%), linear-gradient(115deg, transparent 30%, rgba(255,0,180,.18) 45%, rgba(0,220,255,.18) 55%, transparent 70%)" }} />

        <div className={`relative ${lg ? "p-6" : "p-4"}`}>
          {/* верх: OVR + лицензия + флаг */}
          <div className="flex items-start justify-between">
            <div>
              <div className={`font-black leading-none tracking-tight ${lg ? "text-6xl" : "text-4xl"}`} style={{ color: lic.text }}>{stats.ovr}</div>
              <div className={`mt-1 font-bold uppercase tracking-[0.2em] text-white/50 ${lg ? "text-[11px]" : "text-[9px]"}`}>OVR · {LICENSE_LABEL[profile.license]}</div>
            </div>
            <div className="flex flex-col items-end gap-1">
              <span className={lg ? "text-2xl" : "text-lg"}>{flag(profile.country)}</span>
              {profile.race_number != null && (
                <span className={`rounded-md px-1.5 font-black italic ${lg ? "text-lg" : "text-xs"}`} style={{ background: accent, color: "#000" }}>#{profile.race_number}</span>
              )}
            </div>
          </div>

          {/* аватар */}
          <div className={`relative mx-auto ${lg ? "-mt-2 h-40 w-40" : "-mt-1 h-24 w-24"}`}>
            <div className="absolute inset-4 rounded-full blur-2xl" style={{ background: accent, opacity: 0.45 }} />
            {profile.avatar_url
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={profile.avatar_url} alt="" className="relative h-full w-full object-contain drop-shadow-[0_10px_20px_rgba(0,0,0,.6)]" />
              : <div className="relative grid h-full w-full place-items-center text-5xl font-black text-white/20">{driverName(profile).slice(0, 1)}</div>}
          </div>

          {/* имя и команда */}
          <div className={`truncate text-center font-black uppercase italic tracking-tight ${lg ? "text-2xl" : "text-base"}`}>{driverName(profile)}</div>
          <div className={`mb-3 flex items-center justify-center gap-1.5 truncate font-semibold uppercase text-white/50 ${lg ? "text-xs" : "text-[10px]"}`}>
            {team && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: team.color_primary }} />}
            {team?.name ?? "Свободный агент"}
          </div>

          {/* характеристики */}
          <div className={`grid grid-cols-2 gap-x-4 ${lg ? "gap-y-2" : "gap-y-1"}`}>
            {stats.attrs.map((a) => (
              <div key={a.key}>
                <div className={`flex items-baseline justify-between ${lg ? "text-xs" : "text-[10px]"}`}>
                  <span className="truncate font-semibold uppercase text-white/55">{a.label}</span>
                  <span className="font-black">{a.value}</span>
                </div>
                <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full" style={{ width: `${a.value}%`, background: barColor(a.value) }} />
                </div>
              </div>
            ))}
          </div>

          {/* низ: короткая статистика */}
          {lg && (
            <div className="mt-5 grid grid-cols-4 divide-x divide-white/10 rounded-xl bg-white/[0.04] py-2 text-center">
              {[["Старты", stats.starts], ["Победы", stats.wins], ["Подиумы", stats.podiums], ["Очки", stats.points]].map(([l, v]) => (
                <div key={l}><div className="text-base font-black">{v}</div><div className="text-[9px] uppercase tracking-wider text-white/40">{l}</div></div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return link ? <Link href={`/drivers/view/?id=${profile.id}`} className="inline-block">{card}</Link> : card;
}
