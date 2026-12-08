"use client";

import { driverName } from "@/lib/name";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabase, type Profile } from "@/lib/supabase";
import type { EntryStatus, Penalty, RaceEvent, Result, Team } from "@/lib/types";
import { ENTRY_STATUS_LABEL, PENALTY_LABEL } from "@/lib/types";
import { ProtestBlock } from "@/components/ProtestBlock";
import { fmtDateTime, fmtGap, fmtLap, flag, STATUS_LABEL } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { DriverOfDay, PodiumPrediction, QualifyingBlock, StreamBlock } from "@/components/EventExtras";
import { startRobloxLogin } from "@/lib/roblox-auth";
import { Countdown } from "@/components/Countdown";
import { RaceTypeBadge } from "@/components/panel/PanelShell";
import { EnduranceEntries } from "@/components/EnduranceEntries";
import { Empty, LicenseBadge, Loading, Page, TeamDot } from "@/components/ui";

export default function Wrapper() {
  return <Suspense fallback={<Page><Loading /></Page>}><EventView /></Suspense>;
}

type Entry = { profile_id: string; status: EntryStatus; profiles: Profile };

function EventView() {
  const id = useSearchParams().get("id") ?? "";
  const { profile: me } = useAuth();
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"results" | "grid" | "entries">("results");

  const { data, error, loading, reload } = useQuery(async () => {
    const ev = await must(supabase.from("events").select("*, tracks(*)").eq("id", id).maybeSingle()) as RaceEvent | null;
    if (!ev) return null;
    const [entries, results, penalties, teams] = await Promise.all([
      must(supabase.from("event_entries").select("profile_id, status, profiles!event_entries_profile_id_fkey(*)").eq("event_id", id)),
      must(supabase.from("results").select("*, profiles(*)").eq("event_id", id)),
      must(supabase.from("penalties").select("*, profiles!penalties_profile_id_fkey(username, display_name, first_name, last_name)").eq("event_id", id)),
      must(supabase.from("teams").select("*")),
    ]);
    return {
      ev,
      entries: entries as unknown as Entry[],
      results: results as (Result & { profiles: Profile })[],
      penalties: penalties as (Penalty & { profiles: Pick<Profile, "username" | "display_name"> })[],
      teams: new Map((teams as Team[]).map((t) => [t.id, t])),
    };
  }, [id]);

  if (error) return <Page><Empty>Ошибка: {error}</Empty></Page>;
  if (loading && !data) return <Page><Loading /></Page>;
  if (!data) return <Page><Empty>Этап не найден</Empty></Page>;

  const { ev, entries, results, penalties, teams } = data;
  const myEntry = me ? entries.find((e) => e.profile_id === me.id) : undefined;
  const registered = !!myEntry;
  const active = entries.filter((e) => e.status !== "rejected");
  const full = ev.max_entries != null && active.length >= ev.max_entries;
  const open = ev.status === "scheduled" && new Date(ev.starts_at) > new Date();
  const hasResults = results.length > 0;
  const activeTab = hasResults ? tab : "entries";

  const finishers = [...results].sort((a, b) =>
    (a.finish_position ?? 999) - (b.finish_position ?? 999) || (b.laps ?? 0) - (a.laps ?? 0));
  const grid = [...results].filter((r) => r.grid_position).sort((a, b) => a.grid_position! - b.grid_position!);
  const leaderTime = finishers[0]?.total_time_ms;
  const leaderLaps = finishers[0]?.laps;
  const fastest = results.reduce<number | null>((m, r) => r.best_lap_ms && (m == null || r.best_lap_ms < m) ? r.best_lap_ms : m, null);

  const toggle = async () => {
    if (!me) return startRobloxLogin();
    setBusy(true);
    if (registered) await supabase.from("event_entries").delete().eq("event_id", ev.id).eq("profile_id", me.id);
    else await supabase.from("event_entries").insert({ event_id: ev.id, profile_id: me.id });
    setBusy(false);
    reload();
  };

  const driverCell = (p: Profile, teamId?: string | null) => {
    const t = teams.get(teamId ?? p.team_id ?? "");
    return (
      <Link href={`/drivers/view/?id=${p.id}`} className="flex items-center gap-3 hover:text-red-500">
        <TeamDot color={t?.color_primary} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.avatar_url ?? undefined} alt="" className="h-7 w-7 rounded-full bg-white/10" />
        <span className="font-semibold">{driverName(p)}</span>
        {p.race_number != null && <span className="text-white/40">#{p.race_number}</span>}
        <span className="text-white/40">{t?.name}</span>
      </Link>
    );
  };

  return (
    <>
      <div className="relative overflow-hidden border-b border-white/10 bg-gradient-to-br from-red-900/50 to-transparent">
        {ev.tracks?.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={ev.tracks.image_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-20" />
        )}
        <div className="relative mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-6 px-6 py-12">
          <div>
            <Link href="/calendar/" className="text-sm text-white/50 hover:text-white">← Календарь</Link>
            <div className="mt-3 flex items-center gap-3"><RaceTypeBadge type={ev.race_type} /><span className="text-xs font-bold uppercase tracking-widest text-red-400">Этап {ev.round} · {STATUS_LABEL[ev.status]}</span></div>
            <h1 className="mt-1 text-5xl font-black italic uppercase">{ev.title}</h1>
            <p className="mt-2 text-white/70">
              {flag(ev.tracks?.country)} {ev.tracks?.name ?? "Трасса не указана"}
              {ev.tracks?.length_km && ` · ${ev.tracks.length_km} км`} · {fmtDateTime(ev.starts_at)}
            </p>
            {ev.format && <p className="mt-1 text-sm text-white/50">{ev.format}</p>}
          </div>
          <div className="flex flex-col items-end gap-4">
            {open && <Countdown to={ev.starts_at} />}
            <div className="flex gap-3">
              {ev.server_link && myEntry?.status === "confirmed" && (
                <a href={ev.server_link} target="_blank" rel="noreferrer" className="rounded border border-white/20 px-4 py-2 text-sm font-bold uppercase hover:bg-white/10">Сервер Roblox</a>
              )}
              {open && ev.race_type === "endurance" && (
                <span className="max-w-xs text-right text-sm text-white/60">Гонка на выносливость: экипаж ({ev.crew_min}–{ev.crew_max} пилота) заявляет владелец команды в кабинете команды.</span>
              )}
              {open && ev.race_type !== "endurance" && me && !me.team_id && !registered && (
                <span className="max-w-xs text-right text-sm text-white/60">
                  В гонках участвуют только пилоты команд. <Link href="/teams/" className="text-red-400 hover:underline">Выбрать команду</Link>
                </span>
              )}
              {open && ev.race_type !== "endurance" && (!me || me.team_id || registered) && (
                <button onClick={toggle} disabled={busy || (!registered && full)}
                  className={`rounded px-5 py-2 text-sm font-bold uppercase disabled:opacity-50 ${registered ? "border border-white/20 hover:bg-white/10" : "bg-red-600 hover:bg-red-500"}`}>
                  {!me ? "Войти, чтобы записаться" : registered ? "Отменить запись" : full ? "Мест нет" : "Записаться"}
                </button>
              )}
            </div>
            {myEntry && <div className={`text-sm font-bold ${myEntry.status === "confirmed" ? "text-emerald-400" : myEntry.status === "rejected" ? "text-white/40" : "text-amber-300"}`}>Ваша заявка: {ENTRY_STATUS_LABEL[myEntry.status]}</div>}
            {ev.race_type !== "endurance" && <div className="text-sm text-white/50">{active.length}{ev.max_entries ? ` / ${ev.max_entries}` : ""} пилотов записано</div>}
          </div>
        </div>
      </div>

      <Page>
        {/* До старта: где я сейчас */}
        {open && me && ev.race_type !== "endurance" && (
          <div className="mb-8 grid gap-2 sm:grid-cols-3">
            {[
              ["Запись", registered, registered ? "Вы записаны" : "Нажмите «Записаться»"],
              ["Допуск", myEntry?.status === "confirmed", myEntry?.status === "confirmed" ? "Директор гонки допустил вас" : myEntry?.status === "rejected" ? "Заявка отклонена" : "Ждём решения директора гонки"],
              ["Сервер", myEntry?.status === "confirmed" && !!ev.server_link, myEntry?.status === "confirmed" ? (ev.server_link ? "Ссылка открыта · напомним за час" : "Ссылку добавят ближе к старту") : "Откроется после допуска"],
            ].map(([t, ok, d], i) => (
              <div key={t as string} className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${ok ? "border-emerald-500/30 bg-emerald-500/5" : "border-white/10 bg-white/[0.03]"}`}>
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-black ${ok ? "bg-emerald-500 text-black" : "bg-white/10"}`}>{ok ? "✓" : i + 1}</span>
                <span><span className="block text-sm font-bold">{t as string}</span><span className="block text-xs text-white/50">{d as string}</span></span>
              </div>
            ))}
          </div>
        )}

        {/* После гонки: подиум */}
        {hasResults && finishers.filter((r) => r.status === "finished").length >= 1 && (
          <div className="mb-10 grid grid-cols-3 items-end gap-3 sm:mx-auto sm:max-w-2xl">
            {[1, 0, 2].map((idx) => {
              const r = finishers.filter((x) => x.status === "finished")[idx];
              if (!r) return <div key={idx} />;
              const h = ["h-36", "h-28", "h-20"][idx];
              const c = ["from-yellow-500/40 ring-yellow-400/50", "from-zinc-300/30 ring-zinc-300/40", "from-amber-700/40 ring-amber-600/40"][idx];
              return (
                <Link key={r.id} href={`/drivers/view/?id=${r.profile_id}`} className="group flex flex-col items-center text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={r.profiles.avatar_url ?? undefined} alt="" className={`mb-2 rounded-full bg-white/10 transition group-hover:scale-105 ${idx === 0 ? "h-24 w-24" : "h-16 w-16"}`} />
                  <div className="truncate text-sm font-black uppercase italic">{driverName(r.profiles)}</div>
                  <div className="mb-2 text-xs text-white/45">{teams.get(r.team_id ?? "")?.name ?? ""} · {Number(r.points)} очк.</div>
                  <div className={`flex w-full items-start justify-center rounded-t-xl bg-gradient-to-b to-transparent pt-3 ring-1 ${c} ${h}`}>
                    <span className="text-4xl font-black italic">{idx + 1}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        <StreamBlock ev={ev} />
        <DriverOfDay ev={ev} drivers={results.filter((r) => r.status !== "dns").map((r) => r.profiles)} />
        <PodiumPrediction ev={ev} drivers={active.map((e) => e.profiles)} />
        <QualifyingBlock ev={ev} />

        {ev.race_type === "endurance" && <EnduranceEntries eventId={ev.id} />}
        <div className="mb-6 flex gap-2">
          {hasResults && (["results", "grid"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`rounded px-4 py-2 text-sm font-bold uppercase ${activeTab === t ? "bg-white text-black" : "bg-white/5 hover:bg-white/10"}`}>
              {t === "results" ? "Результаты" : "Стартовая решётка"}
            </button>
          ))}
          <button onClick={() => setTab("entries")}
            className={`rounded px-4 py-2 text-sm font-bold uppercase ${activeTab === "entries" ? "bg-white text-black" : "bg-white/5 hover:bg-white/10"}`}>
            Участники
          </button>
        </div>

        {activeTab === "results" && (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-white/40">
              <tr><th className="w-12 py-2">Поз</th><th>Пилот</th><th>Круги</th><th>Время / отрыв</th><th>Лучший круг</th><th>Старт</th><th>Инц.</th><th className="text-right">Очки</th></tr>
            </thead>
            <tbody>
              {finishers.map((r) => (
                <tr key={r.id} className="border-t border-white/5 hover:bg-white/5">
                  <td className="py-2.5 text-lg font-black italic">{r.status === "finished" ? r.finish_position : r.status.toUpperCase()}</td>
                  <td>{driverCell(r.profiles, r.team_id)}</td>
                  <td>{r.laps ?? "—"}</td>
                  <td className="font-mono">
                    {r.status !== "finished" ? "—"
                      : leaderLaps && r.laps && r.laps < leaderLaps ? `+${leaderLaps - r.laps} кр.`
                      : fmtGap(r.total_time_ms, leaderTime)}
                  </td>
                  <td className={`font-mono ${r.best_lap_ms === fastest ? "font-bold text-fuchsia-400" : ""}`}>{fmtLap(r.best_lap_ms)}</td>
                  <td>{r.grid_position ?? "—"}</td>
                  <td>{r.incidents}</td>
                  <td className="text-right font-bold">{Number(r.points)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}

        {activeTab === "grid" && (
          <div className="grid max-w-3xl grid-cols-2 gap-x-10 gap-y-3">
            {grid.map((r) => (
              <div key={r.id} className={`flex items-center gap-4 rounded-lg border border-white/10 bg-white/[0.03] p-3 ${r.grid_position! % 2 === 0 ? "mt-8" : ""}`}>
                <span className="w-8 text-2xl font-black italic">{r.grid_position}</span>
                <div className="min-w-0 flex-1">{driverCell(r.profiles, r.team_id)}</div>
                <span className="font-mono text-xs text-white/50">{fmtLap(r.quali_time_ms)}</span>
              </div>
            ))}
          </div>
        )}

        {activeTab === "entries" && (active.length === 0 ? <Empty>Пока никто не записался</Empty> : (
          <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
            {active.map((e) => (
              <div key={e.profile_id} className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] p-3">
                {driverCell(e.profiles)}
                <span className="flex items-center gap-2">
                  {e.status === "pending" && <span className="text-[10px] font-bold uppercase text-amber-300">ждёт допуска</span>}
                  <LicenseBadge license={e.profiles.license} />
                </span>
              </div>
            ))}
          </div>
        ))}

        {penalties.length > 0 && (
          <>
            <h2 className="mt-14 mb-4 text-2xl font-black italic uppercase">Решения стюардов</h2>
            <div className="space-y-2">
              {penalties.map((p) => (
                <div key={p.id} className="flex gap-4 rounded-lg border border-amber-500/20 bg-amber-500/5 p-4 text-sm">
                  <span className="font-bold">{driverName(p.profiles)}</span>
                  <span className="text-amber-400">{PENALTY_LABEL[p.kind] ?? p.kind}{p.value != null && ` ${p.value}`}</span>
                  <span className="text-white/60">{p.reason}</span>
                </div>
              ))}
            </div>
          </>
        )}
        <ProtestBlock ev={ev} />
      </Page>
    </>
  );
}
