"use client";

import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { Contract, Crew, CrewMember, RaceEvent } from "@/lib/types";
import { driverName } from "@/lib/name";
import { fmtDateTime } from "@/lib/format";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { Field, btn, btnGhost, input } from "@/components/admin/common";
import { RaceTypeBadge } from "@/components/panel/PanelShell";
import { ReadOnlyNote, Section, type TeamCtx } from "./shared";

type Member = CrewMember & { profiles: Profile };
interface EntryDriver { event_id: string; crew_id: string; profile_id: string }

export function CrewsTab({ ctx }: { ctx: TeamCtx }) {
  const { team, canEdit, season } = ctx;
  const [err, setErr] = useState<string | null>(null);

  const { data, error, reload } = useQuery(async () => {
    if (!season) return null;
    const crews = await must(supabase.from("crews").select("*").eq("team_id", team.id).eq("season_id", season.id).eq("status", "active").order("car_number")) as Crew[];
    const ids = crews.map((c) => c.id);
    const [members, contracts, people, events, entries] = await Promise.all([
      ids.length ? must(supabase.from("crew_members").select("*, profiles(*)").in("crew_id", ids)) : [],
      must(supabase.from("contracts").select("profile_id").eq("team_id", team.id).eq("status", "active")),
      must(supabase.from("profiles").select("id, username, display_name, first_name, last_name, race_number, team_id").eq("onboarded", true).eq("is_banned", false).order("display_name")),
      must(supabase.from("events").select("*, tracks(*)").eq("season_id", season.id).eq("race_type", "endurance").order("round")),
      ids.length ? must(supabase.from("crew_entry_drivers").select("*").in("crew_id", ids)) : [],
    ]);
    return {
      crews, members: members as Member[], teamIds: new Set((contracts as Pick<Contract, "profile_id">[]).map((c) => c.profile_id)),
      people: people as Profile[], events: events as RaceEvent[], entries: entries as EntryDriver[],
    };
  }, [team.id, season?.id]);

  if (!season) return <Empty>Нет активного сезона — экипажи собираются на сезон</Empty>;
  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;

  const run = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try { await fn(); reload(); } catch (e) { setErr((e as Error).message); }
  };
  const taken = new Set(data.members.map((m) => m.profile_id));

  return (
    <>
      {!canEdit && <ReadOnlyNote />}
      <div className="mb-6 rounded-xl border border-sky-400/30 bg-sky-500/5 p-4 text-sm text-white/70">
        <RaceTypeBadge type="endurance" />
        <p className="mt-2">Экипажи нужны только для гонок на выносливость. Экипаж собирается на весь сезон «{season.name}», а состав на конкретную гонку можно менять ниже.
          Если своих пилотов не хватает, пригласите гостя: он попадёт в экипаж после подтверждения.</p>
      </div>
      {err && <p className="mb-4 text-sm text-red-400">{err}</p>}

      <Section title={`Экипажи · ${data.crews.length}`}>
        {data.crews.length === 0 && <Empty>Экипажей пока нет</Empty>}
        <div className="grid gap-4 xl:grid-cols-2">
          {data.crews.map((c) => (
            <CrewCard key={c.id} crew={c} canEdit={canEdit} run={run}
              members={data.members.filter((m) => m.crew_id === c.id)}
              candidates={data.people.filter((p) => !taken.has(p.id))} teamIds={data.teamIds} />
          ))}
        </div>
        {canEdit && <NewCrew teamId={team.id} seasonId={season.id} onDone={reload} onError={setErr} />}
      </Section>

      <Section title="Заявки на гонки на выносливость">
        {data.events.length === 0 ? <Empty>В этом сезоне нет гонок на выносливость</Empty> : (
          <div className="space-y-4">
            {data.events.map((ev) => (
              <EventLineups key={ev.id} ev={ev} crews={data.crews} members={data.members} entries={data.entries.filter((e) => e.event_id === ev.id)} canEdit={canEdit} run={run} />
            ))}
          </div>
        )}
      </Section>
    </>
  );
}

