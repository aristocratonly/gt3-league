"use client";

import { PanelShell } from "@/components/panel/PanelShell";
import { Empty } from "@/components/ui";

export default function PressPage() {
  return (
    <PanelShell
      title="Редакция"
      subtitle="Статьи и модерация"
      roles={["journalist", "moderator", "admin"]}
      tabs={[
        { key: "mine", label: "Мои статьи", roles: ["journalist", "admin"], render: () => <Empty>Редактор статей появится на этапе 7</Empty> },
        { key: "queue", label: "Модерация", roles: ["moderator", "admin"], render: () => <Empty>Очередь модерации появится на этапе 7</Empty> },
      ]}
    />
  );
}
