"use client";

import Link from "next/link";
import { useState } from "react";
import { supabase, type Profile } from "@/lib/supabase";
import type { TeamRequest } from "@/lib/types";
import { driverName } from "@/lib/name";
import { fmtDate } from "@/lib/format";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { Empty, LicenseBadge, Loading } from "@/components/ui";
import { btn, btnGhost, input } from "@/components/admin/common";
import { ROLE_RU, ReadOnlyNote, Section, fromIsoDate, type TeamCtx } from "./shared";

type Req = TeamRequest & { profiles: Profile };
const STATUS_RU = { pending: "ожидает", accepted: "принята", rejected: "отклонена", cancelled: "отменена" } as const;

export function RequestsTab({ ctx }: { ctx: TeamCtx }) {
  const { team, canEdit } = ctx;
  const [err, setErr] = useState<string | null>(null);
  const { data, error, reload } = useQuery(async () =>
    must(supabase.from("team_requests").select("*, profiles!team_requests_profile_id_fkey(*)")
      .eq("team_id", team.id).order("created_at", { ascending: false }).limit(100)) as Promise<Req[]>, [team.id]);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;

  const run = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try { await fn(); reload(); } catch (e) { setErr((e as Error).message); }
  };
  const apps = data.filter((r) => r.status === "pending" && r.direction === "application");
  const invites = data.filter((r) => r.status === "pending" && r.direction === "invite");
  const history = data.filter((r) => r.status !== "pending").slice(0, 30);

  return (
    <>
      {!canEdit && <ReadOnlyNote />}
      {err && <p className="mb-4 text-sm text-red-400">{err}</p>}

      <Section title={`Заявки пилотов · ${apps.length}`}>
        {apps.length === 0 ? <Empty>Новых заявок нет</Empty> : (
          <div className="space-y-2">{apps.map((r) => <Application key={r.id} r={r} canEdit={canEdit} run={run} />)}</div>
        )}
      </Section>

      <Section title={`Отправленные приглашения · ${invites.length}`}>
        {invites.length === 0 ? <Empty>Нет ожидающих приглашений</Empty> : (
          <div className="space-y-2">
            {invites.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-white/10 p-4">
                <Link href={`/drivers/view/?id=${r.profile_id}`} className="font-bold hover:text-red-500">{driverName(r.profiles)}</Link>
                <span className="text-xs text-white/50">{ROLE_RU[r.offer_role]} · {r.offer_can_leave ? "с правом ухода" : "без права ухода"} · {r.offer_ends_at ? `до ${fmtDate(r.offer_ends_at)}` : "бессрочно"}</span>
                <span className="text-xs text-white/40">{fmtDate(r.created_at)}</span>
                {canEdit && <button className="ml-auto text-sm text-red-500 hover:underline" onClick={() => run(() => rpc("cancel_team_request", { req: r.id }))}>Отозвать</button>}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="История">
        {history.length === 0 ? <Empty>Пока пусто</Empty> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-white/40"><tr><th className="py-2">Дата</th><th>Пилот</th><th>Тип</th><th>Итог</th></tr></thead>
            <tbody>
              {history.map((r) => (
                <tr key={r.id} className="border-t border-white/5">
                  <td className="py-2 text-white/50">{fmtDate(r.created_at)}</td>
                  <td>{driverName(r.profiles)}</td>
                  <td className="text-white/60">{r.direction === "invite" ? "Приглашение" : "Заявка"}</td>
                  <td className={r.status === "accepted" ? "text-emerald-400" : "text-white/50"}>{STATUS_RU[r.status]}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Section>
    </>
  );
}

function Application({ r, canEdit, run }: { r: Req; canEdit: boolean; run: (fn: () => Promise<unknown>) => void }) {
  const [f, setF] = useState({ role: "driver", can_leave: false, ends_at: "" });
  return (
    <div className="rounded-xl border border-white/10 p-4">
      <div className="flex flex-wrap items-center gap-4">
        <span className="w-12 text-2xl font-black text-white/30">#{r.profiles.race_number ?? "—"}</span>
        <Link href={`/drivers/view/?id=${r.profile_id}`} className="font-bold hover:text-red-500">{driverName(r.profiles)}</Link>
        <LicenseBadge license={r.profiles.license} />
        <span className="text-sm text-white/50">SR {Number(r.profiles.safety_rating).toFixed(2)} · рейтинг {r.profiles.rating}</span>
        <span className="ml-auto text-xs text-white/40">{fmtDate(r.created_at)}</span>
      </div>
      {r.message && <p className="mt-2 text-sm text-white/70">«{r.message}»</p>}
      {canEdit && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select className={`${input} w-40`} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
            <option value="driver">Основной</option><option value="reserve">Резервный</option>
          </select>
          <select className={`${input} w-48`} value={f.can_leave ? "1" : "0"} onChange={(e) => setF({ ...f, can_leave: e.target.value === "1" })}>
            <option value="0">Без права ухода</option><option value="1">С правом ухода</option>
          </select>
          <input type="date" title="Срок контракта (пусто — бессрочно)" className={`${input} w-44`} value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} />
          <button className={btn} onClick={() => run(() => rpc("respond_team_request", { req: r.id, accept: true, role: f.role, can_leave: f.can_leave, ends_at: fromIsoDate(f.ends_at) }))}>Подписать контракт</button>
          <button className={btnGhost} onClick={() => run(() => rpc("respond_team_request", { req: r.id, accept: false }))}>Отклонить</button>
        </div>
      )}
    </div>
  );
}
