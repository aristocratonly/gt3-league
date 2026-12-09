"use client";

import type { TeamCtx } from "./shared";
import { RosterTab } from "./RosterTab";
import { RequestsTab } from "./RequestsTab";
import { CrewsTab } from "./CrewsTab";
import { FinanceTab } from "./FinanceTab";
import { DevelopTab } from "./DevelopTab";
import { GoalsTab } from "./GoalsTab";
import { PressTab } from "./PressTab";
import { LiveriesTab } from "./LiveriesTab";
import { SeekersTab } from "./SeekersTab";
import { ConstructorsTab, ResultsTab, StatsTab } from "./StatsTab";

/** Вкладки кабинета команды — общие для директора и для админки. */
export function teamTabs(ctx: TeamCtx) {
  return [
    { key: "stats", label: "Обзор", render: () => <StatsTab ctx={ctx} /> },
    { key: "roster", label: "Состав", render: () => <RosterTab ctx={ctx} /> },
    { key: "crews", label: "Экипажи", render: () => <CrewsTab ctx={ctx} /> },
    { key: "requests", label: "Заявки", render: () => <RequestsTab ctx={ctx} /> },
    { key: "seekers", label: "Свободные пилоты", render: () => <SeekersTab ctx={ctx} /> },
    { key: "finance", label: "Финансы", render: () => <FinanceTab ctx={ctx} /> },
    { key: "develop", label: "Развитие", render: () => <DevelopTab ctx={ctx} /> },
    { key: "goals", label: "Цели", render: () => <GoalsTab ctx={ctx} /> },
    { key: "liveries", label: "Ливреи", render: () => <LiveriesTab ctx={ctx} /> },
    { key: "press", label: "Пресс-центр", render: () => <PressTab ctx={ctx} /> },
    { key: "results", label: "Результаты", render: () => <ResultsTab ctx={ctx} /> },
    { key: "constructors", label: "Кубок конструкторов", render: () => <ConstructorsTab ctx={ctx} /> },
  ];
}
