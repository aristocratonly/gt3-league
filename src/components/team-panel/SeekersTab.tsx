"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { driverName } from "@/lib/name";
import { Empty, Loading } from "@/components/ui";
import { btn } from "@/components/admin/common";
import { Section, type TeamCtx } from "./shared";

type Seeker = {
  id: number; role: string; experience: string | null; availability: string | null; about: string | null; created_at: string;
  profile: { id: string; username: string; display_name: string | null; first_name: string | null; last_name: string | null;
    avatar_url: string | null; license: string; safety_rating: number; rating: number; team_id: string | null } | null;
};

/** Пилоты, которые нажали «Ищу команду» в Discord. Директор приглашает их отсюда. */
export function SeekersTab({ ctx }: { ctx: TeamCtx }) {
  const { team, canEdit } = ctx;
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState<Record<number, { ok: boolean; t: string }>>({});
  const { data, error } = useQuery(async () =>
    must(supabase.from("team_seekers")
      .select("id, role, experience, availability, about, created_at, profile:profiles(id, username, display_name, first_name, last_name, avatar_url, license, safety_rating, rating, team_id)")
      .eq("status", "open").order("created_at", { ascending: false })) as unknown as Promise<Seeker[]>, []);

  const invite = async (s: Seeker) => {
    if (!s.profile) return;
    setBusy(s.id);
    try {
      await rpc("invite_driver", { t: team.id, driver: s.profile.id, role: "driver", msg: `Команда ${team.name} откликнулась на вашу заявку о поиске команды.` });
      setMsg((m) => ({ ...m, [s.id]: { ok: true, t: "Приглашение отправлено. Пилот увидит его в своём профиле." } }));
    } catch (e) { setMsg((m) => ({ ...m, [s.id]: { ok: false, t: (e as Error).message } })); }
    setBusy(null);
  };

  if (error) return <p className="text-red-400">{error}</p>;
  if (!data) return <Loading />;
  const list = data.filter((s) => s.profile && !s.profile.team_id);

  return (
    <Section title="Свободные пилоты">
      <p className="mb-6 text-sm text-white/50">
        Здесь собраны пилоты, которые оставили заявку через кнопку «Ищу команду» в Discord. Как только пилот попадёт в команду, заявка исчезнет сама.
      </p>
      {list.length === 0 ? <Empty>Сейчас никто не ищет команду.</Empty> : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((s) => {
            const p = s.profile!;
            return (
              <div key={s.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                <div className="flex items-center gap-3">
                  {p.avatar_url ? <img src={p.avatar_url} alt="" className="h-12 w-12 rounded-full object-cover" /> : <div className="h-12 w-12 rounded-full bg-white/10" />}
                  <div className="min-w-0">
                    <Link href={`/drivers/view/?id=${p.id}`} className="block truncate text-lg font-black hover:text-red-400">{driverName(p)}</Link>
                    <div className="text-xs text-white/50">
                      {s.role} · лицензия {p.license[0].toUpperCase() + p.license.slice(1)} · SR {Number(p.safety_rating).toFixed(2)} · рейтинг {p.rating}
                    </div>
                  </div>
                </div>
                <dl className="mt-4 space-y-3 text-sm">
                  {s.experience && <div><dt className="text-[11px] font-bold uppercase tracking-wider text-white/40">Опыт</dt><dd className="whitespace-pre-line text-white/80">{s.experience}</dd></div>}
                  {s.availability && <div><dt className="text-[11px] font-bold uppercase tracking-wider text-white/40">Когда может ездить</dt><dd className="text-white/80">{s.availability}</dd></div>}
                  {s.about && <div><dt className="text-[11px] font-bold uppercase tracking-wider text-white/40">О себе</dt><dd className="whitespace-pre-line text-white/80">{s.about}</dd></div>}
                </dl>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  {canEdit && <button className={btn} disabled={busy === s.id} onClick={() => invite(s)}>{busy === s.id ? "Отправляем…" : "Пригласить в команду"}</button>}
                  <span className="text-xs text-white/40">{new Date(s.created_at).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</span>
                </div>
                {msg[s.id] && <p className={`mt-2 text-sm ${msg[s.id].ok ? "text-emerald-400" : "text-red-400"}`}>{msg[s.id].t}</p>}
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}
