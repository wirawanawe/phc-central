"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import FooterClock from "@/components/FooterClock";
import GlobalSyncBanner from "@/components/GlobalSyncBanner";
import {
  Activity,
  ClipboardList,
  Database,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Pill,
  ReceiptText,
  ServerCog,
  Smartphone,
  Stethoscope,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  section: "OPERASIONAL" | "SISTEM";
}

interface HealthSummary {
  checking: boolean;
  connectedCount: number;
  totalCount: number;
}

interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  role: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard, section: "OPERASIONAL" },
  { label: "Daftar Kunjungan", href: "/kunjungan", icon: ClipboardList, section: "OPERASIONAL" },
  { label: "Daftar Transaksi", href: "/transaksi", icon: ReceiptText, section: "OPERASIONAL" },
  { label: "Obat-Obatan", href: "/obat", icon: Pill, section: "OPERASIONAL" },
  { label: "Daftar Dokter", href: "/dokter", icon: Stethoscope, section: "OPERASIONAL" },
  { label: "Sync Monitor", href: "/sync-monitor", icon: Database, section: "SISTEM" },
  { label: "Setting SQL Server", href: "/settings/sql-server", icon: ServerCog, section: "SISTEM" },
  { label: "User", href: "/users", icon: Users, section: "SISTEM" },
  { label: "User Mobile", href: "/users/mobile", icon: Smartphone, section: "SISTEM" },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginPage = pathname === "/login";

  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [health, setHealth] = useState<HealthSummary>({
    checking: true,
    connectedCount: 0,
    totalCount: 0,
  });

  const applyHealthResponse = useCallback(
    (data: { checking?: boolean; items?: Record<string, { connected?: boolean }> }) => {
      const list = Object.values(data.items ?? {});
      const connectedCount = list.filter((i) => i.connected).length;
      setHealth({
        checking: Boolean(data.checking),
        connectedCount,
        totalCount: list.length,
      });
    },
    []
  );

  // Ambil profil user yang sedang login
  useEffect(() => {
    if (isLoginPage) return;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) setUser(d.user);
      })
      .catch(() => {});
  }, [isLoginPage]);

  // Otomatis cek koneksi semua server SQL Server klinik saat web pertama kali dibuka
  useEffect(() => {
    if (isLoginPage) return;
    let active = true;
    const runAutoCheck = async () => {
      setHealth((prev) => ({ ...prev, checking: true }));
      try {
        const res = await fetch("/api/clinics/health?check=1", { cache: "no-store" });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (!active) return;
        applyHealthResponse(data);
        window.dispatchEvent(new CustomEvent("phc-health-updated", { detail: data }));
      } catch {
        if (active) setHealth((prev) => ({ ...prev, checking: false }));
      }
    };

    runAutoCheck();

    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (detail) {
        applyHealthResponse(detail);
      } else {
        fetch("/api/clinics/health", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d) applyHealthResponse(d);
          })
          .catch(() => {});
      }
    };
    window.addEventListener("phc-health-updated", onUpdated);
    return () => {
      active = false;
      window.removeEventListener("phc-health-updated", onUpdated);
    };
  }, [isLoginPage, applyHealthResponse]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
    router.replace("/login");
    router.refresh();
  };

  if (isLoginPage) {
    return <>{children}</>;
  }

  const isActive = (href: string) => {
    if (href === "/" || href === "/users") return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const renderLinks = (section: "OPERASIONAL" | "SISTEM") =>
    NAV_ITEMS.filter((item) => item.section === section).map((item) => {
      const Icon = item.icon;
      const active = isActive(item.href);
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={() => setMobileOpen(false)}
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
            active
              ? "bg-sky-600 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <Icon className={`w-4 h-4 shrink-0 ${active ? "text-white" : "text-slate-400"}`} />
          <span>{item.label}</span>
        </Link>
      );
    });

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Brand */}
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-3" onClick={() => setMobileOpen(false)}>
          <img
            src="/logoPHC.png"
            alt="Logo PHC"
            className="w-9 h-9 object-contain shrink-0"
          />
          <div>
            <p className="text-sm font-bold text-slate-900 leading-tight">PHC Multi-Klinik</p>
            <p className="text-[11px] text-slate-500">Data Sync &amp; Monitor</p>
          </div>
        </Link>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="Tutup menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Menu */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div>
          <p className="px-3 mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Operasional Klinik
          </p>
          <div className="space-y-1">{renderLinks("OPERASIONAL")}</div>
        </div>

        <div>
          <p className="px-3 mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Sinkronisasi &amp; Sistem
          </p>
          <div className="space-y-1">{renderLinks("SISTEM")}</div>
        </div>
      </nav>

      {/* Status Koneksi Live Server Klinik */}
      <Link
        href="/settings/sql-server"
        onClick={() => setMobileOpen(false)}
        className="mx-3 mb-2 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 transition block"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
            Server Klinik
          </span>
          {health.checking ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600">
              <Loader2 className="w-3 h-3 animate-spin" />
              Mengecek...
            </span>
          ) : health.totalCount === 0 ? (
            <span className="text-[11px] text-slate-400">Belum ada</span>
          ) : health.connectedCount === health.totalCount ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
              <Wifi className="w-3 h-3 text-emerald-600" />
              {health.connectedCount}/{health.totalCount} Terhubung
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
              <WifiOff className="w-3 h-3 text-amber-600" />
              {health.connectedCount}/{health.totalCount} Terhubung
            </span>
          )}
        </div>
        <p className="text-[11px] text-slate-400 mt-1">
          Klik untuk detail &amp; setting SQL Server
        </p>
      </Link>

      {/* User Info + Logout */}
      <div className="px-3 py-3 border-t border-slate-200 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-800 truncate">
            {user?.full_name ?? "Pengguna"}
          </p>
          <p className="text-[11px] text-slate-500 font-mono truncate">
            @{user?.username ?? "..."} · {user?.role ?? ""}
          </p>
        </div>
        <button
          onClick={handleLogout}
          className="p-2 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 transition shrink-0"
          title="Keluar (Logout)"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 max-w-[80vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-20 bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-3">
          <button
            onClick={() => setMobileOpen(true)}
            className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            aria-label="Buka menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <img src="/logoPHC.png" alt="Logo PHC" className="w-7 h-7 object-contain" />
          <span className="font-bold text-sm text-slate-900">PHC Multi-Klinik</span>
        </header>

        <GlobalSyncBanner />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>

        <FooterClock />
      </div>
    </div>
  );
}
