"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { finishRobloxLogin } from "@/lib/roblox-auth";

export default function AuthCallback() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    finishRobloxLogin(new URLSearchParams(window.location.search))
      .then(() => router.replace("/profile/"))
      .catch((e: Error) => setError(e.message));
  }, [router]);

  return (
    <main className="flex flex-1 items-center justify-center">
      {error ? (
        <div className="text-center">
          <p className="mb-4 text-red-500">{error}</p>
          <a href="./../../" className="underline">На главную</a>
        </div>
      ) : (
        <p className="animate-pulse text-white/60">Входим через Roblox…</p>
      )}
    </main>
  );
}
