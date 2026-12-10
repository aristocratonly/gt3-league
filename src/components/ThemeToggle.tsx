"use client";

import { useSyncExternalStore } from "react";

type Theme = "dark" | "paddock";
const KEY = "imf-theme";
const listeners = new Set<() => void>();
const read = (): Theme => (document.documentElement.dataset.theme === "paddock" ? "paddock" : "dark");

const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
/** Текущая тема для компонентов, которым нужен свет или цвета под неё (3D-сцены). */
export function useTheme(): Theme { return useSyncExternalStore(subscribe, read, () => "dark" as Theme); }

/** Переключатель тем: тёмная (ночной пит-волл) и паддоковая (светлая, как бумажный протокол). */
export function ThemeToggle() {
  const theme = useTheme();
  const set = (t: Theme) => {
    const apply = () => {
      document.documentElement.dataset.theme = t;
      try { localStorage.setItem(KEY, t); } catch {}
      listeners.forEach((f) => f());
    };
    // мягкая смена темы через View Transitions, где браузер умеет
    const d = document as Document & { startViewTransition?: (f: () => void) => unknown };
    if (d.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) d.startViewTransition(apply); else apply();
  };
  const next = theme === "dark" ? "paddock" : "dark";
  return (
    <button onClick={() => set(next)} aria-label={next === "paddock" ? "Включить паддоковую тему" : "Включить тёмную тему"}
      title={next === "paddock" ? "Паддоковая тема" : "Тёмная тема"}
      className="grid h-10 w-10 place-items-center rounded-full text-dim transition hover:bg-white/10 hover:text-chalk">
      {theme === "dark" ? (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
      )}
    </button>
  );
}

/** Скрипт до отрисовки: ставит сохранённую тему, чтобы не было вспышки. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="paddock")document.documentElement.dataset.theme="paddock"}catch(e){}`;