function CrewCard({ crew, members, candidates, teamIds, canEdit, run }: {
  crew: Crew; members: Member[]; candidates: Profile[]; teamIds: Set<string>; canEdit: boolean;
  run: (fn: () => Promise<unknown>) => void;
}) {
  const [pick, setPick] = useState("");
  const own = candidates.filter((p) => teamIds.has(p.id));
  const others = candidates.filter((p) => !teamIds.has(p.id));

  return (
    <div className="rounded-xl border border-white/10 p-5">
      <div className="mb-3 flex items-center gap-3">
        <span className="rounded bg-sky-500/15 px-2 py-1 text-lg font-black text-sky-300">#{crew.car_number ?? "—"}</span>
        <span className="text-lg font-black uppercase italic">{crew.name}</span>
        {canEdit && (
          <button className="ml-auto text-xs text-white/40 hover:text-red-500" onClick={() => {
            if (confirm(`Расформировать экипаж «${crew.name}»?`)) run(async () => { const { error } = await supabase.from("crews").update({ status: "archived" }).eq("id", crew.id); if (error) throw error; });
          }}>Расформировать</button>
        )}
      </div>
      {members.length === 0 ? <p className="text-sm text-white/40">Состав пуст</p> : (
        <ul className="space-y-1.5">
          {members.map((m) => (
            <li key={m.profile_id} className="flex items-center gap-2 text-sm">
              <span className="w-10 text-white/40">#{m.profiles.race_number ?? "—"}</span>
              <span className="font-semibold">{driverName(m.profiles)}</span>
              {m.is_lead && <span className="rounded bg-white/10 px-1.5 text-[10px] font-bold uppercase">Первый пилот</span>}
              {m.is_guest && <span className="rounded bg-amber-500/15 px-1.5 text-[10px] font-bold uppercase text-amber-300">Гость</span>}
              {m.status === "pending" && <span className="text-xs text-white/40">ждёт подтверждения</span>}
              {canEdit && (
                <span className="ml-auto flex gap-3 text-xs">
                  {!m.is_lead && !m.is_guest && <button className="text-white/50 hover:text-white" onClick={() => run(async () => {
                    await rpc("remove_crew_member", { c: crew.id, driver: m.profile_id });
                    await rpc("add_crew_member", { c: crew.id, driver: m.profile_id, lead: true });
                  })}>Сделать первым</button>}
                  <button className="text-red-500 hover:underline" onClick={() => run(() => rpc("remove_crew_member", { c: crew.id, driver: m.profile_id }))}>Убрать</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="mt-4 flex gap-2">
          <select className={input} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Добавить пилота…</option>
            {own.length > 0 && <optgroup label="Пилоты команды">{own.map((p) => <option key={p.id} value={p.id}>{driverName(p)} #{p.race_number ?? "—"}</option>)}</optgroup>}
            <optgroup label="Гости (нужно согласие)">{others.map((p) => <option key={p.id} value={p.id}>{driverName(p)} #{p.race_number ?? "—"}</option>)}</optgroup>
          </select>
          <button className={btnGhost} disabled={!pick} onClick={() => { run(() => rpc("add_crew_member", { c: crew.id, driver: pick, lead: members.length === 0 })); setPick(""); }}>Добавить</button>
        </div>
      )}
    </div>
  );
}

function NewCrew({ teamId, seasonId, onDone, onError }: { teamId: string; seasonId: string; onDone: () => void; onError: (e: string | null) => void }) {
  const [f, setF] = useState({ name: "", car_number: "" });
  const create = async () => {
    onError(null);
    if (!f.name.trim()) return onError("Укажите название экипажа");
    const { error } = await supabase.from("crews").insert({ team_id: teamId, season_id: seasonId, name: f.name.trim(), car_number: f.car_number ? Number(f.car_number) : null });
    if (error) return onError(error.code === "23505" ? "Название или номер машины уже заняты в этом сезоне" : error.message);
    setF({ name: "", car_number: "" }); onDone();
  };
  return (
    <div className="mt-4 grid items-end gap-3 rounded-xl border border-dashed border-white/15 p-4 md:grid-cols-[1fr_8rem_auto]">
      <Field label="Новый экипаж"><input className={input} placeholder="Например, «Экипаж №1»" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Номер машины"><input className={input} value={f.car_number} onChange={(e) => setF({ ...f, car_number: e.target.value.replace(/\D/g, "").slice(0, 3) })} /></Field>
      <button className={btn} onClick={create}>Создать</button>
    </div>
  );
}

function EventLineups({ ev, crews, members, entries, canEdit, run }: {
  ev: RaceEvent; crews: Crew[]; members: Member[]; entries: EntryDriver[]; canEdit: boolean;
  run: (fn: () => Promise<unknown>) => void;
}) {
  const open = ev.status === "scheduled";
  return (
    <div className="rounded-xl border border-white/10 p-5">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <RaceTypeBadge type="endurance" />
        <span className="font-black uppercase">R{ev.round} · {ev.title}</span>
        <span className="text-sm text-white/50">{fmtDateTime(ev.starts_at)}{ev.duration_min ? ` · ${Math.round(ev.duration_min / 60 * 10) / 10} ч` : ""}</span>
        <span className="ml-auto text-xs text-white/40">в экипаже {ev.crew_min}–{ev.crew_max} пилота · норма за рулём {ev.min_drive_pct}%</span>
      </div>
      {crews.length === 0 ? <p className="text-sm text-white/40">Сначала создайте экипаж</p> : (
        <div className="space-y-3">
          {crews.map((c) => (
            <Lineup key={c.id} ev={ev} crew={c} open={open && canEdit}
              members={members.filter((m) => m.crew_id === c.id && m.status === "active")}
              current={entries.filter((e) => e.crew_id === c.id).map((e) => e.profile_id)} run={run} />
          ))}
        </div>
      )}
    </div>
  );
}

function Lineup({ ev, crew, members, current, open, run }: {
  ev: RaceEvent; crew: Crew; members: Member[]; current: string[]; open: boolean;
  run: (fn: () => Promise<unknown>) => void;
}) {
  const entered = current.length > 0;
  const [sel, setSel] = useState<string[]>(entered ? current : members.map((m) => m.profile_id).slice(0, ev.crew_max));
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg bg-white/[0.03] px-4 py-3">
      <span className="w-40 font-bold">#{crew.car_number ?? "—"} {crew.name}</span>
      <div className="flex flex-wrap gap-2">
        {members.length === 0 && <span className="text-sm text-white/40">нет подтверждённых пилотов</span>}
        {members.map((m) => (
          <label key={m.profile_id} className={`flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-sm ring-1 ${sel.includes(m.profile_id) ? "bg-sky-500/15 ring-sky-400/50" : "ring-white/10"} ${!open ? "pointer-events-none opacity-70" : ""}`}>
            <input type="checkbox" className="accent-sky-400" checked={sel.includes(m.profile_id)} onChange={() => toggle(m.profile_id)} disabled={!open} />
            {driverName(m.profiles)}
          </label>
        ))}
      </div>
      <span className={`ml-auto text-xs ${entered ? "text-emerald-400" : "text-white/40"}`}>{entered ? "Заявлен" : "Не заявлен"}</span>
      {open && (
        <>
          <button className={btn} onClick={() => run(() => rpc("enter_crew", { ev: ev.id, c: crew.id, drivers: sel }))}>{entered ? "Обновить состав" : "Заявить"}</button>
          {entered && <button className={btnGhost} onClick={() => run(() => rpc("withdraw_crew", { ev: ev.id, c: crew.id }))}>Снять</button>}
        </>
      )}
    </div>
  );
}
