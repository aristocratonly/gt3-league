"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import type { Profile } from "@/lib/supabase";
import { rpc } from "@/lib/useQuery";
import { useAuth } from "@/components/AuthProvider";
import { DiscordConnectButton } from "@/components/DiscordConnectButton";
import { DISCORD_STATUS } from "@/lib/discord-connect";

/** Discord в настройках: подключить, переподключить другой аккаунт или отвязать. */
export function DiscordLinkTab({ profile }: { profile: Profile & { discord_id?: string | null; discord_synced_at?: string | null } }) {
  const { refresh } = useAuth();
  const status = useSearchParams().get("discord");
  const msg = status ? DISCORD_STATUS[status] : null;
  const linked = !!profile.discord_id;
  useEffect(() => { if (status === "ok") refresh(); }, [status, refresh]);

  const unlink = async () => {
    if (!confirm("Отвязать Discord? Бот перестанет обновлять ваши роли и имя на сервере.")) return;
    await rpc("discord_unlink"); await refresh();
  };

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h2 className="text-xl font-black uppercase italic">Discord</h2>
        <p className="mt-2 text-sm leading-relaxed text-white/60">
          Бот лиги подписывает вас на сервере именем и фамилией пилота и выдаёт роли по данным сайта:
          команду, лицензию, статус и заслуженные титулы. Когда здесь что-то меняется, роли меняются вслед.
        </p>
      </div>
      {linked ? (
        <div className="rounded-2xl border border-[#5865f2]/40 bg-[#5865f2]/10 p-5">
          <div className="font-bold">Discord подключён</div>
          {profile.discord_synced_at && <div className="mt-1 text-sm text-white/50">Роли обновлены {new Date(profile.discord_synced_at).toLocaleString("ru-RU")}</div>}
          <div className="mt-5 flex flex-wrap items-center gap-5">
            <DiscordConnectButton returnTo="/settings/?tab=discord" label="Подключить другой аккаунт" />
            <button onClick={unlink} className="text-sm text-white/50 hover:text-white">Отвязать</button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <p className="mb-5 text-sm text-white/65">Discord подтвердит вход, и бот сам добавит вас на сервер лиги, если вас там ещё нет.</p>
          <DiscordConnectButton returnTo="/settings/?tab=discord" />
        </div>
      )}
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</p>}
    </div>
  );
}
