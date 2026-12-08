"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Empty, Loading, Page, PageHeader } from "@/components/ui";
import { KIND_ICON, NOTIFY_KINDS, timeAgo, useNotifications } from "@/lib/notifications";

export default function NotificationsPage() {
  const { profile, loading } = useAuth();
  const n = useNotifications(profile?.id, 200);
  const [kind, setKind] = useState<string>("all");

  if (loading) return <Page><Loading /></Page>;
  if (!profile) return <Page><Empty>Войдите через Roblox</Empty></Page>;

  const list = n.items.filter((x) => kind === "all" || (kind === "unread" ? !x.read_at : x.kind === kind));
  const chips = [["all", "Все"], ["unread", `Непрочитанные${n.unread ? ` · ${n.unread}` : ""}`], ...NOTIFY_KINDS.map((k) => [k.key, `${k.icon} ${k.label}`]), ["system", "📣 Объявления"]];

  return (
    <Page>
      <PageHeader title="Уведомления" subtitle="Что отправлять — выбирается в настройках">
        <div className="flex gap-2">
          {n.unread > 0 && <button onClick={n.markAll} className="rounded-full border border-white/15 px-4 py-2 text-xs font-bold uppercase hover:bg-white/10">Прочитать все</button>}
          <Link href="/settings/?tab=notifications" className="rounded-full border border-white/15 px-4 py-2 text-xs font-bold uppercase hover:bg-white/10">Настроить</Link>
        </div>
      </PageHeader>
      <div className="mb-6 flex flex-wrap gap-2">
        {chips.map(([k, l]) => (
          <button key={k} onClick={() => setKind(k)}
            className={`rounded-full px-3 py-1.5 text-sm transition ${kind === k ? "bg-red-600 font-bold" : "border border-white/15 text-white/70 hover:border-white/40"}`}>{l}</button>
        ))}
      </div>
      {list.length === 0 ? <Empty>Здесь пусто</Empty> : (
        <div className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10">
          {list.map((x) => (
            <div key={x.id} className={`group flex items-start gap-4 px-5 py-4 transition hover:bg-white/[0.03] ${x.read_at ? "" : "bg-red-600/[0.04]"}`}>
              <span className="text-2xl leading-none">{KIND_ICON[x.kind] ?? "•"}</span>
              <Link href={x.link ?? "#"} onClick={() => !x.read_at && n.markRead(x.id)} className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-bold">{!x.read_at && <span className="h-2 w-2 rounded-full bg-red-600" />}{x.title}</div>
                {x.body && <div className="mt-0.5 text-sm text-white/60">{x.body}</div>}
                <div className="mt-1 text-xs text-white/35">{timeAgo(x.created_at)}</div>
              </Link>
              <button onClick={() => n.remove(x.id)} className="text-white/20 opacity-0 transition hover:text-white group-hover:opacity-100" aria-label="Удалить">✕</button>
            </div>
          ))}
        </div>
      )}
    </Page>
  );
}
