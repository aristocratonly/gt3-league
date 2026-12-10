"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { driverName } from "@/lib/name";
import { supabase, type Profile } from "@/lib/supabase";
import type { Result, Team } from "@/lib/types";
import { computeStats, type DriverStats } from "@/lib/stats";
import { flag } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { Empty, LicenseBadge, Loading, Page, PageHeader } from "@/components/ui";
import { TeamDetail } from "@/components/TeamDetail";
import { TeamEmblem } from "@/components/TeamEmblem";
import { Radar } from "@/components/Radar";
import { LICENSE_TONE } from "@/components/DriverCard";

type Pilot = { p: Profile; role: "driver" | "reserve" | null; st: DriverStats };

/** Паддок: команды и их пилоты в одном списке, ниже — свободные агенты. */
export default function PaddockPage() {
  const [open, setOpen] = useState<Team | null>(null);
  const [q, setQ] = useState("");
  const { data, error } = useQuery(async () => {
    const [teams, profiles, results, contracts] = await Promise.all([
      must(supabase.from("teams").select("*").eq("status", "active").order("name")),
      must(supabase.from("profiles").select("*").eq("is_banned", false)),
      must(supabase.from("results").select("*")),
      must(supabase.from("contracts").select("profile_id, role").eq("status", "active")),
    ]);
    const roleOf = new Map((contracts as { profile_id: string; role: "driver" | "reserve" }[]).map((c) => [c.profile_id, c.role]));
    const rs = results as Result[];
    const pilots: Pilot[] = (profiles as Profile[]).filter((p) => p.onboarded !== false).map((p) => ({
      p, role: roleOf.get(p.id) ?? null,
      st: computeStats(rs.filter((r) => r.profile_id === p.id), Number(p.safety_rating), p.stat_overrides),
    }));
    const pts = (t: string) => rs.filter((r) => r.team_id === t).reduce((s, r) => s + Number(r.points), 0);
    const byId = new Map((profiles as Profile[]).map((p) => [p.id, p]));
    return { teams: (teams as Team[]).map((t) => ({ t, pts: pts(t.id), boss: t.owner_id ? byId.get(t.owner_id) ?? null : null })).sort((a, b) => b.pts - a.pts || a.t.name.localeCompare(b.t.name)), pilots };
  });

  const s = q.trim().toLowerCase();
  const hit = (p: Profile) => !s || `${driverName(p)} ${p.username} ${p.race_number ?? ""}`.toLowerCase().includes(s);
  const view = useMemo(() => {
    if (!data) return null;
    const bosses = new Set(data.teams.map((x) => x.t.owner_id).filter(Boolean));
    const teams = data.teams.map(({ t, pts, boss }) => {
      const roster = data.pilots.filter((x) => x.p.team_id === t.id && x.role)
        .sort((a, b) => (a.role === b.role ? b.st.ovr - a.st.ovr : a.role === "driver" ? -1 : 1));
      const teamHit = !s || t.name.toLowerCase().includes(s) || (t.car_brand ?? "").toLowerCase().includes(s);
      const bossHit = !!boss && hit(boss);
      return { t, pts, boss, roster: teamHit || bossHit ? roster : roster.filter((x) => hit(x.p)), show: teamHit || bossHit || roster.some((x) => hit(x.p)) };
    }).filter((x) => x.show);
    // директора команд не свободные агенты, они показаны в блоке своей команды
    const free = data.pilots.filter((x) => !x.role && !bosses.has(x.p.id) && hit(x.p)).sort((a, b) => b.st.ovr - a.st.ovr);
    return { teams, free };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, s]);

  return (
    <Page>
      <PageHeader title="Паддок" subtitle={data ? `${data.teams.length} команд и ${data.pilots.filter((x) => x.role).length} пилотов с контрактом` : undefined}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Команда, пилот или номер"
          className="w-64 rounded-full border border-line bg-panel px-4 py-2 text-sm outline-none focus:border-red-600" />
      </PageHeader>

      {error ? <Empty>Не удалось загрузить паддок: {error}</Empty> : !view ? <Loading /> : (
        <>
          {view.teams.length === 0 ? <Empty>Ничего не найдено. Попробуйте другое имя или номер.</Empty> : (
            <div className="space-y-3">
              {view.teams.map(({ t, pts, roster, boss }, i) => (
                <section key={t.id} className="spot relative overflow-hidden rounded-2xl border border-line bg-panel">
                  <span className="absolute inset-y-0 left-0 w-1" style={{ background: t.color_primary }} />
                  <div className="grid gap-4 p-4 pl-5 lg:grid-cols-[19rem_1fr]">
                    <button onClick={() => setOpen(t)} className="group flex items-center gap-4 rounded-xl p-1 text-left">
                      <TeamEmblem team={t} size={52} className="shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-base font-bold group-hover:text-red-400">{t.name}</p>
                        <p className="truncate text-sm text-dim">{t.car_brand ?? "Модель не указана"}</p>
                        {boss && <p className="mt-0.5 truncate text-xs text-dim">Директор: <span className="text-chalk/90">{driverName(boss)}</span></p>}
                      </div>
                      <div className="text-right">
                        <p className="timing text-2xl font-bold">{pts}</p>
                        <p className="text-[11px] text-dim">{pts > 0 ? `P${i + 1}, очков` : "очков"}</p>
                      </div>
                    </button>
                    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                      {roster.length === 0 && <p className="col-span-full self-center text-sm text-dim">Состав набирается. Свободные пилоты могут подать заявку на странице команды.</p>}
                      {roster.map((x) => <PilotChip key={x.p.id} x={x} color={t.color_primary} boss={x.p.id === t.owner_id} />)}
                    </div>
                  </div>
                </section>
              ))}
            </div>
          )}

          {view.free.length > 0 && (
            <section className="mt-10">
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="text-xl">Свободные агенты</h2>
                <span className="text-sm text-dim">{view.free.length} без контракта</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {view.free.map((x) => <PilotChip key={x.p.id} x={x} color={LICENSE_TONE[x.p.license]} />)}
              </div>
            </section>
          )}
        </>
      )}
      {open && <TeamDetail team={open} onClose={() => setOpen(null)} />}
    </Page>
  );
}

