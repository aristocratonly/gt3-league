"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { driverName } from "@/lib/name";
import { useAuth } from "./AuthProvider";
import { startRobloxLogin } from "@/lib/roblox-auth";
import { KIND_ICON, timeAgo, useNotifications } from "@/lib/notifications";
import type { Role } from "@/lib/supabase";

const NAV = [
  { href: "/", label: "Главная" },
  { href: "/calendar/", label: "Календарь" },
  { href: "/standings/", label: "Таблицы" },
  { href: "/drivers/", label: "Пилоты" },
  { href: "/teams/", label: "Команды" },
  { href: "/tracks/", label: "Трассы" },
  { href: "/news/", label: "Новости" },
  { href: "/rules/", label: "Регламент" },
];

/** Быстрые ссылки в рабочие разделы — сразу на нужную вкладку, без лишних кликов. */
const STAFF: { href: string; label: string; icon: string; roles: Role[] }[] = [
  { href: "/steward/?tab=results", label: "Ввести результаты", icon: "🏁", roles: ["race_director", "admin"] },
  { href: "/steward/?tab=entries", label: "Допуск на этап", icon: "🎟️", roles: ["race_director", "admin"] },
  { href: "/steward/?tab=protests", label: "Протесты", icon: "⚖️", roles: ["steward", "admin"] },
  { href: "/admin/?tab=calendar", label: "Календарь и этапы", icon: "📅", roles: ["admin"] },
  { href: "/admin/?tab=drivers", label: "Пилоты", icon: "👤", roles: ["admin", "moderator"] },
  { href: "/admin/?tab=economy", label: "Экономика", icon: "💶", roles: ["admin"] },
  { href: "/admin/?tab=rules", label: "Регламент", icon: "📘", roles: ["admin"] },
  { href: "/admin/", label: "Вся админка", icon: "⚙️", roles: ["admin", "moderator"] },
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

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href.replace(/\/$/, "")));

export function Header() {
  const { profile, loading, hasRole, signOut } = useAuth();
  const path = usePathname();
  const [menu, setMenu] = useState<null | "bell" | "user" | "mobile">(null);
  const close = () => setMenu(null);
  const ref = useClickAway(menu !== null, close);
  const n = useNotifications(profile?.id, 15);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => close(), [path]);

  const staff = STAFF.filter((s) => hasRole(...s.roles));
  const teamLink = hasRole("team_owner", "admin", "moderator", "steward")
    ? { href: "/team-panel/", label: hasRole("team_owner") ? "Моя команда" : "Кабинет команд" } : null;

  return (
    <header ref={ref} className="sticky top-0 z-50 border-b border-white/10 bg-black/75 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-3" title="International Motorsport Federation">
          <span className="text-2xl font-black italic tracking-tighter">IM<span className="text-red-600">F</span></span>
        </Link>

        <nav className="hidden items-center gap-1 text-sm lg:flex">
          {NAV.map((x) => (
            <Link key={x.href} href={x.href}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${isActive(path, x.href) ? "bg-white/10 text-white" : "text-white/60 hover:text-white"}`}>
              {x.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {loading ? null : profile ? (
            <>
              {/* Колокольчик */}
              <div className="relative">
                <button onClick={() => setMenu(menu === "bell" ? null : "bell")} aria-label="Уведомления"
                  className={`relative grid h-10 w-10 place-items-center rounded-full transition hover:bg-white/10 ${menu === "bell" ? "bg-white/10" : ""}`}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
                  {n.unread > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-black ring-2 ring-black">{n.unread > 9 ? "9+" : n.unread}</span>
                  )}
                </button>
                {menu === "bell" && (
                  <div className="imf-fade-up absolute right-0 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/10 bg-[#111113] shadow-2xl">
                    <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                      <span className="font-black uppercase">Уведомления</span>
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
                    <Link href="/notifications/" className="block py-3 text-center text-xs font-bold uppercase text-white/60 hover:bg-white/5 hover:text-white">Все уведомления</Link>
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
                    : <span className="grid h-8 w-8 place-items-center rounded-full bg-red-600 text-xs font-black">{driverName(profile).slice(0, 1)}</span>}
                  <span className="hidden text-sm font-semibold sm:block">{driverName(profile)}</span>
                  <span className="text-[10px] text-white/40">▼</span>
                </button>
                {menu === "user" && (
                  <div className="imf-fade-up absolute right-0 mt-2 w-64 overflow-hidden rounded-2xl border border-white/10 bg-[#111113] py-2 shadow-2xl">
                    <MenuLink href="/profile/" icon="🪪">Мой профиль</MenuLink>
                    <MenuLink href="/settings/" icon="⚙️">Настройки</MenuLink>
                    <MenuLink href="/notifications/" icon="🔔">Уведомления{n.unread > 0 && <b className="ml-auto text-red-500">{n.unread}</b>}</MenuLink>
                    {teamLink && <MenuLink href={teamLink.href} icon="🤝">{teamLink.label}</MenuLink>}
                    {staff.length > 0 && (
                      <>
                        <div className="mx-4 my-2 border-t border-white/10" />
                        <div className="px-4 pb-1 text-[10px] font-bold uppercase tracking-widest text-white/35">Управление</div>
                        {staff.map((s) => <MenuLink key={s.href} href={s.href} icon={s.icon}>{s.label}</MenuLink>)}
                      </>
                    )}
                    <div className="mx-4 my-2 border-t border-white/10" />
                    <button onClick={signOut} className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm text-white/60 hover:bg-white/5 hover:text-white">
                      <span className="w-5 text-center">↩</span>Выйти
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <button onClick={startRobloxLogin} className="rounded-full bg-red-600 px-4 py-2 text-sm font-bold uppercase tracking-wide hover:bg-red-500">
              Войти через Roblox
            </button>
          )}
          <button onClick={() => setMenu(menu === "mobile" ? null : "mobile")} aria-label="Меню"
            className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/10 lg:hidden">
            <span className="text-xl">{menu === "mobile" ? "✕" : "☰"}</span>
          </button>
        </div>
      </div>

      {menu === "mobile" && (
        <nav className="imf-fade-up grid gap-1 border-t border-white/10 px-4 py-3 lg:hidden">
          {NAV.map((x) => (
            <Link key={x.href} href={x.href} className={`rounded-lg px-3 py-2.5 font-semibold ${isActive(path, x.href) ? "bg-white/10" : "text-white/70"}`}>{x.label}</Link>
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
