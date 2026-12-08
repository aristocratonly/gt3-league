"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { DiscordConnectButton } from "@/components/DiscordConnectButton";
import { DISCORD_STATUS } from "@/lib/discord-connect";
import { Loading, Page } from "@/components/ui";

function Inner() {
  const { profile, loading, refresh } = useAuth();
  const router = useRouter();
  const status = useSearchParams().get("discord");
  const linked = !!(profile as { discord_id?: string | null } | null)?.discord_id;

  useEffect(() => { if (status === "ok") refresh(); }, [status, refresh]);
  useEffect(() => {
    if (!loading && !profile) router.replace("/");
    else if (linked) router.replace(profile?.onboarded ? "/profile/" : "/onboarding/");
  }, [loading, profile, linked, router]);

  if (loading || !profile || linked) return <Loading />;
  const msg = status ? DISCORD_STATUS[status] : null;
  return (
    <div className="mx-auto max-w-xl py-10 text-center">
      <div className="text-sm font-bold uppercase tracking-widest text-red-500">Регистрация в лиге</div>
      <h1 className="mt-2 text-5xl font-black uppercase italic">Discord</h1>
      <p className="mt-5 leading-relaxed text-white/60">
        Жизнь лиги идёт в Discord: там брифинги, решения стюардов и разговоры паддока.
        Подключите аккаунт, и бот сам приведёт вас на сервер, подпишет именем пилота и выдаст роли по данным сайта.
        Дальше они будут меняться вместе с вашей карьерой.
      </p>
      <div className="mt-8 flex justify-center"><DiscordConnectButton returnTo="/connect-discord/" /></div>
      {msg && <p className={`mt-5 text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.t}</p>}
    </div>
  );
}

export default function ConnectDiscord() {
  return <Page><Suspense fallback={<Loading />}><Inner /></Suspense></Page>;
}
