"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { must, rpc, useQuery } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { startRobloxLogin } from "@/lib/roblox-auth";

type App = { id: number; team_id: string; status: string };

/** Вакансия директора: заявка на руководство командой без директора. */
export function DirectorApply({ teamId, teamName, color }: { teamId: string; teamName: string; color: string }) {
  const { profile } = useAuth();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const { data: mine, reload } = useQuery(async () => {
    if (!profile) return null;
    return (await must(supabase.from("director_applications").select("id, team_id, status").eq("profile_id", profile.id).eq("status", "pending").maybeSingle())) as App | null;
  }, [profile?.id]);

  const box = "rounded-xl border border-dashed border-white/15 p-4 text-sm";
  if (!profile) return (
    <div className={box}>
      <p className="text-white/60">Пост директора свободен. Чтобы претендовать на него, войдите на сайт.</p>
      <button onClick={startRobloxLogin} className="mt-3 text-sm font-bold text-red-400 hover:underline">Войти через Roblox</button>
    </div>
  );
  if (mine?.team_id === teamId) return (
    <div className={box}>
      <p className="text-white/70">Ваша заявка на пост директора {teamName} ждёт решения администрации.</p>
      <button className="mt-2 text-xs text-white/40 hover:text-white" onClick={async () => { await rpc("cancel_director_application", { a: mine.id }); reload(); }}>Отозвать заявку</button>
    </div>
  );
  if (mine) return <p className={`${box} text-white/50`}>Пост директора свободен. У вас уже есть заявка в другую команду.</p>;

  return (
    <div className={box}>
      <p className="text-white/60">Пост директора свободен. Директор собирает состав, ведёт переговоры с пилотами и спонсорами и отвечает за бюджет команды.</p>
      {!open ? (
        <button onClick={() => setOpen(true)} className="mt-3 rounded-full px-4 py-2 text-xs font-black uppercase tracking-wider text-black" style={{ background: color }}>Стать директором</button>
      ) : (
        <div className="mt-3 space-y-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={1500}
            placeholder="Расскажите о себе: опыт в гонках и лигах, почему именно эта команда, как вы видите её будущее."
            className="w-full rounded-lg border border-white/10 bg-white/5 p-3 text-sm outline-none focus:border-white/30" />
          <div className="flex items-center gap-3">
            <button className="rounded-full px-4 py-2 text-xs font-black uppercase tracking-wider text-black disabled:opacity-40" style={{ background: color }}
              disabled={text.trim().length < 20}
              onClick={async () => { setErr(null); try { await rpc("apply_director", { t: teamId, msg: text }); setOpen(false); reload(); } catch (e) { setErr((e as Error).message); } }}>
              Отправить заявку
            </button>
            <button className="text-xs text-white/50 hover:text-white" onClick={() => setOpen(false)}>Отмена</button>
          </div>
          {err && <p className="text-xs text-red-400">{err}</p>}
        </div>
      )}
    </div>
  );
}
