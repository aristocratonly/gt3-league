import type { Metadata } from "next";
import { JetBrains_Mono, Manrope, Unbounded } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/AuthProvider";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Spotlight } from "@/components/Spotlight";
import { PageTransition } from "@/components/PageTransition";
import { THEME_SCRIPT } from "@/components/ThemeToggle";
import Script from "next/script";
import { OnboardingGate } from "@/components/OnboardingGate";

const body = Manrope({ variable: "--font-body", subsets: ["latin", "cyrillic"], weight: ["400", "500", "600", "700", "800"] });
const display = Unbounded({ variable: "--font-display-face", subsets: ["latin", "cyrillic"], weight: ["500", "700"] });
const timing = JetBrains_Mono({ variable: "--font-timing", subsets: ["latin", "cyrillic"], weight: ["500", "700"] });

export const metadata: Metadata = {
  title: { default: "IMF — International Motorsport Federation", template: "%s · IMF" },
  description: "International Motorsport Federation — гоночная GT3-федерация в Roblox",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={`${body.variable} ${display.variable} ${timing.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="flex min-h-full flex-col text-chalk">
        <Script id="imf-theme" strategy="beforeInteractive">{THEME_SCRIPT}</Script>
        <AuthProvider>
          <OnboardingGate />
          <Header />
          <PageTransition>{children}</PageTransition>
          <Footer />
          <Spotlight />
        </AuthProvider>
      </body>
    </html>
  );
}
