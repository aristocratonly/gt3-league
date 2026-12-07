"use client";

import Link from "next/link";
import { supabase, type Profile } from "@/lib/supabase";
import type { Crew, Team } from "@/lib/types";
import { driverName } from "@/lib/name";
import { must, useQuery } from "@/lib/useQuery";
import { TeamDot } from "@/components/ui";

interface Row { crew_id: string; profile_id: string; crews: Crew & { teams: Team }; profiles: Profile }

/** Заявленные экипажи на гонку на выносливость. */
export function EnduranceEntries({ eventId }: { eventId: string }) {
  const { data } = useQuery(async () =>
    must(supabase.from("crew_entry_drivers").select("crew_id, profile_id, crews(*, teams(*)), profiles(*)").eq("event_id", eventId)) as unknown as Promise<Row[]>, [eventId]);
  if (!data) return null;
  const crews = new Map<string, { crew: Row["crews"]; drivers: Profile[] }>();
  for (const r of data) {
    const c = crews.get(r.crew_id) ?? { crew: r.crews, drivers: [] };
    c.drivers.push(r.profiles);
    crews.set(r.crew_id, c);
  }
  const list = [...crews.values()].sort((a, b) => (a.crew.car_number ?? 999) - (b.crew.car_number ?? 999));

  return (
    <section className="mb-10">
      <h2 className="mb-4 text-2xl font-black uppercase italic">Экипажи · {list.length}</h2>
      {list.length === 0 ? <p className="text-white/40">Экипажи ещё не заявлены</p> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map(({ crew, drivers }) => (
            <div key={crew.id} className="rounded-xl border border-sky-400/20 bg-sky-500/5 p-4">
              <div className="flex items-center gap-2">
                <span className="text-xl font-black text-sky-300">#{crew.car_number ?? "—"}</span>
                <span className="font-bold">{crew.name}</span>
              </div>
              <Link href={`/teams/view/?id=${crew.team_id}`} className="mt-1 flex items-center gap-2 text-sm text-white/60 hover:text-white">
                <TeamDot color={crew.teams.color_primary} />{crew.teams.name}
              </Link>
              <ul className="mt-3 space-y-1 text-sm">
                {drivers.map((p) => <li key={p.id}><Link href={`/drivers/view/?id=${p.id}`} className="hover:text-red-500">{driverName(p)}</Link></li>)}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
