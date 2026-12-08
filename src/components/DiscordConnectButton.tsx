"use client";

import { useState } from "react";
import { connectDiscord } from "@/lib/discord-connect";

export function DiscordConnectButton({ returnTo, label = "Подключить Discord" }: { returnTo: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div>
      <button disabled={busy}
        onClick={async () => { setBusy(true); setErr(null); try { await connectDiscord(returnTo); } catch (e) { setErr((e as Error).message); setBusy(false); } }}
        className="inline-flex items-center gap-3 rounded-full bg-[#5865f2] px-7 py-3 text-sm font-bold uppercase tracking-wide transition hover:bg-[#4752c4] disabled:opacity-50">
        <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden><path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.2a18.3 18.3 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.5C.5 9.2-.3 13.8.1 18.3a19.9 19.9 0 0 0 6 3l1.3-2.1c-.7-.3-1.4-.6-2-1l.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.8 19.8 0 0 0 6-3c.5-5.2-.8-9.8-3.6-13.9ZM8 15.6c-1.2 0-2.2-1.1-2.2-2.4S6.8 10.8 8 10.8s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z"/></svg>
        {busy ? "Открываем Discord…" : label}
      </button>
      {err && <p className="mt-3 text-sm text-red-400">{err}</p>}
    </div>
  );
}
