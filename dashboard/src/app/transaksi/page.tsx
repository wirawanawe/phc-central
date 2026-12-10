"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, RefreshCw, Search } from "lucide-react";
import Pagination from "@/components/Pagination";

interface ClinicItem {
  klinik_id: string;
  nama_klinik: string;
}

interface TransaksiRow {
  klinik_id: string;
  nama_klinik: string;
  No_Transaksi: string;
  Kunjungan_ID: string;
  Tgl_Transaksi: string;
  No_MR: string;
  Nama_Pasien: string;
  nama_poli: string;
  Total: number;
  TotalPenjamin: number;
  TotalPasien: number;
  IsClose: number;
}

interface Summary {
  jumlah_transaksi: number;
  total_semua: number;
  total_penjamin: number;
  total_pasien: number;
}

function formatRupiah(v: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(v || 0));
}

export default function TransaksiPage() {
  const [klinikId, setKlinikId] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<TransaksiRow[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [clinics, setClinics] = useState<ClinicItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        klinikId,
        page: String(page),
        pageSize: String(pageSize),
      });
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      if (q.trim()) params.set("q", q.trim());

      const res = await fetch(`/api/transaksi?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Gagal memuat transaksi");
      setRows(data.rows ?? []);
      setSummary(data.summary ?? null);
      setClinics(data.clinics ?? []);
      setTotal(Number(data.pagination?.total ?? 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [klinikId, startDate, endDate, q, page, pageSize]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Daftar Transaksi</h1>
          <p className="text-sm text-slate-500">
            Rincian tagihan tindakan aktif lintas cabang klinik beserta porsi penjamin dan pasien.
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

      {/* Summary Mini Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <p className="text-xs text-slate-500">Total Tagihan ({summary?.jumlah_transaksi ?? 0} trx)</p>
          <p className="text-xl font-bold text-slate-900 mt-1">
            {formatRupiah(summary?.total_semua ?? 0)}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <p className="text-xs text-slate-500">Ditanggung Penjamin</p>
          <p className="text-xl font-bold text-sky-700 mt-1">
            {formatRupiah(summary?.total_penjamin ?? 0)}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <p className="text-xs text-slate-500">Dibayar Pasien</p>
          <p className="text-xl font-bold text-emerald-700 mt-1">
            {formatRupiah(summary?.total_pasien ?? 0)}
          </p>
        </div>
      </section>

      {/* Filters */}
      <section className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-end gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Cabang Klinik</label>
          <select
            value={klinikId}
            onChange={(e) => {
              setKlinikId(e.target.value);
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
          <label className="block text-xs font-medium text-slate-500 mb-1">Dari Tanggal</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Sampai Tanggal</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="flex-1 min-w-[200px]">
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
              placeholder="No. Transaksi, Kunjungan, No. MR, Pasien..."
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
                <th className="px-4 py-3 text-left">No. Transaksi</th>
                <th className="px-4 py-3 text-left">Tanggal</th>
                <th className="px-4 py-3 text-left">Pasien</th>
                <th className="px-4 py-3 text-left">Poli</th>
                <th className="px-4 py-3 text-right">Penjamin</th>
                <th className="px-4 py-3 text-right">Pasien</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Memuat data transaksi...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Tidak ada data transaksi ditemukan.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={`${r.klinik_id}-${r.No_Transaksi}`} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <span className="inline-block px-2 py-0.5 rounded bg-sky-50 text-sky-700 font-mono text-xs font-medium">
                        {r.klinik_id}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-800">
                      {r.No_Transaksi}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {r.Tgl_Transaksi}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{r.Nama_Pasien}</div>
                      <div className="text-xs font-mono text-slate-500">{r.No_MR}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{r.nama_poli}</td>
                    <td className="px-4 py-3 text-right text-slate-600 whitespace-nowrap">
                      {formatRupiah(r.TotalPenjamin)}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600 whitespace-nowrap">
                      {formatRupiah(r.TotalPasien)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                      {formatRupiah(r.Total)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {r.IsClose ? (
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                          Lunas
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700">
                          Open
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
