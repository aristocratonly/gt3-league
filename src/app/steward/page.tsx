"use client";

import { PanelShell } from "@/components/panel/PanelShell";
import { Empty } from "@/components/ui";

export default function StewardPage() {
  return (
    <PanelShell
      title="Судейская"
      subtitle="Протесты, штрафы и допуск участников"
      roles={["steward", "race_director", "admin", "moderator"]}
      tabs={[
        { key: "protests", label: "Протесты", render: () => <Empty>Рассмотрение протестов появится на этапе 5</Empty> },
        { key: "penalties", label: "Штрафы", render: () => <Empty>Выдача штрафов появится на этапе 5</Empty> },
        { key: "entries", label: "Допуск на этап", roles: ["race_director", "admin"], render: () => <Empty>Подтверждение участников директором гонки появится на этапе 5</Empty> },
      ]}
    />
  );
}
