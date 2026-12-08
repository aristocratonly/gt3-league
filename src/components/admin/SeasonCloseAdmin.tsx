"use client";

import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import { driverName } from "@/lib/name";
import type { Season, Team } from "@/lib/types";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { Empty, Loading } from "@/components/ui";
import { Field, btn, input } from "./common";

type Pts = { season_id: string; profile_id: string; team_id: string | null; race_type: string; event_id: string; points: number; finish_position: number | null; status: string };
type Crew = { event_id: string; team_id: string | null; points: number };

/** Итоги сезона: сайт предлагает призёров по таблицам, админ подтверждает — титулы вручаются, сезон закрывается. */
export function SeasonCloseAdmin() {
  const base = useQuery(async () => {
    const [seasons, teams, profiles] = await Promise.all([
      must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })),
      must(supabase.from("teams").select("*")),
      must(supabase.from("profiles").select("*")),
    ]);
    return { seasons: seasons as Season[], teams: teams as Team[], profiles: profiles as Profile[] };
  });
  const [picked, setPicked] = useState("");
  const seasonId = picked || base.data?.seasons.find((s) => s.is_active)?.id || base.data?.seasons[0]?.id || "";

  const q = useQuery(async () => {
    if (!seasonId) return null;
    const events = (await must(supabase.from("events").select("id, season_id, race_type").eq("status", "finished"))) as { id: string; season_id: string; race_type: string }[];
    const ids = events.filter((e) => e.season_id === seasonId).map((e) => e.id);
    const [all, crews] = await Promise.all([
      must(supabase.from("driver_points").select("*")) as Promise<Pts[]>,
      ids.length ? must(supabase.from("crew_results").select("event_id, team_id, points").in("event_id", ids)) as Promise<Crew[]> : Promise.resolve([] as Crew[]),
    ]);
    return { all, crews, seasonEvents: new Set(ids), evType: new Map(events.map((e) => [e.id, e.race_type])) };
  }, [seasonId]);

  const sugg = (() => {
    if (!q.data || !base.data || !seasonId) return null;
    const { all, crews, evType } = q.data;
    const mine = all.filter((r) => r.season_id === seasonId);
    const drv = new Map<string, { pts: number; wins: number }>();
    for (const r of mine) {
      const x = drv.get(r.profile_id) ?? { pts: 0, wins: 0 };
      x.pts += Number(r.points); if (r.status === "finished" && r.finish_position === 1) x.wins++;
      drv.set(r.profile_id, x);
    }
    const ranked = [...drv.entries()].sort((a, b) => b[1].pts - a[1].pts || b[1].wins - a[1].wins);
    const team = new Map<string, number>();
    for (const r of mine) if (r.team_id && evType.get(r.event_id) === "sprint") team.set(r.team_id, (team.get(r.team_id) ?? 0) + Number(r.points));
    for (const c of crews) if (c.team_id) team.set(c.team_id, (team.get(c.team_id) ?? 0) + Number(c.points));
    const teamRanked = [...team.entries()].sort((a, b) => b[1] - a[1]);
    // новичок: первый старт в лиге — в этом сезоне
    const debutedBefore = new Set(all.filter((r) => r.season_id !== seasonId && !q.data!.seasonEvents.has(r.event_id)).map((r) => r.profile_id));
    const rookies = ranked.filter(([id]) => !debutedBefore.has(id));
    return { ranked, teamRanked, rookies };
  })();

  const [over, setOver] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  if (base.error || q.error) return <Empty>Ошибка: {base.error ?? q.error}</Empty>;
  if (!base.data) return <Loading />;
  const season = base.data.seasons.find((s) => s.id === seasonId);
  const prof = new Map(base.data.profiles.map((p) => [p.id, p]));
  const teamBy = new Map(base.data.teams.map((t) => [t.id, t]));
  const pick = (k: string, d?: string) => (k in over ? over[k] : d ?? "");
  const v = sugg ? {
    champion: pick("champion", sugg.ranked[0]?.[0]), vice: pick("vice", sugg.ranked[1]?.[0]), third: pick("third", sugg.ranked[2]?.[0]),
    team: pick("team", sugg.teamRanked[0]?.[0]), rookie: pick("rookie", sugg.rookies[0]?.[0]),
  } : null;

  const close = async () => {
    if (!v || !season) return;
    if (!confirm(`Завершить «${season.name}»? Титулы будут вручены и объявлены в Discord, сезон станет неактивным.`)) return;
    setMsg(null);
    try {
      await rpc("season_close", { s: season.id, champion: v.champion || null, vice: v.vice || null, third: v.third || null, team: v.team || null, rookie: v.rookie || null });
      setMsg({ ok: true, t: "Сезон завершён, титулы вручены" }); base.reload();
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
  };

  const driverSelect = (k: string, label: string, list: [string, { pts: number }][]) => (
    <Field label={label}>
      <select className={input} value={v ? (v as Record<string, string>)[k] : ""} onChange={(e) => setOver({ ...over, [k]: e.target.value })}>
        <option value="">— не вручать —</option>
        {list.map(([id, x]) => <option key={id} value={id}>{prof.get(id) ? driverName(prof.get(id)!) : id} · {x.pts} очк.</option>)}
      </select>
    </Field>
  );

  return (
    <div className="max-w-3xl">
      <p className="mb-6 text-sm text-white/55">
        Сайт сам подбирает призёров по итоговым таблицам. Проверьте, при необходимости поправьте и подтвердите: титулы вручатся, в канал объявлений уйдут торжественные сообщения, а сезон закроется.
        Кубок конструкторов получат все пилоты команды-победителя, набиравшие за неё очки.
      </p>
      <Field label="Сезон">
        <select className={`${input} mb-6`} value={seasonId} onChange={(e) => { setPicked(e.target.value); setOver({}); setMsg(null); }}>
          {base.data.seasons.map((s) => <option key={s.id} value={s.id}>{s.name}{s.is_active ? " (активный)" : ""}</option>)}
        </select>
      </Field>
      {!sugg ? <Loading /> : sugg.ranked.length === 0 ? <Empty>В этом сезоне ещё никто не набрал очков</Empty> : (
        <div className="grid gap-4 rounded-2xl border border-white/10 p-5 sm:grid-cols-2">
          {driverSelect("champion", "Чемпион", sugg.ranked)}
          {driverSelect("vice", "Вице-чемпион", sugg.ranked)}
          {driverSelect("third", "Бронзовый призёр", sugg.ranked)}
          {driverSelect("rookie", "Новичок года", sugg.rookies)}
          <Field label="Кубок конструкторов">
            <select className={input} value={v?.team ?? ""} onChange={(e) => setOver({ ...over, team: e.target.value })}>
              <option value="">— не вручать —</option>
              {sugg.teamRanked.map(([id, p]) => <option key={id} value={id}>{teamBy.get(id)?.name ?? id} · {p} очк.</option>)}
            </select>
          </Field>
          <div className="flex items-end">
            <button className={btn} onClick={close}>Завершить сезон</button>
          </div>
          {msg && <div className={`text-sm sm:col-span-2 ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</div>}
        </div>
      )}
      <p className="mt-6 text-xs text-white/40">Новый сезон создаётся во вкладке «Календарь», стартовые бюджеты начисляются в «Экономике».</p>
    </div>
  );
}
