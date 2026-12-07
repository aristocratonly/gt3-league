"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { Crew, EntryStatus, Team } from "@/lib/types";
import { ENTRY_STATUS_LABEL } from "@/lib/types";
import { driverName } from "@/lib/name";
import { must, useQuery } from "@/lib/useQuery";
import { Empty, LicenseBadge, Loading, TeamDot } from "@/components/ui";
import { RaceTypeBadge } from "@/components/panel/PanelShell";
import { btn, btnGhost, input } from "@/components/admin/common";
import { EventSelect, useSeasonEvents } from "./EventPicker";

const STATUS_CLS: Record<EntryStatus, string> = { pending: "text-amber-300", confirmed: "text-emerald-400", rejected: "text-white/40" };

/** Директор гонки допускает пилотов (спринт) и экипажи (выносливость). */
export function EntriesControl() {
  const se = useSeasonEvents();
  const [pick, setPick] = useState<string | null>(null);
  const upcoming = se.data?.events.filter((e) => e.status === "scheduled" || e.status === "live") ?? [];
  const ev = upcoming.find((e) => e.id === pick) ?? upcoming[0] ?? null;

  if (se.error) return <Empty>Ошибка: {se.error}</Empty>;
  if (!se.data) return <Loading />;
  if (!ev) return <Empty>Нет предстоящих этапов</Empty>;

  return (
    <>
      <div className="mb-6 flex items-center gap-3">
        <EventSelect events={upcoming} value={ev.id} onChange={setPick} />
        <RaceTypeBadge type={ev.race_type} />
      </div>
      {ev.race_type === "sprint" ? <SprintEntries key={ev.id} eventId={ev.id} /> : <CrewEntries key={ev.id} eventId={ev.id} />}
    </>
  );
}

function Decide({ status, onSet }: { status: EntryStatus; onSet: (s: EntryStatus, note?: string) => void }) {
  const [note, setNote] = useState("");
  return (
    <span className="ml-auto flex items-center gap-2">
      <span className={`w-28 text-right text-xs font-bold uppercase ${STATUS_CLS[status]}`}>{ENTRY_STATUS_LABEL[status]}</span>
      {status !== "confirmed" && <button className={btn} onClick={() => onSet("confirmed")}>Допустить</button>}
      {status !== "rejected" && (
        <>
          <input className={`${input} w-48`} placeholder="Причина отказа" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className={btnGhost} onClick={() => onSet("rejected", note)}>Отказать</button>
        </>
      )}
    </span>
  );
}

type SE = { profile_id: string; status: EntryStatus; note: string | null; profiles: Profile & { teams: Team | null } };

function SprintEntries({ eventId }: { eventId: string }) {
  const [err, setErr] = useState<string | null>(null);
  const { data, error, reload } = useQuery(async () =>
    must(supabase.from("event_entries").select("profile_id, status, note, profiles!event_entries_profile_id_fkey(*, teams!profiles_team_id_fkey(*))").eq("event_id", eventId).order("created_at")) as unknown as Promise<SE[]>, [eventId]);
  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;
  if (!data.length) return <Empty>На этап пока никто не записался</Empty>;

  const set = async (pid: string, status: EntryStatus, note?: string) => {
    setErr(null);
    const { error } = await supabase.from("event_entries").update({ status, note: note || null }).eq("event_id", eventId).eq("profile_id", pid);
    if (error) setErr(error.message); else reload();
  };
  const pending = data.filter((e) => e.status === "pending");
  const confirmAll = async () => {
    setErr(null);
    const { error } = await supabase.from("event_entries").update({ status: "confirmed" }).eq("event_id", eventId).eq("status", "pending");
    if (error) setErr(error.message); else reload();
  };

  return (
    <>
      <div className="mb-4 flex items-center gap-4 text-sm text-white/60">
        Записались: {data.length} · допущены: {data.filter((e) => e.status === "confirmed").length} · ждут: {pending.length}
        {pending.length > 1 && <button className={`${btnGhost} ml-auto`} onClick={confirmAll}>Допустить всех ожидающих</button>}
      </div>
      {err && <p className="mb-3 text-sm text-red-400">{err}</p>}
      <div className="space-y-2">
        {data.map((e) => (
          <div key={e.profile_id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 p-3">
            <span className="w-12 text-xl font-black text-white/30">#{e.profiles.race_number ?? "—"}</span>
            <Link href={`/drivers/view/?id=${e.profile_id}`} className="font-bold hover:text-red-500">{driverName(e.profiles)}</Link>
            <LicenseBadge license={e.profiles.license} />
            <span className="text-xs text-white/50">SR {Number(e.profiles.safety_rating).toFixed(2)}</span>
            {e.profiles.teams && <span className="flex items-center gap-1.5 text-xs text-white/60"><TeamDot color={e.profiles.teams.color_primary} />{e.profiles.teams.name}</span>}
            {e.profiles.is_banned && <span className="text-xs font-bold uppercase text-red-500">Забанен</span>}
            <Decide status={e.status} onSet={(s, n) => set(e.profile_id, s, n)} />
          </div>
        ))}
      </div>
    </>
  );
}

type CE = { crew_id: string; status: EntryStatus; crews: Crew & { teams: Team } };
type CD = { crew_id: string; profiles: Profile };

function CrewEntries({ eventId }: { eventId: string }) {
  const [err, setErr] = useState<string | null>(null);
  const { data, error, reload } = useQuery(async () => {
    const [entries, drivers] = await Promise.all([
      must(supabase.from("crew_entries").select("crew_id, status, crews(*, teams(*))").eq("event_id", eventId).order("created_at")),
      must(supabase.from("crew_entry_drivers").select("crew_id, profiles(*)").eq("event_id", eventId)),
    ]);
    return { entries: entries as unknown as CE[], drivers: drivers as unknown as CD[] };
  }, [eventId]);
  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;
  if (!data.entries.length) return <Empty>Экипажи ещё не заявлены</Empty>;

  const set = async (cid: string, status: EntryStatus, note?: string) => {
    setErr(null);
    const { error } = await supabase.from("crew_entries").update({ status, note: note || null }).eq("event_id", eventId).eq("crew_id", cid);
    if (error) setErr(error.message); else reload();
  };

  return (
    <>
      {err && <p className="mb-3 text-sm text-red-400">{err}</p>}
      <div className="space-y-2">
        {data.entries.map((e) => (
          <div key={e.crew_id} className="rounded-xl border border-sky-400/20 p-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xl font-black text-sky-300">#{e.crews.car_number ?? "—"}</span>
              <span className="font-bold">{e.crews.name}</span>
              <span className="flex items-center gap-1.5 text-xs text-white/60"><TeamDot color={e.crews.teams.color_primary} />{e.crews.teams.name}</span>
              <Decide status={e.status} onSet={(s, n) => set(e.crew_id, s, n)} />
            </div>
            <div className="mt-2 flex flex-wrap gap-3 pl-12 text-sm text-white/70">
              {data.drivers.filter((d) => d.crew_id === e.crew_id).map((d) => (
                <span key={d.profiles.id} className="flex items-center gap-1.5">{driverName(d.profiles)} <LicenseBadge license={d.profiles.license} /></span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
