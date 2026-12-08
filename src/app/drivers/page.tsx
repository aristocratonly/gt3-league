"use client";

import Link from "next/link";
import { driverName } from "@/lib/name";

import { useMemo, useState } from "react";
import { supabase, type Profile, type License } from "@/lib/supabase";
import type { Result, Team } from "@/lib/types";
import { computeStats } from "@/lib/stats";
import { must, useQuery } from "@/lib/useQuery";
import { DriverCard } from "@/components/DriverCard";
import { Empty, LICENSE_LABEL, Loading, Page, PageHeader } from "@/components/ui";

type Sort = "ovr" | "rating" | "sr" | "name";

export default function DriversPage() {
  const { data, error } = useQuery(async () => {
    const [profiles, teams, results, contracts] = await Promise.all([
      must(supabase.from("profiles").select("*").eq("is_banned", false).not("team_id", "is", null)),
      must(supabase.from("teams").select("*")),
      must(supabase.from("results").select("*")),
      must(supabase.from("contracts").select("profile_id, role").eq("status", "active")),
    ]);
    // Пилоты лиги — только те, у кого есть действующий контракт (основа или резерв). Остальные — гости.
    const roleOf = new Map((contracts as { profile_id: string; role: "driver" | "reserve" }[]).map((c) => [c.profile_id, c.role]));
    const pilots = (profiles as Profile[]).filter((p) => roleOf.has(p.id));
    return { profiles: pilots, roleOf, teams: teams as Team[], results: results as Result[] };
  });

  const [q, setQ] = useState("");
  const [lic, setLic] = useState<License | "all">("all");
  const [team, setTeam] = useState("all");
  const [role, setRole] = useState<"all" | "driver" | "reserve">("all");
  const [sort, setSort] = useState<Sort>("ovr");

  const rows = useMemo(() => {
    if (!data) return [];
    const teamById = new Map(data.teams.map((t) => [t.id, t]));
    return data.profiles
      .map((p) => ({
        p,
        team: p.team_id ? teamById.get(p.team_id) ?? null : null,
        stats: computeStats(data.results.filter((r) => r.profile_id === p.id), Number(p.safety_rating), p.stat_overrides),
      }))
      .filter(({ p }) => lic === "all" || p.license === lic)
      .filter(({ p }) => team === "all" || p.team_id === team)
      .filter(({ p }) => role === "all" || data.roleOf.get(p.id) === role)
      .filter(({ p }) => !q || `${p.display_name} ${p.username} ${p.race_number ?? ""}`.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) =>
        sort === "ovr" ? b.stats.ovr - a.stats.ovr
        : sort === "rating" ? b.p.rating - a.p.rating
        : sort === "sr" ? Number(b.p.safety_rating) - Number(a.p.safety_rating)
        : (driverName(a.p)).localeCompare(driverName(b.p)));
  }, [data, q, lic, team, role, sort]);

  const sel = "rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-red-600";

  return (
    <Page>
      <PageHeader title="Пилоты" subtitle={data ? `${data.profiles.length} с действующим контрактом` : undefined}>
        <Link href="/drivers/compare/" className="rounded-full border border-white/15 px-4 py-2 text-xs font-bold uppercase hover:bg-white/10">⇄ Сравнить пилотов</Link>
      </PageHeader>
      <div className="mb-8 flex flex-wrap gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по нику или номеру" className={`${sel} w-72`} />
        <select value={lic} onChange={(e) => setLic(e.target.value as License | "all")} className={sel}>
          <option value="all">Все лицензии</option>
          {(Object.keys(LICENSE_LABEL) as License[]).map((l) => <option key={l} value={l}>{LICENSE_LABEL[l]}</option>)}
        </select>
        <select value={team} onChange={(e) => setTeam(e.target.value)} className={sel}>
          <option value="all">Все команды</option>
          {data?.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select value={role} onChange={(e) => setRole(e.target.value as "all" | "driver" | "reserve")} className={sel}>
          <option value="all">Основа и резерв</option>
          <option value="driver">Основной состав</option>
          <option value="reserve">Резерв</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={sel}>
          <option value="ovr">По общему рейтингу карточки</option>
          <option value="rating">По рейтингу пилота</option>
          <option value="sr">По Safety Rating</option>
          <option value="name">По имени</option>
        </select>
      </div>
      {error ? <Empty>Ошибка загрузки: {error}</Empty>
        : !data ? <Loading />
        : rows.length === 0 ? <Empty>{data.profiles.length === 0 ? "В лиге пока нет пилотов с контрактом. Новые пользователи — гости, пока не попадут в команду." : "Пилоты не найдены"}</Empty>
        : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] justify-items-center gap-8">
            {rows.map(({ p, team, stats }) => <DriverCard key={p.id} profile={p} team={team} stats={stats} />)}
          </div>
        )}
    </Page>
  );
}
