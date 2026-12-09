"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { must, useQuery } from "@/lib/useQuery";
import type { Livery } from "@/lib/teamExtras";

/** Картинка во весь экран по клику. */
export function LiveryLightbox({ l, onClose }: { l: Livery; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4" onClick={onClose}>
      <figure className="max-h-full max-w-6xl" onClick={(e) => e.stopPropagation()}>
        <img src={l.image_url} alt={l.name} className="max-h-[80vh] w-auto rounded-xl object-contain" />
        <figcaption className="mt-3 text-center">
          <div className="text-lg font-black uppercase italic">{l.name}</div>
          {l.car && <div className="text-sm text-white/50">{l.car}</div>}
          {l.description && <p className="mx-auto mt-2 max-w-2xl text-sm text-white/70">{l.description}</p>}
        </figcaption>
        <button onClick={onClose} className="mx-auto mt-4 block text-sm text-white/50 hover:text-white">Закрыть</button>
      </figure>
    </div>
  );
}

/** Галерея на странице команды: основная ливрея крупно, остальные плиткой. */
export function TeamLiveries({ teamId, color }: { teamId: string; color?: string | null }) {
  const [open, setOpen] = useState<Livery | null>(null);
  const { data } = useQuery(async () =>
    must(supabase.from("team_liveries").select("*").eq("team_id", teamId)
      .order("is_primary", { ascending: false }).order("created_at", { ascending: false })) as Promise<Livery[]>, [teamId]);
  if (!data || data.length === 0) return null;
  const [main, ...rest] = data;
  return (
    <section className="mt-12">
      <h2 className="mb-4 text-2xl font-black uppercase italic">Ливреи</h2>
      <button onClick={() => setOpen(main)} className="group relative block w-full overflow-hidden rounded-2xl border border-white/10 text-left"
        style={{ boxShadow: `0 0 0 1px ${color ?? "#dc2626"}33` }}>
        <img src={main.image_url} alt={main.name} className="aspect-[16/7] w-full object-cover transition group-hover:scale-[1.02]" />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-5">
          {main.is_primary && <div className="mb-1 text-[11px] font-bold uppercase tracking-wider" style={{ color: color ?? "#dc2626" }}>Основная ливрея</div>}
          <div className="text-xl font-black uppercase italic">{main.name}</div>
          {main.car && <div className="text-sm text-white/60">{main.car}</div>}
        </div>
      </button>
      {rest.length > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {rest.map((l) => (
            <button key={l.id} onClick={() => setOpen(l)} className="group overflow-hidden rounded-xl border border-white/10 text-left">
              <img src={l.image_url} alt={l.name} className="aspect-video w-full object-cover transition group-hover:scale-105" />
              <div className="truncate px-3 py-2 text-sm font-bold">{l.name}</div>
            </button>
          ))}
        </div>
      )}
      {open && <LiveryLightbox l={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** Основная ливрея команды в профиле пилота. */
export function DriverLivery({ teamId, teamName }: { teamId: string; teamName: string }) {
  const [open, setOpen] = useState(false);
  const { data } = useQuery(async () =>
    must(supabase.from("team_liveries").select("*").eq("team_id", teamId).eq("is_primary", true).limit(1)) as Promise<Livery[]>, [teamId]);
  const l = data?.[0];
  if (!l) return null;
  return (
    <>
      <button onClick={() => setOpen(true)} className="group relative mt-8 block w-full overflow-hidden rounded-2xl border border-white/10 text-left">
        <img src={l.image_url} alt={l.name} className="aspect-[16/6] w-full object-cover transition group-hover:scale-[1.02]" />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-white/50">Ливрея {teamName}</div>
          <div className="font-black uppercase italic">{l.name}</div>
        </div>
      </button>
      {open && <LiveryLightbox l={l} onClose={() => setOpen(false)} />}
    </>
  );
}
