"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, RefreshCw, Search } from "lucide-react";
import Pagination from "@/components/Pagination";

interface ClinicItem {
  klinik_id: string;
  nama_klinik: string;
}

interface DokterRow {
  klinik_id: string;
  nama_klinik: string;
  Dokter_ID: number;
  nama_dokter: string;
  nama_poli: string;
  NoSIP: string;
  NoTelp: string;
  Dr_Aktif: number;
  isSenin: number;
  isSelasa: number;
  isRabu: number;
  isKamis: number;
  isJumat: number;
  isSabtu: number;
}

function formatJadwal(d: DokterRow): string {
  const days: string[] = [];
  if (d.isSenin) days.push("Sen");
  if (d.isSelasa) days.push("Sel");
  if (d.isRabu) days.push("Rab");
  if (d.isKamis) days.push("Kam");
  if (d.isJumat) days.push("Jum");
  if (d.isSabtu) days.push("Sab");
  return days.length > 0 ? days.join(", ") : "-";
}

export default function DokterPage() {
  const [klinikId, setKlinikId] = useState("ALL");
  const [poli, setPoli] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<DokterRow[]>([]);
  const [clinics, setClinics] = useState<ClinicItem[]>([]);
  const [polis, setPolis] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        klinikId,
        poli,
        status,
        page: String(page),
        pageSize: String(pageSize),
      });
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/dokter?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Gagal memuat daftar dokter");
      setRows(data.rows ?? []);
      setClinics(data.clinics ?? []);
      setPolis(data.polis ?? []);
      setTotal(Number(data.pagination?.total ?? 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [klinikId, poli, status, q, page, pageSize]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Daftar Dokter</h1>
          <p className="text-sm text-slate-500">
            Data dokter aktif, poli penugasan, nomor SIP, dan jadwal praktik per cabang klinik.
          </p>
        </div>
        <button
          onClick={fetchData}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 self-start"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <section className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-end gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Cabang Klinik</label>
          <select
            value={klinikId}
            onChange={(e) => {
              setKlinikId(e.target.value);
              setPoli("ALL");
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="ALL">Semua Klinik</option>
            {clinics.map((c) => (
              <option key={c.klinik_id} value={c.klinik_id}>
                {c.klinik_id} — {c.nama_klinik}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Poli</label>
          <select
            value={poli}
            onChange={(e) => {
              setPoli(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="ALL">Semua Poli</option>
            {polis.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Status</label>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="ALL">Semua Status</option>
            <option value="ACTIVE">Aktif</option>
            <option value="INACTIVE">Nonaktif</option>
          </select>
        </div>

        <div className="flex-1 min-w-[220px]">
          <label className="block text-xs font-medium text-slate-500 mb-1">Cari</label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Nama dokter, poli, atau No. SIP..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
            />
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Table */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left">Klinik</th>
                <th className="px-4 py-3 text-left">ID</th>
                <th className="px-4 py-3 text-left">Nama Dokter</th>
                <th className="px-4 py-3 text-left">Poli / Unit</th>
                <th className="px-4 py-3 text-left">No. SIP</th>
                <th className="px-4 py-3 text-left">Telepon</th>
                <th className="px-4 py-3 text-left">Jadwal</th>
                <th className="px-4 py-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    Memuat daftar dokter...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    Tidak ada data dokter ditemukan.
                  </td>
                </tr>
              ) : (
                rows.map((d) => (
                  <tr key={`${d.klinik_id}-${d.Dokter_ID}`} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <span className="inline-block px-2 py-0.5 rounded bg-sky-50 text-sky-700 font-mono text-xs font-medium">
                        {d.klinik_id}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{d.Dokter_ID}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">{d.nama_dokter}</td>
                    <td className="px-4 py-3 text-slate-700">{d.nama_poli}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{d.NoSIP}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{d.NoTelp}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{formatJadwal(d)}</td>
                    <td className="px-4 py-3 text-center">
                      {d.Dr_Aktif ? (
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                          Aktif
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500">
                          Nonaktif
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </section>
    </div>
  );
}
