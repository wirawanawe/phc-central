"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Database,
  Loader2,
  RefreshCw,
  Server,
  ServerCog,
  Wifi,
  WifiOff,
} from "lucide-react";

interface TableStat {
  tableName: string;
  syncedRows: number;
  sourceRows: number | null;
  percent: number | null;
}

interface ClinicDashboardStatus {
  klinik_id: string;
  nama_klinik: string;
  host: string;
  port: number;
  db_name: string;
  is_active: number;
  connected: boolean;
  latencyMs: number;
  serverName: string | null;
  error: string | null;
  totalSyncedRows: number;
  totalSourceRows: number | null;
  overallPercent: number | null;
  tables: TableStat[];
  checkedAt: string;
}

interface DashboardStatusResponse {
  checkedAt: string;
  summary: {
    connectedCount: number;
    totalClinics: number;
    totalSyncedRows: number;
    totalSourceRows: number;
    globalPercent: number;
  };
  clinics: ClinicDashboardStatus[];
}

function fmt(n: number | null | undefined): string {
  if (n === null || n === undefined) return "-";
  return n.toLocaleString("id-ID");
}

export default function DashboardClient() {
  const [data, setData] = useState<DashboardStatusResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/dashboard-status", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.detail || body.error || "Gagal mengecek status server");
      setData(body);
      // Beri tahu sidebar agar indikator koneksi ikut sinkron
      window.dispatchEvent(new Event("phc-health-updated"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const onSyncFinished = () => fetchStatus();
    window.addEventListener("phc-sync-finished", onSyncFinished);
    return () => window.removeEventListener("phc-sync-finished", onSyncFinished);
  }, [fetchStatus]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Status Koneksi &amp; Konsolidasi Data Klinik
          </h1>
          <p className="text-sm text-slate-500">
            Status koneksi server SQL Server tiap cabang serta persentase data yang sudah terambil ke MySQL pusat.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start">
          <Link
            href="/settings/sql-server"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700"
          >
            <ServerCog className="w-4 h-4" />
            Setting Server
          </Link>
          <button
            onClick={fetchStatus}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium shadow-sm disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Mengecek..." : "Cek Ulang"}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-800 flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Ringkasan Global */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Koneksi Server SQL Server</span>
            <Server className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-bold mt-2 text-slate-900">
            {loading && !data ? (
              <span className="inline-flex items-center gap-2 text-base font-medium text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" /> Mengecek...
              </span>
            ) : (
              <>
                {data?.summary.connectedCount ?? 0}{" "}
                <span className="text-base font-normal text-slate-400">
                  / {data?.summary.totalClinics ?? 0} Terhubung
                </span>
              </>
            )}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total Data Terambil</span>
            <Database className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold mt-2 text-slate-900">
            {fmt(data?.summary.totalSyncedRows ?? 0)}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            dari {fmt(data?.summary.totalSourceRows ?? 0)} total baris di SQL Server
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Persentase Terambil (Global)</span>
            <span className="text-sm font-bold text-sky-700 font-mono">
              {data ? `${data.summary.globalPercent}%` : "-"}
            </span>
          </div>
          <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden mt-4">
            <div
              className="h-full rounded-full bg-sky-600 transition-all duration-500"
              style={{ width: `${Math.min(100, data?.summary.globalPercent ?? 0)}%` }}
            />
          </div>
          <p className="text-xs text-slate-400 mt-2">
            Agregat 9 tabel inti dari seluruh klinik terhubung
          </p>
        </div>
      </section>

      {/* Kartu Detail per Klinik */}
      {loading && !data ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-sm text-slate-500 flex flex-col items-center gap-3">
          <Loader2 className="w-6 h-6 text-sky-600 animate-spin" />
          <span>Sedang mengecek koneksi dan menghitung total data di setiap SQL Server klinik...</span>
        </div>
      ) : (data?.clinics ?? []).length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          Belum ada server klinik terdaftar. Tambahkan di menu{" "}
          <Link href="/settings/sql-server" className="text-sky-600 font-medium underline">
            Setting SQL Server
          </Link>
          .
        </div>
      ) : (
        <section className="space-y-5">
          {(data?.clinics ?? []).map((c) => {
            const pct = c.overallPercent ?? 0;
            return (
              <div
                key={c.klinik_id}
                className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
              >
                {/* Header Kartu Klinik */}
                <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="px-2.5 py-0.5 rounded-md bg-slate-900 text-white font-mono text-xs font-semibold">
                        {c.klinik_id}
                      </span>
                      <h2 className="text-lg font-bold text-slate-900">{c.nama_klinik}</h2>
                      {c.connected ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                          <Wifi className="w-3.5 h-3.5" />
                          Terhubung · {c.latencyMs} ms
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
                          <WifiOff className="w-3.5 h-3.5" />
                          Tidak Terhubung
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 font-mono">
                      {c.host}:{c.port} / {c.db_name}
                      {c.serverName ? ` · ${c.serverName}` : ""}
                    </p>
                    {!c.connected && c.error && (
                      <p className="text-xs text-red-600 mt-1">{c.error}</p>
                    )}
                  </div>

                  {/* Persentase Utama per Klinik */}
                  <div className="min-w-[240px] bg-slate-50 rounded-xl border border-slate-200 p-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">Data Terambil</span>
                      <span className="text-xl font-bold font-mono text-sky-700">
                        {c.overallPercent !== null ? `${c.overallPercent}%` : "N/A"}
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden mt-2">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          pct >= 99
                            ? "bg-emerald-500"
                            : pct > 0
                            ? "bg-sky-600"
                            : "bg-slate-300"
                        }`}
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1.5 text-right font-mono">
                      {fmt(c.totalSyncedRows)} / {fmt(c.totalSourceRows)} baris
                    </p>
                  </div>
                </div>

                {/* Tabel Rincian per Tabel */}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-5 py-2.5 text-left">Tabel</th>
                        <th className="px-4 py-2.5 text-right">Terambil (MySQL)</th>
                        <th className="px-4 py-2.5 text-right">Total di SQL Server</th>
                        <th className="px-5 py-2.5 text-left w-56">Persentase</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {c.tables.map((t) => {
                        const tp = t.percent ?? 0;
                        return (
                          <tr key={t.tableName} className="hover:bg-slate-50/70">
                            <td className="px-5 py-2 font-mono text-xs font-medium text-slate-800">
                              {t.tableName}
                            </td>
                            <td className="px-4 py-2 text-right font-mono text-xs text-slate-700">
                              {fmt(t.syncedRows)}
                            </td>
                            <td className="px-4 py-2 text-right font-mono text-xs text-slate-500">
                              {fmt(t.sourceRows)}
                            </td>
                            <td className="px-5 py-2">
                              {t.percent === null ? (
                                <span className="text-xs text-slate-400">-</span>
                              ) : (
                                <div className="flex items-center gap-2.5">
                                  <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${
                                        tp >= 99
                                          ? "bg-emerald-500"
                                          : tp > 0
                                          ? "bg-sky-500"
                                          : "bg-slate-300"
                                      }`}
                                      style={{ width: `${Math.min(100, tp)}%` }}
                                    />
                                  </div>
                                  <span className="w-12 text-right font-mono text-xs font-semibold text-slate-700">
                                    {t.percent}%
                                  </span>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
