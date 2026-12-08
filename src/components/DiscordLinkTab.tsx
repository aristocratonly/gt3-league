"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Profile } from "@/lib/supabase";
import { rpc } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";

const field = "w-full rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 font-mono text-sm uppercase outline-none transition focus:border-red-600";
const primary = "rounded-full bg-[#5865f2] px-6 py-2.5 text-sm font-bold uppercase transition hover:bg-[#4752c4] disabled:opacity-40";

/** Привязка Discord: код выдаёт бот командой /привязать. */
export function DiscordLinkTab({ profile }: { profile: Profile & { discord_id?: string | null; discord_synced_at?: string | null } }) {
  const { refresh } = useAuth();
  const fromUrl = useSearchParams().get("code") ?? "";
  const [code, setCode] = useState(fromUrl);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [linked, setLinked] = useState(!!profile.discord_id);

  const link = async () => {
    setMsg(null);
    try {
      const name = await rpc<string>("claim_discord_link", { c: code });
      setLinked(true); setCode("");
      setMsg({ ok: true, t: `Готово, аккаунт ${name ?? "Discord"} привязан. Роли и имя на сервере обновятся в течение минуты.` });
      await refresh();
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
  };
  const unlink = async () => {
    if (!confirm("Отвязать Discord? Бот перестанет обновлять ваши роли и имя на сервере.")) return;
    await rpc("discord_unlink"); setLinked(false); setMsg({ ok: true, t: "Discord отвязан." }); await refresh();
  };

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h2 className="text-xl font-black uppercase italic">Discord</h2>
        <p className="mt-2 text-sm leading-relaxed text-white/60">
          Привяжите Discord, и бот лиги сам наведёт порядок на сервере: подпишет вас именем и фамилией пилота
          и выдаст роли по данным сайта — команду, лицензию, статус и заслуженные титулы. Когда здесь что-то меняется, роли обновляются сами.
        </p>
      </div>
      {linked ? (
        <div className="rounded-2xl border border-[#5865f2]/40 bg-[#5865f2]/10 p-5">
          <div className="font-bold">Discord привязан</div>
          {profile.discord_synced_at && <div className="mt-1 text-sm text-white/50">Последнее обновление ролей: {new Date(profile.discord_synced_at).toLocaleString("ru-RU")}</div>}
          <p className="mt-3 text-sm text-white/60">Если роли не появились, напишите на сервере команду /обновить.</p>
          <button onClick={unlink} className="mt-4 text-sm text-white/50 hover:text-white">Отвязать</button>
        </div>
      ) : (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <ol className="mb-5 list-decimal space-y-1 pl-5 text-sm text-white/65">
            <li>Зайдите на сервер IMF в Discord.</li>
            <li>В любом канале напишите команду /привязать — бот пришлёт ссылку и код, их видите только вы.</li>
            <li>Перейдите по ссылке или вставьте код ниже.</li>
          </ol>
          <div className="flex gap-2">
            <input className={field} value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-EFGH" maxLength={9} />
            <button className={primary} disabled={code.trim().length < 9} onClick={link}>Привязать</button>
          </div>
        </div>
      )}
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</p>}
    </div>
  );
}
