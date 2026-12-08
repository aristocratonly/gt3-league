"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Season, Team } from "@/lib/types";
import { must, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { PanelShell } from "@/components/panel/PanelShell";
import { Empty, Loading, Page } from "@/components/ui";
import { input } from "@/components/admin/common";
import type { TeamCtx } from "@/components/team-panel/shared";
import { RosterTab } from "@/components/team-panel/RosterTab";
import { RequestsTab } from "@/components/team-panel/RequestsTab";
import { CrewsTab } from "@/components/team-panel/CrewsTab";
import { FinanceTab } from "@/components/team-panel/FinanceTab";
import { ConstructorsTab, ResultsTab, StatsTab } from "@/components/team-panel/StatsTab";

const ROLES = ["team_owner", "admin", "moderator", "steward"] as const;

export default function TeamPanelPage() {
  const { profile, hasRole, loading } = useAuth();
  const [picked, setPicked] = useState<string | null>(null);
  const [seasonPick, setSeasonPick] = useState<string | null>(null);
  const isStaff = hasRole("admin", "moderator", "steward");

  const { data, error } = useQuery(async () => {
    if (!profile) return null;
    const [teams, seasons] = await Promise.all([
      must(supabase.from("teams").select("*").eq("status", "active").order("name")),
      must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })),
    ]);
    return { teams: teams as Team[], seasons: seasons as Season[] };
  }, [profile?.id]);

  if (loading || (profile && !data && !error)) return <Page><Loading /></Page>;
  if (error) return <Page><Empty>Ошибка: {error}</Empty></Page>;

  const own = data?.teams.find((t) => t.owner_id === profile?.id) ?? null;
  const visible = isStaff ? data?.teams ?? [] : own ? [own] : [];
  const team = visible.find((t) => t.id === picked) ?? own ?? visible[0] ?? null;
  const seasons = data?.seasons ?? [];
  const season = seasons.find((s) => s.id === seasonPick) ?? seasons.find((s) => s.is_active) ?? seasons[0] ?? null;

  if (profile && hasRole(...ROLES) && !team) {
    return <Page><Empty>{hasRole("team_owner") ? "Ваша команда не найдена или расформирована" : "Команд пока нет"}</Empty></Page>;
  }

  const ctx: TeamCtx | null = team && profile ? {
    team, me: profile, seasons, season,
    isOwner: team.owner_id === profile.id,
    canEdit: team.owner_id === profile.id || hasRole("admin"),
  } : null;

  const header = ctx && (
    <div className="flex items-center gap-3">
      {visible.length > 1 && (
        <select className={`${input} w-56`} value={ctx.team.id} onChange={(e) => setPicked(e.target.value)}>
          {visible.map((t) => <option key={t.id} value={t.id}>{t.name}{t.owner_id === profile?.id ? " (моя)" : ""}</option>)}
        </select>
      )}
      {seasons.length > 1 && (
        <select className={`${input} w-44`} value={season?.id ?? ""} onChange={(e) => setSeasonPick(e.target.value)}>
          {seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      )}
      <Link href={`/teams/view/?id=${ctx.team.id}`} className="text-sm text-white/50 hover:text-white">Страница команды →</Link>
    </div>
  );

  return (
    <PanelShell
      // key: при смене команды вкладки перезагружают данные
      key={ctx?.team.id}
      title={ctx?.team.name ?? "Кабинет команды"}
      subtitle={ctx ? (ctx.canEdit ? "Кабинет владельца" : "Кабинет команды · просмотр") : undefined}
      roles={[...ROLES]}
      header={header}
      tabs={ctx ? [
        { key: "stats", label: "Статистика", render: () => <StatsTab ctx={ctx} /> },
        { key: "finance", label: "Финансы", render: () => <FinanceTab ctx={ctx} /> },
        { key: "roster", label: "Состав и контракты", render: () => <RosterTab ctx={ctx} /> },
        { key: "requests", label: "Заявки", render: () => <RequestsTab ctx={ctx} /> },
        { key: "crews", label: "Экипажи", render: () => <CrewsTab ctx={ctx} /> },
        { key: "results", label: "Результаты", render: () => <ResultsTab ctx={ctx} /> },
        { key: "constructors", label: "Кубок конструкторов", render: () => <ConstructorsTab ctx={ctx} /> },
      ] : []}
    />
  );
}
