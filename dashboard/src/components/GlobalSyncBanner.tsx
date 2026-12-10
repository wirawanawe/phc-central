"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, X } from "lucide-react";

interface SyncStatePayload {
  running: boolean;
  status: "IDLE" | "RUNNING" | "COMPLETED" | "FAILED";
  cycleId: string | null;
  daysBack: number;
  totalClinics: number;
  totalSteps: number;
  completedSteps: number;
  percent: number;
  currentClinic: string | null;
  currentTable: string | null;
  totalRows: number;
  error: string | null;
  finishedAt: string | null;
}

export default function GlobalSyncBanner() {
  const [state, setState] = useState<SyncStatePayload | null>(null);
  const [dismissedCycle, setDismissedCycle] = useState<string | null>(null);
  const wasRunningRef = useRef<boolean>(false);

  const pollStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/sync/status", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const next: SyncStatePayload | undefined = data.state;
      if (!next) return;

      // Jika baru saja selesai dari RUNNING -> COMPLETED/FAILED, beri tahu halaman aktif
      if (wasRunningRef.current && !next.running) {
        window.dispatchEvent(new Event("phc-sync-finished"));
      }
      wasRunningRef.current = next.running;
      setState(next);
    } catch {
      // Abaikan gangguan sementara saat polling
    }
  }, []);

  // Poll sekali saat mount + dengarkan event ketika tombol Sync ditekan
  useEffect(() => {
    pollStatus();
    const onStarted = () => {
      setDismissedCycle(null);
      wasRunningRef.current = true;
      pollStatus();
    };
    window.addEventListener("phc-sync-started", onStarted);
    return () => window.removeEventListener("phc-sync-started", onStarted);
  }, [pollStatus]);

  // Polling berkala setiap 1.2 detik selama sync sedang berjalan
  useEffect(() => {
    if (!state?.running) return;
    const timer = setInterval(pollStatus, 1200);
    return () => clearInterval(timer);
  }, [state?.running, pollStatus]);

  if (!state || state.status === "IDLE") return null;

  const cycleKey = state.cycleId ?? state.finishedAt ?? "last";
  if (!state.running && dismissedCycle === cycleKey) return null;

  if (state.running) {
    const pct = Math.max(2, Math.min(100, state.percent));
    return (
      <div className="bg-sky-50 border-b border-sky-200 px-4 sm:px-6 lg:px-8 py-3">
        <div className="max-w-7xl mx-auto space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2 text-sky-900 font-medium">
              <Loader2 className="w-4 h-4 text-sky-600 animate-spin shrink-0" />
              <span>
                Sinkronisasi berjalan di latar belakang:{" "}
                <strong className="font-mono">
                  {state.currentClinic ? `${state.currentClinic} → ` : ""}
                  {state.currentTable ?? "Memproses..."}
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs text-sky-800">
              <span>
                {state.completedSteps}/{state.totalSteps || "?"} tabel ·{" "}
                <strong>{state.totalRows.toLocaleString("id-ID")}</strong> baris
              </span>
              <span className="font-bold text-sky-700 font-mono">{state.percent}%</span>
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-sky-200/80 overflow-hidden">
            <div
              className="h-full rounded-full bg-sky-600 transition-all duration-300 ease-out"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  if (state.status === "COMPLETED") {
    return (
      <div className="bg-emerald-50 border-b border-emerald-200 px-4 sm:px-6 lg:px-8 py-2.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 text-xs sm:text-sm text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Sinkronisasi selesai ({state.totalClinics} klinik ·{" "}
              <strong>{state.totalRows.toLocaleString("id-ID")}</strong> baris di-upsert,{" "}
              {state.daysBack} hari terakhir).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDismissedCycle(cycleKey)}
            className="p-1 rounded hover:bg-emerald-100 text-emerald-700"
            aria-label="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-red-50 border-b border-red-200 px-4 sm:px-6 lg:px-8 py-2.5">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 text-xs sm:text-sm text-red-900">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <span>Sinkronisasi gagal: {state.error ?? "Terjadi kesalahan"}</span>
        </div>
        <button
          type="button"
          onClick={() => setDismissedCycle(cycleKey)}
          className="p-1 rounded hover:bg-red-100 text-red-700"
          aria-label="Tutup notifikasi"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
