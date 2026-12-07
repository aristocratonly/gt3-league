"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "./AuthProvider";

/** Пока анкета не заполнена, пилот попадает только на /onboarding. */
export function OnboardingGate() {
  const { profile } = useAuth();
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (profile && !profile.onboarded && !path.startsWith("/onboarding") && !path.startsWith("/auth")) {
      router.replace("/onboarding/");
    }
  }, [profile, path, router]);
  return null;
}
