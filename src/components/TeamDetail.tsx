"use client";

import { DirectorApply } from "./DirectorApply";

import Link from "next/link";
import { useEffect } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { ConstructorRow, RaceEvent, Season, Team } from "@/lib/types";
import { driverName } from "@/lib/name";
import { flag, fmtDate } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { LicenseBadge } from "@/components/ui";
import { RaceTypeBadge } from "@/components/panel/PanelShell";
import { TeamEmblem } from "./TeamEmblem";
import { eur } from "@/lib/economy";

interface PointRow { event_id: string; race_type: "sprint" | "endurance"; points: number; finish_position: number | null; profile_id: string }

/** Полноэкранная карточка команды с анимацией появления. */
export function TeamDetail({ team, onClose }: { team: Team; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  const { data } = useQuery(async () => {
    const seasons = await must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })) as Season[];
    const season = seasons.find((s) => s.is_active) ?? seasons[0] ?? null;
    const [owner, roster, standings, points] = await Promise.all([
      team.owner_id ? must(supabase.from("profiles").select("*").eq("id", team.owner_id).maybeSingle()) : null,
      must(supabase.from("contracts").select("role, profiles!contracts_profile_id_fkey(*)").eq("team_id", team.id).eq("status", "active")),
      season ? must(supabase.from("constructors_standings").select("*").eq("season_id", season.id)) : [],
      season ? must(supabase.from("driver_points").select("event_id, race_type, points, finish_position, profile_id").eq("season_id", season.id).eq("team_id", team.id)) : [],
    ]);
    const evIds = [...new Set((points as PointRow[]).map((p) => p.event_id))];
    const events = evIds.length ? await must(supabase.from("events").select("*, tracks(*)").in("id", evIds)) as RaceEvent[] : [];
    const table = (standings as ConstructorRow[]).sort((a, b) => Number(b.total_points) - Number(a.total_points));
    return {
      season, owner: owner as Profile | null,
      roster: roster as unknown as { role: "driver" | "reserve"; profiles: Profile }[],
      row: table.find((r) => r.team_id === team.id) ?? null,
      place: table.findIndex((r) => r.team_id === team.id) + 1,
      points: points as PointRow[], events,
    };
  }, [team.id]);

  const byEvent = (data?.events ?? [])
    .map((ev) => {
      const rs = data!.points.filter((p) => p.event_id === ev.id);
      const best = rs.map((r) => r.finish_position).filter(Boolean).sort((a, b) => a! - b!)[0] ?? null;
      // у экипажа одна строка на пилота — очки экипажа считаем один раз
      const pts = ev.race_type === "endurance" ? Math.max(0, ...rs.map((r) => Number(r.points))) : rs.reduce((s, r) => s + Number(r.points), 0);
      return { ev, best, pts };
    })
    .sort((a, b) => b.ev.starts_at.localeCompare(a.ev.starts_at));

  const c1 = team.color_primary, c2 = team.color_secondary;

  return (
    <div className="imf-backdrop fixed inset-0 z-[70] overflow-y-auto bg-black/75" onClick={onClose} role="dialog" aria-modal aria-label={team.name}>
      <div className="imf-rise relative mx-auto my-10 w-full max-w-5xl overflow-hidden rounded-3xl border border-white/10 bg-[#0e0e10]" onClick={(e) => e.stopPropagation()}>
        {/* шапка */}
        <div className="relative overflow-hidden px-10 pb-10 pt-12" style={{ background: `linear-gradient(120deg, ${c1}55, transparent 65%)` }}>
          <div className="imf-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3" style={{ background: `linear-gradient(90deg, transparent, ${c2}55, transparent)` }} />
          <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full opacity-30 blur-3xl" style={{ background: c1 }} />
          <button onClick={onClose} className="absolute right-6 top-6 z-10 text-2xl text-white/50 hover:text-white" aria-label="Закрыть">✕</button>
          <div className="relative flex flex-wrap items-center gap-8">
            <div className="imf-pop drop-shadow-2xl"><TeamEmblem team={team} size={130} /></div>
            <div className="imf-fade-up min-w-0" style={{ animationDelay: ".35s" }}>
              <div className="text-xs font-bold uppercase tracking-[.3em] text-white/50">{team.car_brand ?? "GT3"}</div>
              <h2 className="mt-1 text-5xl font-black italic uppercase leading-none">{team.name}</h2>
              <div className="mt-4 flex flex-wrap gap-6 text-sm">
                <div><div className="text-3xl font-black">{data?.row ? Number(data.row.total_points) : 0}</div><div className="text-[10px] uppercase text-white/40">очков в сезоне</div></div>
                <div><div className="text-3xl font-black">{data?.place ? `P${data.place}` : "—"}</div><div className="text-[10px] uppercase text-white/40">кубок конструкторов</div></div>
                <div><div className="text-3xl font-black">{data?.row?.wins ?? 0}</div><div className="text-[10px] uppercase text-white/40">побед</div></div>
                <div><div className="text-3xl font-black">{data?.roster.length ?? 0}</div><div className="text-[10px] uppercase text-white/40">пилотов</div></div>
                <BudgetStat teamId={team.id} seasonId={data?.season?.id} />
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-10 px-10 py-10 lg:grid-cols-[1.2fr_1fr]">
          <div className="space-y-8">
            {team.history && (
              <section className="imf-fade-up" style={{ animationDelay: ".45s" }}>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-widest" style={{ color: c1 }}>История</h3>
                <p className="leading-relaxed text-white/80">{team.history}</p>
              </section>
            )}
            {team.gt3_impact && (
              <section className="imf-fade-up" style={{ animationDelay: ".55s" }}>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-widest" style={{ color: c1 }}>Влияние на GT3</h3>
                <p className="leading-relaxed text-white/80">{team.gt3_impact}</p>
              </section>
            )}
            <section className="imf-fade-up" style={{ animationDelay: ".65s" }}>
              <h3 className="mb-3 text-xs font-bold uppercase tracking-widest" style={{ color: c1 }}>Результаты{data?.season ? ` · ${data.season.name}` : ""}</h3>
              {!data ? <p className="text-white/40">Загрузка…</p> : byEvent.length === 0 ? <p className="text-white/40">В этом сезоне команда ещё не набирала очков</p> : (
                <div className="overflow-x-auto"><table className="w-full text-sm">
                  <tbody>
                    {byEvent.map(({ ev, best, pts }) => (
                      <tr key={ev.id} className="border-t border-white/5">
                        <td className="py-2 text-white/50">{fmtDate(ev.starts_at)}</td>
                        <td><RaceTypeBadge type={ev.race_type} /></td>
                        <td><Link href={`/events/view/?id=${ev.id}`} className="hover:text-red-500">{flag(ev.tracks?.country)} {ev.title}</Link></td>
                        <td className="font-bold">{best ? `P${best}` : "—"}</td>
                        <td className="text-right font-black">{pts}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              )}
            </section>
          </div>

          <div className="space-y-8">
            <section className="imf-fade-up" style={{ animationDelay: ".5s" }}>
              <h3 className="mb-3 text-xs font-bold uppercase tracking-widest" style={{ color: c1 }}>Директор команды</h3>
              {data?.owner ? (
                <Link href={`/drivers/view/?id=${data.owner.id}`} className="flex items-center gap-3 rounded-xl border border-white/10 p-3 hover:border-white/25">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={data.owner.avatar_url ?? undefined} alt="" className="h-12 w-12 rounded-full bg-white/10" />
                  <div><div className="font-bold">{driverName(data.owner)}</div><div className="text-xs text-white/40">@{data.owner.username}</div></div>
                </Link>
              ) : <DirectorApply teamId={team.id} teamName={team.name} color={c1} />}
            </section>
            <section className="imf-fade-up" style={{ animationDelay: ".6s" }}>
              <h3 className="mb-3 text-xs font-bold uppercase tracking-widest" style={{ color: c1 }}>Пилоты</h3>
              {!data ? <p className="text-white/40">Загрузка…</p> : data.roster.length === 0 ? <p className="rounded-xl border border-dashed border-white/15 p-4 text-sm text-white/40">Состав набирается — места открыты</p> : (
                <div className="space-y-2">
                  {data.roster.map(({ role, profiles: p }, i) => {
                    const pts = data.points.filter((x) => x.profile_id === p.id).reduce((s, x) => s + Number(x.points), 0);
                    return (
                      <Link key={p.id} href={`/drivers/view/?id=${p.id}`} className="imf-fade-up flex items-center gap-3 rounded-xl border border-white/10 p-3 hover:border-white/25" style={{ animationDelay: `${0.7 + i * 0.07}s` }}>
                        <span className="w-10 text-xl font-black italic text-white/30">#{p.race_number ?? "—"}</span>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.avatar_url ?? undefined} alt="" className="h-9 w-9 rounded-full bg-white/10" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-bold">{flag(p.country)} {driverName(p)}</div>
                          <div className="text-xs text-white/40">{role === "reserve" ? "Резервный пилот" : "Основной пилот"}</div>
                        </div>
                        <LicenseBadge license={p.license} />
                        <span className="w-10 text-right font-black">{pts}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>
            <Link href={`/teams/view/?id=${team.id}`} className="block rounded-xl py-3 text-center text-sm font-bold uppercase" style={{ background: c1 }}>Страница команды</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function BudgetStat({ teamId, seasonId }: { teamId: string; seasonId?: string }) {
  const { data } = useQuery(async () => {
    if (!seasonId) return null;
    const { data } = await supabase.from("team_balances").select("balance").eq("team_id", teamId).eq("season_id", seasonId).maybeSingle();
    return data ? Number((data as { balance: number }).balance) : null;
  }, [teamId, seasonId]);
  if (data == null) return null;
  return <div><div className={`text-3xl font-black ${data < 0 ? "text-red-400" : "text-emerald-400"}`}>{eur(data)}</div><div className="text-[10px] uppercase text-white/40">бюджет</div></div>;
}
