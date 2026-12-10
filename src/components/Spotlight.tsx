"use client";

import { useEffect } from "react";

/** Подсветка за курсором: панели с классом .spot получают координаты указателя в CSS-переменные. */
export function Spotlight() {
  useEffect(() => {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    let raf = 0, ev: PointerEvent | null = null;
    const run = () => {
      raf = 0;
      const el = (ev?.target as Element | null)?.closest?.(".spot") as HTMLElement | null;
      if (!el || !ev) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${ev.clientX - r.left}px`);
      el.style.setProperty("--my", `${ev.clientY - r.top}px`);
    };
    const on = (e: PointerEvent) => { ev = e; if (!raf) raf = requestAnimationFrame(run); };
    document.addEventListener("pointermove", on, { passive: true });
    return () => { document.removeEventListener("pointermove", on); cancelAnimationFrame(raf); };
  }, []);
  return null;
}
