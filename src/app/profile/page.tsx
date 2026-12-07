"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { startRobloxLogin } from "@/lib/roblox-auth";
import { Loading, Page } from "@/components/ui";

/** «Мой профиль» — открывает страницу пилота текущего пользователя. */
export default function ProfilePage() {
  const { profile, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (profile) router.replace(`/drivers/view/?id=${profile.id}`);
  }, [profile, router]);

  if (loading || profile) return <Page><Loading /></Page>;
  return (
    <Page>
      <div className="py-20 text-center">
        <p className="mb-6 text-white/60">Войдите через Roblox, чтобы увидеть свой профиль.</p>
        <button onClick={startRobloxLogin} className="rounded bg-red-600 px-5 py-2 font-bold uppercase hover:bg-red-500">Войти через Roblox</button>
      </div>
    </Page>
  );
}
