"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Play, RefreshCw } from "lucide-react";
import Pagination from "@/components/Pagination";

interface ClinicOption {
  klinik_id: string;
  nama_klinik: string;
  is_active: number;
}

interface WatermarkRow {
  klinik_id: string;
  nama_klinik: string;
  host: string;
  port: number;
  db_name: string;
  is_active: number;
  table_name: string | null;
  last_synced_at: string | null;
  last_status: "SUCCESS" | "FAILED" | "RUNNING" | null;
  rows_affected: number | null;
  error_message: string | null;
}

interface SyncLogRow {
  id: number;
  klinik_id: string;
  table_name: string;
  sync_mode: string;
  started_at: string;
  duration_ms: number;
  status: "SUCCESS" | "FAILED";
  rows_affected: number;
  error_message: string | null;
}

export default function SyncMonitorPage() {
  const [clinics, setClinics] = useState<ClinicOption[]>([]);
  const [selectedKlinik, setSelectedKlinik] = useState<string>("ALL");

  const [watermarks, setWatermarks] = useState<WatermarkRow[]>([]);
  const [wmPage, setWmPage] = useState(1);
  const [wmPageSize, setWmPageSize] = useState(10);
  const [wmTotal, setWmTotal] = useState(0);

  const [recentLogs, setRecentLogs] = useState<SyncLogRow[]>([]);
  const [logPage, setLogPage] = useState(1);
  const [logPageSize, setLogPageSize] = useState(10);
  const [logTotal, setLogTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [daysBack, setDaysBack] = useState(90);
  const [error, setError] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const fetchClinics = useCallback(async () => {
    try {
      const res = await fetch("/api/clinics", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setClinics(data.clinics ?? []);
    } catch {
      // Abaikan error sementara
    }
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        klinikId: selectedKlinik,
        wmPage: String(wmPage),
        wmPageSize: String(wmPageSize),
        logPage: String(logPage),
        logPageSize: String(logPageSize),
      });
      const res = await fetch(`/api/sync-monitor?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Gagal memuat Sync Monitor");
      setWatermarks(data.watermarks ?? []);
      setWmTotal(Number(data.wmTotal ?? 0));
      setRecentLogs(data.recentLogs ?? []);
      setLogTotal(Number(data.logTotal ?? 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [selectedKlinik, wmPage, wmPageSize, logPage, logPageSize]);

  useEffect(() => {
    fetchClinics();
  }, [fetchClinics]);

  useEffect(() => {
    fetchData();

    // Cek apakah ada job sync yang sedang berjalan di background
    fetch("/api/sync/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d?.state?.running) setSyncing(true);
      })
      .catch(() => {});

    const onFinished = () => {
      setSyncing(false);
      fetchData();
    };
    window.addEventListener("phc-sync-finished", onFinished);
    return () => window.removeEventListener("phc-sync-finished", onFinished);
  }, [fetchData]);

  const handleRunSync = async () => {
    setSyncing(true);
    setError(null);
    setSyncMsg(null);
    try {
      const res = await fetch("/api/sync/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ klinikId: selectedKlinik, daysBack }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSyncing(false);
        throw new Error(data.detail || data.error || "Gagal memulai sinkronisasi");
      }
      window.dispatchEvent(new Event("phc-sync-started"));
      const targetLabel =
        selectedKlinik === "ALL" ? "semua klinik aktif" : `klinik ${selectedKlinik}`;
      setSyncMsg(
        data.alreadyRunning
          ? "Sinkronisasi sudah sedang berjalan di latar belakang. Anda bebas berpindah halaman."
          : `Sinkronisasi untuk ${targetLabel} dimulai di latar belakang (${daysBack} hari terakhir). Anda dapat berpindah halaman sambil memantau progress bar di atas.`
      );
    } catch (err) {
      setSyncing(false);
      setError(err instanceof Error ? err.message : "Sinkronisasi gagal");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Sync Monitor</h1>
          <p className="text-sm text-slate-500">
            Pantau status watermark, tarik data langsung dari SQL Server cabang, dan cek riwayat error.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <select
            value={selectedKlinik}
            onChange={(e) => {
              setSelectedKlinik(e.target.value);
              setWmPage(1);
              setLogPage(1);
            }}
            disabled={syncing}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            title="Pilih klinik yang akan disinkronkan"
          >
            <option value="ALL">Semua Klinik Aktif</option>
            {clinics
              .filter((c) => c.is_active)
              .map((c) => (
                <option key={c.klinik_id} value={c.klinik_id}>
                  {c.klinik_id} — {c.nama_klinik}
                </option>
              ))}
          </select>
          <select
            value={daysBack}
            onChange={(e) => setDaysBack(Number(e.target.value))}
            disabled={syncing}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            title="Rentang data transaksi yang ditarik"
          >
            <option value={7}>7 Hari Terakhir</option>
            <option value={30}>30 Hari Terakhir</option>
            <option value={90}>90 Hari Terakhir</option>
            <option value={365}>1 Tahun Terakhir</option>
          </select>
          <button
            onClick={handleRunSync}
            disabled={syncing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium shadow-sm disabled:opacity-50"
          >
            {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {syncing
              ? "Menarik Data..."
              : selectedKlinik === "ALL"
              ? "Sync Semua"
              : `Sync ${selectedKlinik}`}
          </button>
          <button
            onClick={fetchData}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {syncMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {syncMsg}
        </div>
      )}

      {/* Watermarks */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-800">Status Watermark per Klinik &amp; Tabel</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left">Klinik</th>
                <th className="px-4 py-3 text-left">Tabel</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-left">Last Synced At</th>
                <th className="px-4 py-3 text-right">Rows</th>
                <th className="px-4 py-3 text-left">Error Terakhir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {watermarks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Belum ada data watermark.
                  </td>
                </tr>
              ) : (
                watermarks.map((w, idx) => (
                  <tr key={`${w.klinik_id}-${w.table_name ?? idx}`} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{w.klinik_id}</div>
                      <div className="text-xs text-slate-500">{w.nama_klinik}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{w.table_name ?? "-"}</td>
                    <td className="px-4 py-3">
                      {w.last_status === "SUCCESS" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          SUCCESS
                        </span>
                      ) : w.last_status === "FAILED" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 text-red-700">
                          <AlertCircle className="w-3.5 h-3.5" />
                          FAILED
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">BELUM SYNC</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{w.last_synced_at ?? "-"}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs">
                      {(w.rows_affected ?? 0).toLocaleString("id-ID")}
                    </td>
                    <td className="px-4 py-3 text-xs text-red-600 max-w-xs truncate" title={w.error_message ?? ""}>
                      {w.error_message ?? "-"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={wmPage}
          pageSize={wmPageSize}
          total={wmTotal}
          onPageChange={setWmPage}
          onPageSizeChange={(size) => {
            setWmPageSize(size);
            setWmPage(1);
          }}
        />
      </section>

      {/* Logs */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-800">Riwayat Eksekusi Sinkronisasi</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left">Waktu</th>
                <th className="px-4 py-3 text-left">Klinik</th>
                <th className="px-4 py-3 text-left">Tabel</th>
                <th className="px-4 py-3 text-left">Mode</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Rows</th>
                <th className="px-4 py-3 text-right">Durasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Belum ada log eksekusi sync.
                  </td>
                </tr>
              ) : (
                recentLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 text-xs text-slate-600">{log.started_at}</td>
                    <td className="px-4 py-2.5 text-xs font-medium">{log.klinik_id}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{log.table_name}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">{log.sync_mode}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`text-xs font-medium ${
                          log.status === "SUCCESS" ? "text-emerald-700" : "text-red-700"
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs">
                      {log.rows_affected.toLocaleString("id-ID")}
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs text-slate-500">
                      {log.duration_ms.toLocaleString("id-ID")} ms
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={logPage}
          pageSize={logPageSize}
          total={logTotal}
          onPageChange={setLogPage}
          onPageSizeChange={(size) => {
            setLogPageSize(size);
            setLogPage(1);
          }}
        />
      </section>
    </div>
  );
}
