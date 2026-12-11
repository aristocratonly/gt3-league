import Link from "next/link";
import { HUBS } from "@/lib/nav";
import { PartnersStrip } from "./PartnersStrip";

export function Footer() {
  return (
    <footer style={{ viewTransitionName: "site-footer" }} className="mt-16 border-t border-line">
      <PartnersStrip />
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 text-sm text-dim sm:px-6 md:grid-cols-[1fr_auto]">
        <div className="max-w-md">
          <p className="font-display text-base font-bold text-chalk">International Motorsport Federation</p>
          <p className="mt-2 leading-relaxed">Независимая GT3-лига в Roblox. Не связана с Roblox Corporation, FIA, SRO и автопроизводителями.</p>
        </div>
        <nav className="flex flex-wrap gap-x-6 gap-y-2">
          {HUBS.map((h) => <Link key={h.href} href={h.href} className="hover:text-chalk">{h.label}</Link>)}
          <Link href="/developers/" className="hover:text-chalk">API</Link>
          <Link href="/privacy/" className="hover:text-chalk">Конфиденциальность</Link>
          <Link href="/terms/" className="hover:text-chalk">Условия</Link>
        </nav>
      </div>
    </footer>
  );
}
