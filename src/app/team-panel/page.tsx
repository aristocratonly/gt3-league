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
import { teamTabs } from "@/components/team-panel/tabs";
import { MyTeamBlock } from "@/components/MyTeamBlock";

/** Кабинет директора: только своя команда. Управление чужими командами — в админке. */
export default function TeamPanelPage() {
  const { profile, loading } = useAuth();
  const [seasonPick, setSeasonPick] = useState<string | null>(null);

  const { data, error } = useQuery(async () => {
    if (!profile) return null;
    const [teams, seasons] = await Promise.all([
      must(supabase.from("teams").select("*").eq("owner_id", profile.id).eq("status", "active").limit(1)),
      must(supabase.from("seasons").select("*").order("starts_on", { ascending: false })),
    ]);
    return { team: (teams as Team[])[0] ?? null, seasons: seasons as Season[] };
  }, [profile?.id]);

  if (loading || (profile && !data && !error)) return <Page><Loading /></Page>;
  if (error) return <Page><Empty>Ошибка: {error}</Empty></Page>;

  const team = data?.team ?? null;
  if (profile && !team) {
    return (
      <Page>
        {/* сюда ведут старые ссылки из приглашений: пилот видит и принимает приглашение прямо здесь */}
        <div className="mb-8"><MyTeamBlock /></div>
        <Empty>
          Кабинет команды открыт только директору.{" "}
          <Link href="/teams/" className="text-red-500 hover:underline">Посмотреть команды лиги →</Link>
        </Empty>
      </Page>
    );
  }

  const seasons = data?.seasons ?? [];
  const season = seasons.find((s) => s.id === seasonPick) ?? seasons.find((s) => s.is_active) ?? seasons[0] ?? null;
  const ctx: TeamCtx | null = team && profile ? { team, me: profile, seasons, season, isOwner: true, canEdit: true } : null;

  const header = ctx && (
    <div className="flex items-center gap-3">
      {seasons.length > 1 && (
        <select className={`${input} w-44`} value={season?.id ?? ""} onChange={(e) => setSeasonPick(e.target.value)}>
          {seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      )}
      <Link href={`/teams/view/?id=${ctx.team.id}`} className="text-sm text-white/50 hover:text-white">Публичная страница →</Link>
    </div>
  );

  return (
    <PanelShell
      title={ctx?.team.name ?? "Моя команда"}
      subtitle="Кабинет директора"
      roles={["team_owner"]}
      header={header}
      tabs={ctx ? teamTabs(ctx) : []}
    />
  );
}