function PilotChip({ x, color, boss }: { x: Pilot; color: string; boss?: boolean }) {
  const { p, st, role } = x;
  return (
    <Link href={`/drivers/view/?id=${p.id}`} className="spot group block rounded-xl border border-line/70 bg-night/40 p-2.5 transition hover:border-chalk/25 focus-visible:border-chalk/25">
      <div className="flex items-center gap-3">
        <div className="w-14 shrink-0 transition-transform duration-300 group-hover:scale-110"><Radar axes={st.attrs} center={st.ovr} color={color} interactive={false} size={56} /></div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold group-hover:text-red-400">{driverName(p)}</p>
          <div className="mt-1 flex items-center gap-2 text-xs text-dim">
            <LicenseBadge license={p.license} />
            <span>{flag(p.country)}</span>
            {p.race_number != null && <span className="timing">#{p.race_number}</span>}
            {role === "reserve" && <span>резерв</span>}
            {boss && <span>директор</span>}
          </div>
        </div>
      </div>
      {/* раскрывается при наведении: шесть характеристик полосками */}
      <div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 group-hover:grid-rows-[1fr] group-focus-visible:grid-rows-[1fr]">
        <div className="overflow-hidden">
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-3">
            {st.attrs.map((a) => (
              <li key={a.key} className="text-[11px]">
                <div className="flex justify-between text-dim"><span>{a.label}</span><span className="timing text-chalk">{a.value}</span></div>
                <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-white/5">
                  <div className="h-full origin-left scale-x-0 rounded-full transition-transform delay-100 duration-500 group-hover:scale-x-100" style={{ width: `${a.value}%`, background: color }} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Link>
  );
}
