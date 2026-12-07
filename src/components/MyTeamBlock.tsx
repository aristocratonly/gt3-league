"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Contract, Crew, CrewMember, Team, TeamRequest } from "@/lib/types";
import { fmtDate } from "@/lib/format";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { btn, btnGhost } from "@/components/admin/common";

const ROLE_RU = { driver: "основной пилот", reserve: "резервный пилот" } as const;

/** Блок в своём профиле: контракт, приглашения команд, приглашения в экипажи. */
export function MyTeamBlock() {
  const { profile, refresh } = useAuth();
  const [err, setErr] = useState<string | null>(null);
  const { data, reload } = useQuery(async () => {
    if (!profile) return null;
    const [contract, requests, crewInv] = await Promise.all([
      must(supabase.from("contracts").select("*, teams(*)").eq("profile_id", profile.id).eq("status", "active").maybeSingle()),
      must(supabase.from("team_requests").select("*, teams(*)").eq("profile_id", profile.id).eq("status", "pending").order("created_at")),
      must(supabase.from("crew_members").select("*, crews(*, teams(*))").eq("profile_id", profile.id).eq("status", "pending")),
    ]);
    return {
      contract: contract as (Contract & { teams: Team }) | null,
      requests: requests as (TeamRequest & { teams: Team })[],
      crewInv: crewInv as (CrewMember & { crews: Crew & { teams: Team } })[],
    };
  }, [profile?.id]);

  if (!profile || !data) return null;
  const { contract, requests, crewInv } = data;
  const invites = requests.filter((r) => r.direction === "invite");
  const apps = requests.filter((r) => r.direction === "application");
  if (!contract && !invites.length && !apps.length && !crewInv.length) return null;

  const run = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try { await fn(); reload(); await refresh(); } catch (e) { setErr((e as Error).message); }
  };

  return (
    <div className="mt-8 space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="text-sm font-black uppercase tracking-wider text-white/60">Команда и контракт</h2>
      {err && <p className="text-sm text-red-400">{err}</p>}

      {contract && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>Контракт с <Link href={`/teams/view/?id=${contract.team_id}`} className="font-bold underline">{contract.teams.name}</Link> — {ROLE_RU[contract.role]},
            {contract.ends_at ? ` до ${fmtDate(contract.ends_at)}` : " бессрочно"}</span>
          {contract.can_leave ? (
            <button className="ml-auto text-red-500 hover:underline" onClick={() => {
              if (confirm(`Покинуть команду «${contract.teams.name}»?`)) run(() => rpc("leave_team"));
            }}>Покинуть команду</button>
          ) : <span className="ml-auto text-xs text-amber-400">Без права ухода — расторгнуть может только владелец</span>}
        </div>
      )}

      {invites.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-red-600/40 bg-red-600/10 p-3 text-sm">
          <span><b>{r.teams.name}</b> приглашает: {ROLE_RU[r.offer_role]}, {r.offer_can_leave ? "с правом ухода" : "без права ухода"}, {r.offer_ends_at ? `до ${fmtDate(r.offer_ends_at)}` : "бессрочно"}</span>
          {r.message && <span className="text-white/60">«{r.message}»</span>}
          <span className="ml-auto flex gap-2">
            <button className={btn} disabled={!!contract} title={contract ? "Сначала освободитесь от текущего контракта" : ""} onClick={() => run(() => rpc("respond_team_request", { req: r.id, accept: true }))}>Принять</button>
            <button className={btnGhost} onClick={() => run(() => rpc("respond_team_request", { req: r.id, accept: false }))}>Отказаться</button>
          </span>
        </div>
      ))}

      {apps.map((r) => (
        <div key={r.id} className="flex items-center gap-3 text-sm text-white/60">
          Заявка в <b className="text-white">{r.teams.name}</b> на рассмотрении
          <button className="ml-auto text-red-500 hover:underline" onClick={() => run(() => rpc("cancel_team_request", { req: r.id }))}>Отозвать</button>
        </div>
      ))}

      {crewInv.map((m) => (
        <div key={m.crew_id} className="flex flex-wrap items-center gap-3 rounded-lg border border-sky-400/40 bg-sky-500/10 p-3 text-sm">
          <span><b>{m.crews.teams.name}</b> зовёт вас гостем в экипаж «{m.crews.name}» #{m.crews.car_number ?? "—"} на гонки на выносливость</span>
          <span className="ml-auto flex gap-2">
            <button className={btn} onClick={() => run(() => rpc("respond_crew_invite", { c: m.crew_id, accept: true }))}>Принять</button>
            <button className={btnGhost} onClick={() => run(() => rpc("respond_crew_invite", { c: m.crew_id, accept: false }))}>Отказаться</button>
          </span>
        </div>
      ))}
    </div>
  );
}
