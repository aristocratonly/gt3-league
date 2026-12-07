"use client";

import { driverName } from "@/lib/name";

import Link from "next/link";
import { useAuth } from "./AuthProvider";
import { startRobloxLogin } from "@/lib/roblox-auth";

const NAV = [
  { href: "/", label: "Главная" },
  { href: "/drivers/", label: "Пилоты" },
  { href: "/teams/", label: "Команды" },
  { href: "/calendar/", label: "Календарь" },
  { href: "/standings/", label: "Таблицы" },
];

export function Header() {
  const { profile, loading, hasRole, signOut } = useAuth();
  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-black/70 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-8 px-6">
        <Link href="/" className="flex items-center gap-3" title="International Motorsport Federation">
          <span className="text-2xl font-black italic tracking-tighter">IM<span className="text-red-600">F</span></span>
          <span className="hidden border-l border-white/20 pl-3 text-[10px] font-semibold uppercase leading-tight tracking-widest text-white/50 xl:block">
            International<br />Motorsport Federation
          </span>
        </Link>
        <nav className="flex gap-6 text-sm text-white/70">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="hover:text-white">{n.label}</Link>
          ))}
          {hasRole("team_owner", "admin", "moderator", "steward") && (
            <Link href="/team-panel/" className="text-red-500 hover:text-red-400">{hasRole("team_owner") ? "Моя команда" : "Кабинет команд"}</Link>
          )}
          {hasRole("steward", "race_director", "admin", "moderator") && (
            <Link href="/steward/" className="text-red-500 hover:text-red-400">Судейская</Link>
          )}
          {hasRole("journalist", "moderator", "admin") && (
            <Link href="/press/" className="text-red-500 hover:text-red-400">Редакция</Link>
          )}
          {hasRole("admin", "moderator") && (
            <Link href="/admin/" className="text-red-500 hover:text-red-400">Админка</Link>
          )}
        </nav>
        <div className="ml-auto">
          {loading ? null : profile ? (
            <div className="flex items-center gap-3">
              <Link href="/profile/" className="flex items-center gap-2 hover:opacity-80">
                {profile.avatar_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={profile.avatar_url} alt="" className="h-8 w-8 rounded-full bg-white/10" />
                )}
                <span className="text-sm font-semibold">{driverName(profile)}</span>
              </Link>
              <Link href="/settings/" className="text-xs text-white/50 hover:text-white">Настройки</Link>
              <button onClick={signOut} className="text-xs text-white/50 hover:text-white">Выйти</button>
            </div>
          ) : (
            <button
              onClick={startRobloxLogin}
              className="rounded bg-red-600 px-4 py-2 text-sm font-bold uppercase tracking-wide hover:bg-red-500"
            >
              Войти через Roblox
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
