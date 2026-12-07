"use client";

import { useState } from "react";
import type { Role } from "@/lib/supabase";
import { useAuth } from "@/components/AuthProvider";
import { Empty, Loading, Page, PageHeader } from "@/components/ui";

export interface PanelTab {
  key: string;
  label: string;
  /** кому видна вкладка; не задано — всем, кто прошёл в кабинет */
  roles?: Role[];
  render: () => React.ReactNode;
}

/**
 * Общая оболочка кабинетов (админка, кабинет команды, судейская, редакция).
 * Проверка ролей здесь только прячет интерфейс — защищают данные RLS и RPC в БД.
 */
export function PanelShell({ title, subtitle, roles, tabs, header, note }: {
  title: string;
  subtitle?: string;
  roles: Role[];
  tabs: PanelTab[];
  header?: React.ReactNode;
  note?: React.ReactNode;
}) {
  const { hasRole, loading, profile } = useAuth();
  const [tab, setTab] = useState<string | null>(null);

  if (loading) return <Page><Loading /></Page>;
  if (!profile || !hasRole(...roles)) return <Page><Empty>Нет доступа к этому разделу</Empty></Page>;

  const allowed = tabs.filter((t) => !t.roles || hasRole(...t.roles));
  const active = allowed.find((t) => t.key === tab) ?? allowed[0];

  return (
    <Page>
      <PageHeader title={title} subtitle={subtitle}>{header}</PageHeader>
      <div className="grid gap-8 lg:grid-cols-[14rem_1fr]">
        <nav className="flex flex-col gap-1">
          {allowed.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`rounded-lg px-4 py-2.5 text-left text-sm font-bold uppercase ${active?.key === t.key ? "bg-red-600" : "text-white/70 hover:bg-white/5"}`}>
              {t.label}
            </button>
          ))}
          {note && <div className="mt-6 px-4 text-xs text-white/30">{note}</div>}
        </nav>
        <div className="min-w-0">{active ? active.render() : <Empty>Пусто</Empty>}</div>
      </div>
    </Page>
  );
}

/** Бейдж типа гонки — один вид на всём сайте. */
export function RaceTypeBadge({ type }: { type: "sprint" | "endurance" }) {
  return type === "endurance"
    ? <span className="inline-block rounded bg-sky-500/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-sky-300 ring-1 ring-sky-400/40">Выносливость</span>
    : <span className="inline-block rounded bg-red-600/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-400 ring-1 ring-red-500/40">Спринт</span>;
}
