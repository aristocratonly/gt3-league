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
    <span className={`inline-block rounded-md bg-gradient-to-r px-2 py-0.5 text-[11px] font-bold tracking-wide ${LICENSE_GRADIENT[license]} ${dark ? "text-black" : "text-white"}`}>
      {LICENSE_LABEL[license]}
    </span>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="break-words text-3xl sm:text-[2.6rem]">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-dim">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Loading() {
  return (
    <div className="flex items-center justify-center gap-3 py-24 text-dim" role="status">
      <span className="h-1.5 w-24 overflow-hidden rounded-full bg-line"><span className="block h-full w-1/3 animate-[imf-load_1s_ease-in-out_infinite] rounded-full bg-red-600" /></span>
      <span className="text-sm">Загружаем данные</span>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-line px-6 py-16 text-center text-dim">{children}</div>;
}

export function Page({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-10">{children}</main>;
}

/** Панель пит-волла: основной контейнер блоков. */
export function Panel({ title, action, children, className = "" }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`spot rounded-2xl border border-line bg-panel/80 ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 className="text-[0.95rem] font-semibold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function TeamDot({ color }: { color?: string | null }) {
  return <span className="inline-block h-3 w-3 shrink-0 rounded-full" style={{ background: color ?? "#555" }} />;
}
