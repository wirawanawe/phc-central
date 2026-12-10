"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, Home, Pill, UserRound } from "lucide-react";

const TABS = [
  { label: "Beranda", href: "/", icon: Home },
  { label: "Riwayat", href: "/riwayat", icon: ClipboardList },
  { label: "Obat", href: "/obat", icon: Pill },
  { label: "Profil", href: "/profil", icon: UserRound },
];

export default function MobileShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLogin = pathname === "/login" || pathname === "/register";

  // Daftarkan Service Worker untuk kemampuan PWA offline & installable
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  return (
    <div className="min-h-screen w-full flex justify-center bg-[#e7ebe9]">
      <div className="w-full max-w-[440px] min-h-screen bg-[#f5f6f4] flex flex-col relative shadow-[0_0_40px_rgba(15,35,36,0.08)]">
        <main className={`flex-1 ${isLogin ? "" : "pb-24"}`}>{children}</main>

        {!isLogin && (
          <nav
            aria-label="Navigasi utama"
            className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[440px] bg-white/95 backdrop-blur-md border-t border-[#e4e9e7] px-2 pt-2 pb-safe z-30"
          >
            <div className="grid grid-cols-4 gap-1">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const active =
                  tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition ${
                      active ? "text-[#0d6e6e]" : "text-[#7c8c8e] hover:text-[#334446]"
                    }`}
                  >
                    <div
                      className={`px-3.5 py-1 rounded-full transition ${
                        active ? "bg-[#eaf4f3]" : "bg-transparent"
                      }`}
                    >
                      <Icon className="w-5 h-5" strokeWidth={active ? 2.2 : 1.8} />
                    </div>
                    <span className={`text-[11px] leading-none ${active ? "font-semibold" : "font-medium"}`}>
                      {tab.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </div>
    </div>
  );
}
