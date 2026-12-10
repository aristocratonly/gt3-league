"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { driverName } from "@/lib/name";
import { useAuth } from "./AuthProvider";
import { startRobloxLogin } from "@/lib/roblox-auth";
import { ThemeToggle } from "./ThemeToggle";
import { KIND_ICON, timeAgo, useNotifications } from "@/lib/notifications";
import type { Role } from "@/lib/supabase";
import { activeHub, activeTab, HUBS } from "@/lib/nav";

/** Быстрые ссылки в рабочие разделы — сразу на нужную вкладку, без лишних кликов. */
const STAFF: { href: string; label: string; icon: string; roles: Role[] }[] = [
  { href: "/steward/", label: "Судейская", icon: "🏁", roles: ["race_director", "steward", "admin"] },
  { href: "/admin/", label: "Админка", icon: "⚙️", roles: ["admin", "moderator"] },
];

function useClickAway(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", h); document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, [open, close]);
  return ref;
}


export function Header() {
  const { profile, loading, hasRole, signOut } = useAuth();
  const path = usePathname();
  const [menu, setMenu] = useState<null | "bell" | "user" | "mobile">(null);
  const close = () => setMenu(null);
  const ref = useClickAway(menu !== null, close);
  const n = useNotifications(profile?.id, 15);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => close(), [path]);

  const hub = activeHub(path);
  const tab = hub ? activeTab(path, hub.tabs) : null;
  const staff = STAFF.filter((s) => hasRole(...s.roles));
  const teamLink = hasRole("team_owner") ? { href: "/team-panel/", label: "Моя команда" } : null;

  return (
    <header ref={ref} style={{ viewTransitionName: "site-header" }} className="sticky top-0 z-50 border-b border-line bg-night/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-8 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5" title="International Motorsport Federation">
          <Logo />
        </Link>

        <nav className="hidden h-full items-stretch gap-1 text-[0.9rem] lg:flex">
          {HUBS.map((x) => {
            const on = hub?.href === x.href;
            return (
              <Link key={x.href} href={x.href}
                className={`relative flex items-center px-3 font-semibold transition ${on ? "text-chalk" : "text-dim hover:text-chalk"}`}>
                {x.label}
                {on && <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-red-600" />}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          {loading ? null : profile ? (
            <>
              {/* Колокольчик */}
              <div className="relative">
                <button onClick={() => setMenu(menu === "bell" ? null : "bell")} aria-label="Уведомления"
                  className={`relative grid h-10 w-10 place-items-center rounded-full transition hover:bg-white/10 ${menu === "bell" ? "bg-white/10" : ""}`}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
                  {n.unread > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold ring-2 ring-black">{n.unread > 9 ? "9+" : n.unread}</span>
                  )}
                </button>
                {menu === "bell" && (
                  <div className="imf-fade-up absolute right-0 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl">
                    <div className="flex items-center justify-between border-b border-line px-4 py-3">
                      <span className="font-bold">Уведомления</span>
                      {n.unread > 0 && <button onClick={n.markAll} className="text-xs text-white/50 hover:text-white">Прочитать все</button>}
                    </div>
                    <div className="max-h-[26rem] overflow-y-auto">
                      {n.items.length === 0 ? (
                        <div className="px-4 py-10 text-center text-sm text-white/40">Пока тихо. Здесь появятся результаты, допуски и решения стюардов.</div>
                      ) : n.items.map((x) => (
                        <Link key={x.id} href={x.link ?? "/notifications/"} onClick={() => !x.read_at && n.markRead(x.id)}
                          className={`flex gap-3 border-b border-white/5 px-4 py-3 transition hover:bg-white/5 ${x.read_at ? "opacity-60" : ""}`}>
                          <span className="text-lg leading-none">{KIND_ICON[x.kind] ?? "•"}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-bold">{x.title}</span>
                            {x.body && <span className="block truncate text-xs text-white/60">{x.body}</span>}
                            <span className="mt-0.5 block text-[11px] text-white/35">{timeAgo(x.created_at)}</span>
                          </span>
                          {!x.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-600" />}
                        </Link>
                      ))}
                    </div>
                    <Link href="/notifications/" className="block py-3 text-center text-xs font-bold text-dim hover:bg-white/5 hover:text-chalk">Все уведомления</Link>
                  </div>
                )}
              </div>

              {/* Меню пользователя */}
              <div className="relative">
                <button onClick={() => setMenu(menu === "user" ? null : "user")}
                  className={`flex items-center gap-2 rounded-full py-1 pl-1 pr-3 transition hover:bg-white/10 ${menu === "user" ? "bg-white/10" : ""}`}>
                  {profile.avatar_url
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={profile.avatar_url} alt="" className="h-8 w-8 rounded-full bg-white/10" />
                    : <span className="grid h-8 w-8 place-items-center rounded-full bg-red-600 text-xs font-bold">{driverName(profile).slice(0, 1)}</span>}
                  <span className="hidden text-sm font-semibold sm:block">{driverName(profile)}</span>
                  <span className="text-[10px] text-white/40">▼</span>
                </button>
                {menu === "user" && (
                  <div className="imf-fade-up absolute right-0 mt-2 w-64 overflow-hidden rounded-2xl border border-line bg-panel py-2 shadow-2xl">
                    <MenuLink href="/profile/" icon="🪪">Мой профиль</MenuLink>
                    <MenuLink href="/settings/" icon="⚙️">Настройки</MenuLink>
                    <MenuLink href="/notifications/" icon="🔔">Уведомления{n.unread > 0 && <b className="ml-auto text-red-500">{n.unread}</b>}</MenuLink>
                    {teamLink && <MenuLink href={teamLink.href} icon="🤝">{teamLink.label}</MenuLink>}
                    {staff.length > 0 && (
                      <>
                        <div className="mx-4 my-2 border-t border-line" />
                        <div className="px-4 pb-1 text-xs font-semibold text-dim">Управление</div>
                        {staff.map((s) => <MenuLink key={s.href} href={s.href} icon={s.icon}>{s.label}</MenuLink>)}
                      </>
                    )}
                    <div className="mx-4 my-2 border-t border-line" />
                    <button onClick={signOut} className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm text-white/60 hover:bg-white/5 hover:text-white">
                      <span className="w-5 text-center">↩</span>Выйти
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <button onClick={startRobloxLogin} className="rounded-full bg-red-600 px-4 py-2 text-sm font-bold hover:bg-red-500">
              Войти<span className="hidden sm:inline"> через Roblox</span>
            </button>
          )}
          <button onClick={() => setMenu(menu === "mobile" ? null : "mobile")} aria-label="Меню"
            className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/10 lg:hidden">
            <span className="text-xl">{menu === "mobile" ? "✕" : "☰"}</span>
          </button>
        </div>
      </div>

      {hub && hub.tabs.length > 0 && (
        <div className="border-t border-line/70">
          <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-2 text-sm sm:px-6" aria-label={hub.label}>
            {hub.tabs.map((t) => (
              <Link key={t.href} href={t.href} aria-current={tab === t.href ? "page" : undefined}
                className={`shrink-0 rounded-full px-3.5 py-1.5 font-medium transition ${tab === t.href ? "bg-chalk text-night" : "text-dim hover:bg-white/5 hover:text-chalk"}`}>
                {t.label}
              </Link>
            ))}
          </nav>
        </div>
      )}

      {menu === "mobile" && (
        <nav className="imf-fade-up grid gap-1 border-t border-line px-4 py-3 lg:hidden">
          {HUBS.map((x) => (
            <Link key={x.href} href={x.href} className={`rounded-lg px-3 py-2.5 font-semibold ${hub?.href === x.href ? "bg-white/10" : "text-dim"}`}>{x.label}</Link>
          ))}
        </nav>
      )}
    </header>
  );
}

function MenuLink({ href, icon, children }: { href: string; icon: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-2 text-sm text-white/80 hover:bg-white/5 hover:text-white">
      <span className="w-5 text-center">{icon}</span>{children}
    </Link>
  );
}

/** Знак лиги: три полосы старт-финиша, уходящие в перспективу, и буквы IMF. */
function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <svg width="26" height="22" viewBox="0 0 26 22" aria-hidden className="shrink-0">
        <path d="M2 21 L9 1 h4 L6 21 Z" fill="#f0263b" />
        <path d="M9 21 L16 1 h4 L13 21 Z" fill="currentColor" />
        <path d="M16 21 L23 1 h3 L20 21 Z" fill="currentColor" opacity=".45" />
      </svg>
      <span className="font-display text-lg font-bold tracking-tight">IMF</span>
    </span>
  );
}
