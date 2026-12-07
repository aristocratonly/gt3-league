"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { TeamApplication } from "@/lib/types";
import { driverName } from "@/lib/name";
import { fmtDate } from "@/lib/format";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { Empty, Loading } from "@/components/ui";
import { btn, btnGhost, input } from "./common";

type App = TeamApplication & { profiles: Pick<Profile, "id" | "username" | "display_name" | "first_name" | "last_name" | "avatar_url"> };

export function TeamApplicationsAdmin() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole("admin");
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [owners, setOwners] = useState<Record<number, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const { data, error, reload } = useQuery(async () => {
    const [apps, profiles] = await Promise.all([
      must(supabase.from("team_applications")
        .select("*, profiles!team_applications_applicant_id_fkey(id, username, display_name, first_name, last_name, avatar_url)")
        .eq("status", "pending").order("created_at")),
      must(supabase.from("profiles").select("id, username, display_name, first_name, last_name").order("display_name")),
    ]);
    return { apps: apps as App[], profiles: profiles as Profile[] };
  });

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;
  if (!data.apps.length) return <Empty>Новых анкет на создание команды нет</Empty>;

  const approve = async (a: App) => {
    setErr(null);
    try { await rpc("approve_team_application", { app_id: a.id, owner: owners[a.id] || a.applicant_id, note: notes[a.id] || null }); reload(); }
    catch (e) { setErr((e as Error).message); }
  };
  const reject = async (a: App) => {
    setErr(null);
    if (!notes[a.id]) return setErr("Укажите причину отказа в комментарии");
    try { await rpc("reject_team_application", { app_id: a.id, note: notes[a.id] }); reload(); }
    catch (e) { setErr((e as Error).message); }
  };

  return (
    <div className="space-y-4">
      {err && <p className="text-sm text-red-400">{err}</p>}
      {data.apps.map((a) => (
        <div key={a.id} className="rounded-xl border border-white/10 p-5">
          <div className="flex flex-wrap items-center gap-4">
            <span className="h-10 w-2 rounded" style={{ background: a.color_primary }} />
            <div>
              <div className="text-lg font-black uppercase italic">{a.name} {a.short_name && <span className="text-white/40">· {a.short_name}</span>}</div>
              <div className="text-sm text-white/50">{a.car_brand ?? "Машина не указана"} · подал <Link href={`/drivers/view/?id=${a.applicant_id}`} className="underline">{driverName(a.profiles)}</Link></div>
            </div>
            <span className="ml-auto text-xs text-white/40">{fmtDate(a.created_at)}</span>
          </div>
          <p className="mt-3 whitespace-pre-line text-sm text-white/70">{a.motivation}</p>
          {isAdmin && (
            <div className="mt-4 grid gap-2 md:grid-cols-[1fr_16rem_auto_auto]">
              <input className={input} placeholder="Комментарий (для отказа обязателен)" value={notes[a.id] ?? ""} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} />
              <select className={input} value={owners[a.id] ?? a.applicant_id} onChange={(e) => setOwners({ ...owners, [a.id]: e.target.value })} title="Владелец команды">
                {data.profiles.map((p) => <option key={p.id} value={p.id}>Владелец: {driverName(p)}</option>)}
              </select>
              <button className={btn} onClick={() => approve(a)}>Создать команду</button>
              <button className={btnGhost} onClick={() => reject(a)}>Отклонить</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
