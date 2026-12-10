"use client";

import { supabase } from "@/lib/supabase";
import { useQuery } from "@/lib/useQuery";

type Partner = { id: string; name: string; kind: string; url: string | null; handle: string | null; description: string | null };

/** Информационные партнёры лиги, внизу каждой страницы. */
export function PartnersStrip() {
  const { data } = useQuery(async () => {
    const { data } = await supabase.from("partners").select("id, name, kind, url, handle, description").eq("active", true).order("sort");
    return (data ?? []) as Partner[];
  });
  const media = (data ?? []).filter((p) => p.kind === "media");
  if (!media.length) return null;
  return (
    <div className="mx-auto max-w-7xl border-b border-line px-4 py-6 sm:px-6">
      <p className="text-[11px] font-bold tracking-[.2em] text-dim">ИНФОРМАЦИОННЫЕ ПАРТНЁРЫ</p>
      <ul className="mt-3 flex flex-wrap gap-3">
        {media.map((p) => (
          <li key={p.id}>
            <a href={p.url ?? undefined} target="_blank" rel="noreferrer"
              className="group flex items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3 transition hover:border-red-500/60">
              <span aria-hidden className="grid h-9 w-9 place-items-center rounded-full bg-[#229ED9] text-white">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor"><path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.3 1.8 11.8c-1-.3-1-1 .2-1.5L20.6 3.2c.9-.3 1.6.2 1.3 1.1Z"/></svg>
              </span>
              <span>
                <span className="block font-bold text-chalk group-hover:text-red-400">{p.name}</span>
                <span className="block text-xs text-dim">{p.handle ?? p.description}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
