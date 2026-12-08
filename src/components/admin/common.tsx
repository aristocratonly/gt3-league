"use client";

import { supabase } from "@/lib/supabase";

export const input = "w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-red-600 disabled:opacity-40";
export const btn = "rounded bg-red-600 px-4 py-2 text-sm font-bold uppercase hover:bg-red-500 disabled:opacity-40";
export const btnGhost = "rounded border border-white/15 px-4 py-2 text-sm font-bold uppercase hover:bg-white/10 disabled:opacity-40";

export async function logAction(action: string, target: string, details?: unknown) {
  const { data } = await supabase.auth.getUser();
  await supabase.from("admin_log").insert({ actor_id: data.user?.id, action, target, details });
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-white/50">{label}</span>
      {children}
    </label>
  );
}

export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="h-full w-full max-w-xl overflow-y-auto border-l border-white/10 bg-[#111113] p-5 sm:p-8" onClick={(e) => e.stopPropagation()}>
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-2xl font-black italic uppercase">{title}</h2>
          <button onClick={onClose} className="text-2xl text-white/40 hover:text-white">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
