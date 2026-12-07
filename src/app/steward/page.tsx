"use client";

import { PanelShell } from "@/components/panel/PanelShell";
import { EntriesControl } from "@/components/steward/EntriesControl";
import { ResultsEntry } from "@/components/steward/ResultsEntry";
import { PenaltiesList, ProtestsReview } from "@/components/steward/ProtestsReview";

export default function StewardPage() {
  return (
    <PanelShell
      title="Судейская"
      subtitle="Допуск, результаты, протесты и штрафы"
      roles={["steward", "race_director", "admin"]}
      tabs={[
        { key: "entries", label: "Допуск на этап", roles: ["race_director", "admin"], render: () => <EntriesControl /> },
        { key: "results", label: "Результаты", roles: ["race_director", "admin"], render: () => <ResultsEntry /> },
        { key: "protests", label: "Протесты", roles: ["steward", "admin"], render: () => <ProtestsReview /> },
        { key: "penalties", label: "Штрафы", roles: ["steward", "admin"], render: () => <PenaltiesList /> },
      ]}
    />
  );
}
