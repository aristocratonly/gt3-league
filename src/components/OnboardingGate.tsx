"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "./AuthProvider";

const STAFF = ["admin", "executive_director"];

/** Регистрация: сначала Discord, затем анкета. До этого пилот видит только эти страницы. */
export function OnboardingGate() {
  const { profile } = useAuth();
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (!profile || path.startsWith("/auth")) return;
    const staff = profile.roles?.some((r) => STAFF.includes(r));
    const linked = !!(profile as { discord_id?: string | null }).discord_id;
    if (!linked && !staff) {
      if (!path.startsWith("/connect-discord")) router.replace("/connect-discord/");
    } else if (!profile.onboarded && !path.startsWith("/onboarding")) {
      router.replace("/onboarding/");
    }
  }, [profile, path, router]);
  return null;
}
