"use client";

import { driverName } from "@/lib/name";

import Link from "next/link";
import { useState } from "react";
import { supabase, type License, type Profile } from "@/lib/supabase";
import { fmtDate } from "@/lib/format";
import { must, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { Empty, LicenseBadge, Loading } from "@/components/ui";
import { btn, btnGhost, input, logAction } from "./common";

interface Req {
  id: number; profile_id: string; current_license: License; requested_license: License;
  message: string | null; status: string; created_at: string;
  profiles: Pick<Profile, "id" | "username" | "display_name" | "safety_rating" | "rating" | "avatar_url">;
}

export function LicenseRequestsAdmin({ onChange }: { onChange?: () => void }) {
  const { hasRole } = useAuth();
  const [notes, setNotes] = useState<Record<number, string>>({});
  const { data, error, reload } = useQuery(async () =>
    must(supabase.from("license_requests").select("*, profiles!license_requests_profile_id_fkey(id, username, display_name, safety_rating, rating, avatar_url)")
      .eq("status", "pending").order("created_at")) as Promise<Req[]>);

  if (error) return <Empty>Ошибка: {error}</Empty>;
  if (!data) return <Loading />;
  if (!data.length) return <Empty>Новых заявок нет</Empty>;

  const decide = async (r: Req, status: "approved" | "rejected") => {
    await supabase.from("license_requests").update({ status, decision_note: notes[r.id] || null }).eq("id", r.id);
    await logAction(`license.${status}`, r.profile_id, { to: r.requested_license });
    reload(); onChange?.();
  };

  return (
    <div className="space-y-3">
      {data.map((r) => (
        <div key={r.id} className="rounded-xl border border-white/10 p-5">
          <div className="flex flex-wrap items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={r.profiles.avatar_url ?? undefined} alt="" className="h-10 w-10 rounded-full bg-white/10" />
            <Link href={`/drivers/view/?id=${r.profile_id}`} className="font-bold hover:text-red-500">{driverName(r.profiles)}</Link>
            <LicenseBadge license={r.current_license} /><span className="text-white/30">→</span><LicenseBadge license={r.requested_license} />
            <span className="text-sm text-white/50">SR {Number(r.profiles.safety_rating).toFixed(2)} · рейтинг {r.profiles.rating}</span>
            <span className="ml-auto text-xs text-white/40">{fmtDate(r.created_at)}</span>
          </div>
          {r.message && <p className="mt-3 text-sm text-white/70">«{r.message}»</p>}
          {hasRole("admin") && (
            <div className="mt-4 flex gap-2">
              <input className={input} placeholder="Комментарий для пилота (необязательно)" value={notes[r.id] ?? ""} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} />
              <button className={btn} onClick={() => decide(r, "approved")}>Одобрить</button>
              <button className={btnGhost} onClick={() => decide(r, "rejected")}>Отклонить</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
