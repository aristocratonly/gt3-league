"use client";

import Link from "next/link";
import { loadTransferStatus, transferText } from "@/lib/transfers";
import { useQuery } from "@/lib/useQuery";

/** Плашка статуса трансферного рынка. */
export function TransferBanner({ link = false }: { link?: boolean }) {
  const { data } = useQuery(loadTransferStatus);
  if (!data) return null;
  const t = transferText(data);
  return (
    <div className={`mb-6 flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 ${data.open ? "border-emerald-500/30 bg-emerald-500/10" : "border-white/10 bg-white/[0.03]"}`}>
      <span className={`h-2.5 w-2.5 rounded-full ${data.open ? "animate-pulse bg-emerald-400" : "bg-white/30"}`} />
      <div className="min-w-0 flex-1">
        <div className="font-bold">{t.head}</div>
        <div className="text-sm text-white/55">{t.sub}</div>
      </div>
      {link && <Link href="/transfers/" className="text-sm font-bold text-white/60 hover:text-white">Трансферы →</Link>}
    </div>
  );
}
