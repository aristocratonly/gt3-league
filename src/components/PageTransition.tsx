"use client";

import { ViewTransition } from "react";
import { usePathname } from "next/navigation";

/** Переход между страницами: старая уходит, новая поднимается и проявляется. Шапка и подвал стоят на месте. */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <ViewTransition key={path} enter="page-in" exit="page-out" default="none">
      {children}
    </ViewTransition>
  );
}
