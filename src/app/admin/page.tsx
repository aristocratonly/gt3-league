"use client";

import { GoalsAdmin } from "@/components/admin/GoalsAdmin";
import { AuditLog } from "@/components/admin/AuditLog";
import { LeagueRulesAdmin } from "@/components/admin/LeagueRulesAdmin";
import { PartnersAdmin } from "@/components/admin/PartnersAdmin";
import { DriversAdmin } from "@/components/admin/DriversAdmin";
import { TeamsAdmin } from "@/components/admin/TeamsAdmin";
import { LicenseRequestsAdmin } from "@/components/admin/LicenseRequestsAdmin";
import { CalendarAdmin } from "@/components/admin/CalendarAdmin";
import { TeamApplicationsAdmin } from "@/components/admin/TeamApplicationsAdmin";
import { BroadcastAdmin } from "@/components/admin/BroadcastAdmin";
import { RulesAdmin } from "@/components/admin/RulesAdmin";
import { NewsAdmin } from "@/components/admin/NewsAdmin";
import { EconomyAdmin } from "@/components/admin/EconomyAdmin";
import { DiscordAdmin } from "@/components/admin/DiscordAdmin";
import { TransfersAdmin } from "@/components/admin/TransfersAdmin";
import { AwardsAdmin } from "@/components/admin/AwardsAdmin";
import { SeasonCloseAdmin } from "@/components/admin/SeasonCloseAdmin";
import { DirectorAppsAdmin } from "@/components/admin/DirectorAppsAdmin";
import { PanelShell } from "@/components/panel/PanelShell";

export default function AdminPage() {
  return (
    <PanelShell
      title="Админка"
      roles={["admin", "moderator"]}
      tabs={[
        { key: "drivers", label: "Пилоты", render: () => <DriversAdmin /> },
        { key: "calendar", label: "Календарь", roles: ["admin"], render: () => <CalendarAdmin /> },
        { key: "teams", label: "Команды", roles: ["admin"], render: () => <TeamsAdmin /> },
        { key: "team-apps", label: "Заявки директоров", render: () => <><DirectorAppsAdmin /><TeamApplicationsAdmin /></> },
        { key: "licenses", label: "Заявки на лицензию", render: () => <LicenseRequestsAdmin /> },
        { key: "season", label: "Итоги сезона", roles: ["admin"], render: () => <SeasonCloseAdmin /> },
        { key: "transfers", label: "Трансферы", roles: ["admin"], render: () => <TransfersAdmin /> },
        { key: "awards", label: "Награды", roles: ["admin"], render: () => <AwardsAdmin /> },
        { key: "league-rules", label: "Правила лиги", roles: ["admin"], render: () => <LeagueRulesAdmin /> },
        { key: "economy", label: "Экономика", roles: ["admin"], render: () => <><EconomyAdmin /><GoalsAdmin /></> },
        { key: "rules", label: "Регламент", roles: ["admin"], render: () => <RulesAdmin /> },
        { key: "news", label: "Новости", roles: ["admin"], render: () => <NewsAdmin /> },
        { key: "partners", label: "Партнёры", roles: ["admin"], render: () => <PartnersAdmin /> },
        { key: "discord", label: "Discord", roles: ["admin"], render: () => <DiscordAdmin /> },
        { key: "log", label: "Журнал", roles: ["admin"], render: () => <AuditLog /> },
        { key: "broadcast", label: "Объявления", roles: ["admin"], render: () => <BroadcastAdmin /> },
      ]}
    />
  );
}
