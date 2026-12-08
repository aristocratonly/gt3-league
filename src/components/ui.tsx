import type { License } from "@/lib/supabase";

export const LICENSE_LABEL: Record<License, string> = {
  bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum",
};

export const LICENSE_GRADIENT: Record<License, string> = {
  bronze: "from-amber-900 via-amber-700 to-orange-500",
  silver: "from-zinc-500 via-zinc-300 to-zinc-100",
  gold: "from-yellow-700 via-yellow-500 to-amber-200",
  platinum: "from-slate-400 via-cyan-100 to-white",
};

export function LicenseBadge({ license }: { license: License }) {
  const dark = license !== "bronze";
  return (
    <span className={`inline-block rounded bg-gradient-to-r px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide ${LICENSE_GRADIENT[license]} ${dark ? "text-black" : "text-white"}`}>
      {LICENSE_LABEL[license]}
    </span>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
      <div className="min-w-0">
        <h1 className="break-words text-4xl font-black italic uppercase tracking-tight sm:text-5xl">{title}</h1>
        {subtitle && <p className="mt-2 text-white/50">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function Loading() {
  return <div className="py-20 text-center text-white/40 animate-pulse">Загрузка…</div>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed border-white/15 py-16 text-center text-white/40">{children}</div>;
}

export function Page({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-10">{children}</main>;
}

export function TeamDot({ color }: { color?: string | null }) {
  return <span className="inline-block h-3 w-3 shrink-0 rounded-full" style={{ background: color ?? "#555" }} />;
}
