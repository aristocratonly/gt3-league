import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/AuthProvider";
import { Header } from "@/components/Header";
import { OnboardingGate } from "@/components/OnboardingGate";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "cyrillic"] });

export const metadata: Metadata = {
  title: { default: "IMF — International Motorsport Federation", template: "%s · IMF" },
  description: "International Motorsport Federation — гоночная GT3-федерация в Roblox",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={`${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-[#0a0a0b] text-white">
        <AuthProvider>
          <OnboardingGate />
          <Header />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
