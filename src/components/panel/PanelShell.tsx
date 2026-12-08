"use client";

import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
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
export function PanelShell(props: Parameters<typeof PanelInner>[0]) {
  return <Suspense fallback={<Page><Loading /></Page>}><PanelInner {...props} /></Suspense>;
}

/** Вкладка хранится в адресе (?tab=…): на неё можно дать ссылку, и «назад» в браузере работает. */
function PanelInner({ title, subtitle, roles, tabs, header, note }: {
  title: string;
  subtitle?: string;
  roles: Role[];
  tabs: PanelTab[];
  header?: React.ReactNode;
  note?: React.ReactNode;
}) {
  const { hasRole, loading, profile } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = params.get("tab");
  const setTab = (k: string) => {
    const q = new URLSearchParams(params.toString());
    q.set("tab", k);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  if (loading) return <Page><Loading /></Page>;
  if (!profile || !hasRole(...roles)) return <Page><Empty>Нет доступа к этому разделу</Empty></Page>;

  const allowed = tabs.filter((t) => !t.roles || hasRole(...t.roles));
  const active = allowed.find((t) => t.key === tab) ?? allowed[0];

  return (
    <Page>
      <PageHeader title={title} subtitle={subtitle}>{header}</PageHeader>
      <div className="grid gap-8 lg:grid-cols-[14rem_1fr]">
        <nav className="-mx-1 flex min-w-0 gap-1 overflow-x-auto px-1 pb-1 lg:sticky lg:top-24 lg:mx-0 lg:flex-col lg:self-start lg:overflow-visible lg:px-0">
          {allowed.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`shrink-0 whitespace-nowrap rounded-lg px-4 py-2.5 text-left text-sm font-bold uppercase transition ${active?.key === t.key ? "bg-red-600 shadow-lg shadow-red-600/20" : "text-white/70 hover:bg-white/5"}`}>
              {t.label}
            </button>
          ))}
          {note && <div className="mt-6 hidden px-4 text-xs text-white/30 lg:block">{note}</div>}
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
