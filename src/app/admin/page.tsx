"use client";

import { DriversAdmin } from "@/components/admin/DriversAdmin";
import { TeamsAdmin } from "@/components/admin/TeamsAdmin";
import { LicenseRequestsAdmin } from "@/components/admin/LicenseRequestsAdmin";
import { TeamApplicationsAdmin } from "@/components/admin/TeamApplicationsAdmin";
import { PanelShell } from "@/components/panel/PanelShell";

export default function AdminPage() {
  return (
    <PanelShell
      title="Админка"
      roles={["admin", "moderator"]}
      note="Этапы, результаты, экономика и статьи появятся на следующих этапах."
      tabs={[
        { key: "drivers", label: "Пилоты", render: () => <DriversAdmin /> },
        { key: "teams", label: "Команды", roles: ["admin"], render: () => <TeamsAdmin /> },
        { key: "team-apps", label: "Анкеты команд", render: () => <TeamApplicationsAdmin /> },
        { key: "licenses", label: "Заявки на лицензию", render: () => <LicenseRequestsAdmin /> },
      ]}
    />
  );
}
