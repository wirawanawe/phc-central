"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, RefreshCw, Search } from "lucide-react";
import Pagination from "@/components/Pagination";

interface ClinicItem {
  klinik_id: string;
  nama_klinik: string;
}

interface MasterObatRow {
  klinik_id: string;
  nama_klinik: string;
  ElementDetailKey: number;
  nama_obat: string;
  satuan: string;
  HNA: number;
  HNAJual: number;
  Berlaku: number;
  KFA_Code: string | null;
}

interface PemakaianObatRow {
  klinik_id: string;
  nama_klinik: string;
  tanggal: string;
  ItemID: number;
  nama_obat: string;
  satuan: string;
  total_qty: number;
  total_nilai: number;
}

function formatRupiah(v: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(v || 0));
}

export default function ObatPage() {
  const [tab, setTab] = useState<"master" | "pemakaian">("master");
  const [klinikId, setKlinikId] = useState("ALL");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [masterTotal, setMasterTotal] = useState(0);
  const [usageTotal, setUsageTotal] = useState(0);
  const [masterObat, setMasterObat] = useState<MasterObatRow[]>([]);
  const [pemakaianObat, setPemakaianObat] = useState<PemakaianObatRow[]>([]);
  const [clinics, setClinics] = useState<ClinicItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        klinikId,
        tab,
        page: String(page),
        pageSize: String(pageSize),
      });
      if (q.trim()) params.set("q", q.trim());

      const res = await fetch(`/api/obat?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Gagal memuat obat");
      setMasterObat(data.masterObat ?? []);
      setPemakaianObat(data.pemakaianObat ?? []);
      setMasterTotal(Number(data.masterTotal ?? 0));
      setUsageTotal(Number(data.usageTotal ?? 0));
      setClinics(data.clinics ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [klinikId, q, tab, page, pageSize]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Obat-Obatan</h1>
          <p className="text-sm text-slate-500">
            Master katalog obat (FAR_PRODUK) dan riwayat pemakaian obat farmasi lintas cabang.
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

      {/* Tabs + Filters */}
      <section className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setTab("master");
              setPage(1);
            }}
            className={`px-3.5 py-2 rounded-lg text-sm font-medium transition ${
              tab === "master"
                ? "bg-sky-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Master Obat ({masterTotal.toLocaleString("id-ID")})
          </button>
          <button
            onClick={() => {
              setTab("pemakaian");
              setPage(1);
            }}
            className={`px-3.5 py-2 rounded-lg text-sm font-medium transition ${
              tab === "pemakaian"
                ? "bg-sky-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Riwayat Pemakaian ({usageTotal.toLocaleString("id-ID")})
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3 flex-1 justify-end">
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

          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nama obat / kode KFA..."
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

      {tab === "master" ? (
        <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 text-left">Klinik</th>
                  <th className="px-4 py-3 text-left">ID Item</th>
                  <th className="px-4 py-3 text-left">Nama Obat</th>
                  <th className="px-4 py-3 text-left">Satuan</th>
                  <th className="px-4 py-3 text-right">HNA</th>
                  <th className="px-4 py-3 text-right">Harga Jual</th>
                  <th className="px-4 py-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      Memuat master obat...
                    </td>
                  </tr>
                ) : masterObat.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      Tidak ada data obat ditemukan.
                    </td>
                  </tr>
                ) : (
                  masterObat.map((o) => (
                    <tr key={`${o.klinik_id}-${o.ElementDetailKey}`} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <span className="inline-block px-2 py-0.5 rounded bg-sky-50 text-sky-700 font-mono text-xs font-medium">
                          {o.klinik_id}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {o.ElementDetailKey}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">{o.nama_obat}</td>
                      <td className="px-4 py-3 text-slate-600">{o.satuan}</td>
                      <td className="px-4 py-3 text-right text-slate-600">{formatRupiah(o.HNA)}</td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        {formatRupiah(o.HNAJual)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {o.Berlaku ? (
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
            total={masterTotal}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </section>
      ) : (
        <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 text-left">Tanggal</th>
                  <th className="px-4 py-3 text-left">Klinik</th>
                  <th className="px-4 py-3 text-left">Nama Obat</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3 text-right">Total Nilai</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      Memuat riwayat pemakaian obat...
                    </td>
                  </tr>
                ) : pemakaianObat.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      Belum ada riwayat pemakaian obat.
                    </td>
                  </tr>
                ) : (
                  pemakaianObat.map((p, idx) => (
                    <tr key={`${p.klinik_id}-${p.ItemID}-${p.tanggal}-${idx}`} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-xs text-slate-600">{p.tanggal}</td>
                      <td className="px-4 py-3">
                        <span className="inline-block px-2 py-0.5 rounded bg-sky-50 text-sky-700 font-mono text-xs font-medium">
                          {p.klinik_id}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">{p.nama_obat}</td>
                      <td className="px-4 py-3 text-right text-slate-700">
                        {p.total_qty} {p.satuan}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        {formatRupiah(p.total_nilai)}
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
            total={usageTotal}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </section>
      )}
    </div>
  );
}
