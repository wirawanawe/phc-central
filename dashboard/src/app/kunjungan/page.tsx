"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Eye,
  FileText,
  History,
  Loader2,
  MapPin,
  Pill,
  RefreshCw,
  Search,
  Stethoscope,
  User,
  X,
} from "lucide-react";
import Pagination from "@/components/Pagination";

interface ClinicItem {
  klinik_id: string;
  nama_klinik: string;
}

interface KunjunganRow {
  klinik_id: string;
  nama_klinik: string;
  Kunjungan_ID: string;
  Tgl_Kunjungan: string;
  No_MR: string;
  Nama_Pasien: string;
  Tgl_Lahir: string | null;
  usia_tahun: number | null;
  nama_poli: string;
  nama_dokter: string;
  nama_penjamin: string;
  IsBaru: number;
  NoAntrian: number | null;
}

interface DiagnosaItem {
  kode_icd: string | null;
  nama_diagnosa: string;
  keterangan: string | null;
}

interface ResepItem {
  sumber: string;
  no_resep: string;
  tanggal: string | null;
  nama_obat: string;
  qty: number;
  satuan: string;
  harga: number;
  subtotal: number;
  signa: string | null;
  keterangan: string | null;
}

interface KunjunganDetail {
  klinik_id: string;
  nama_klinik: string;
  Kunjungan_ID: string;
  Tgl_Kunjungan: string;
  No_MR: string;
  Nama_Pasien: string;
  Tgl_Lahir: string | null;
  usia: string;
  JK: number | null;
  No_KPK: string | null;
  NoIdentitas: string | null;
  NoTelp: string | null;
  Alamat: string | null;
  kelurahan: string | null;
  kecamatan: string | null;
  kota: string | null;
  provinsi: string | null;
  KodePos: string | null;
  nama_poli: string;
  nama_dokter: string;
  nama_penjamin: string;
  IsBaru: number;
  NoAntrian: number | null;
  Catatan: string | null;
  MR_S: string | null;
  MR_O: string | null;
  MR_A: string | null;
  MR_P: string | null;
  diagnosa: DiagnosaItem[];
  resep: ResepItem[];
  riwayat_kunjungan: {
    klinik_id: string;
    nama_klinik: string;
    Kunjungan_ID: string;
    Tgl_Kunjungan: string;
    nama_poli: string;
    nama_dokter: string;
    nama_penjamin: string;
    is_current: boolean;
  }[];
  liveSourceLoaded: boolean;
  liveSourceError: string | null;
}

function formatRupiah(v: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(v || 0));
}

function formatGender(jk: number | null | undefined): string {
  if (jk === 12 || jk === 1) return "Laki-laki";
  if (jk === 13 || jk === 2) return "Perempuan";
  return "-";
}

function formatWilayah(d: KunjunganDetail): string {
  const parts = [
    d.kelurahan ? `Kel. ${d.kelurahan}` : null,
    d.kecamatan ? `Kec. ${d.kecamatan}` : null,
    d.kota ?? null,
    d.provinsi ?? null,
    d.KodePos ? d.KodePos : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "-";
}

interface MultiClinicPatient {
  patient_key: string;
  nama_pasien: string;
  tgl_lahir: string | null;
  usia_tahun: number | null;
  no_identitas: string | null;
  no_peserta: string | null;
  clinics: string[];
  clinic_count: number;
  visit_count: number;
  min_gap_days: number;
  last_visit: string;
  visits: {
    klinik_id: string;
    nama_klinik: string;
    Kunjungan_ID: string;
    Tgl_Kunjungan: string;
    No_MR: string;
    nama_poli: string;
    nama_dokter: string;
    nama_penjamin: string;
  }[];
}

export default function KunjunganPage() {
  const [viewMode, setViewMode] = useState<"all" | "multi">("all");
  const [klinikId, setKlinikId] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<KunjunganRow[]>([]);
  const [clinics, setClinics] = useState<ClinicItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // State Multi-Klinik (<= N hari)
  const [multiDays, setMultiDays] = useState(7);
  const [multiPage, setMultiPage] = useState(1);
  const [multiPageSize, setMultiPageSize] = useState(10);
  const [multiTotal, setMultiTotal] = useState(0);
  const [multiPatients, setMultiPatients] = useState<MultiClinicPatient[]>([]);
  const [multiLoading, setMultiLoading] = useState(false);

  // State Modal Detail
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<"detail" | "history">("detail");
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detail, setDetail] = useState<KunjunganDetail | null>(null);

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

      const res = await fetch(`/api/kunjungan?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Gagal memuat data");
      setRows(data.rows ?? []);
      setClinics(data.clinics ?? []);
      setTotal(Number(data.pagination?.total ?? 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [klinikId, startDate, endDate, q, page, pageSize]);

  const fetchMultiClinic = useCallback(async () => {
    setMultiLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        days: String(multiDays),
        page: String(multiPage),
        pageSize: String(multiPageSize),
      });
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      if (q.trim()) params.set("q", q.trim());

      const res = await fetch(`/api/kunjungan/multi-clinic?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Gagal memuat data multi-klinik");
      setMultiPatients(data.patients ?? []);
      setMultiTotal(Number(data.pagination?.total ?? 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setMultiLoading(false);
    }
  }, [multiDays, multiPage, multiPageSize, startDate, endDate, q]);

  useEffect(() => {
    if (viewMode === "all") {
      fetchData();
    } else {
      fetchMultiClinic();
    }
  }, [viewMode, fetchData, fetchMultiClinic]);

  const openDetail = async (klinik: string, kunjungan: string) => {
    setModalOpen(true);
    setModalTab("detail");
    setDetailLoading(true);
    setDetailError(null);
    setDetail(null);
    try {
      const params = new URLSearchParams({
        klinikId: klinik,
        kunjunganId: kunjungan,
      });
      const res = await fetch(`/api/kunjungan/detail?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Gagal memuat detail kunjungan");
      setDetail(data.detail);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Daftar Kunjungan</h1>
          <p className="text-sm text-slate-500">
            Data pendaftaran &amp; kunjungan pasien aktif (gcrecord = 0) dari seluruh cabang klinik.
          </p>
        </div>
        <button
          onClick={() => (viewMode === "all" ? fetchData() : fetchMultiClinic())}
          disabled={viewMode === "all" ? loading : multiLoading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 self-start"
        >
          <RefreshCw
            className={`w-4 h-4 ${(viewMode === "all" ? loading : multiLoading) ? "animate-spin" : ""}`}
          />
          Refresh
        </button>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setViewMode("all")}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
            viewMode === "all"
              ? "bg-sky-600 text-white shadow-sm"
              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
          }`}
        >
          Semua Kunjungan
        </button>
        <button
          type="button"
          onClick={() => setViewMode("multi")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${
            viewMode === "multi"
              ? "bg-amber-600 text-white shadow-sm"
              : "bg-white border border-amber-200 text-amber-800 hover:bg-amber-50"
          }`}
        >
          <AlertTriangle className="w-4 h-4" />
          Pasien ≥ 2 Klinik (≤ {multiDays} Hari)
          {multiTotal > 0 && (
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                viewMode === "multi" ? "bg-white/20 text-white" : "bg-amber-100 text-amber-800"
              }`}
            >
              {multiTotal}
            </span>
          )}
        </button>
      </div>

      {/* Filters */}
      <section className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-end gap-4">
        {viewMode === "all" ? (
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
        ) : (
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Rentang Jarak Hari</label>
            <select
              value={multiDays}
              onChange={(e) => {
                setMultiDays(Number(e.target.value));
                setMultiPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value={3}>≤ 3 Hari</option>
              <option value={7}>≤ 7 Hari</option>
              <option value={14}>≤ 14 Hari</option>
              <option value={30}>≤ 30 Hari</option>
            </select>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Dari Tanggal</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
              setMultiPage(1);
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
              setMultiPage(1);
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
                setMultiPage(1);
              }}
              placeholder={
                viewMode === "all"
                  ? "No. Kunjungan, No. MR, Pasien, Dokter..."
                  : "Nama pasien, NIK, No. Peserta, atau kode klinik..."
              }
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
      {viewMode === "all" ? (
      <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left">Klinik</th>
                <th className="px-4 py-3 text-left">ID Kunjungan</th>
                <th className="px-4 py-3 text-left">Tanggal</th>
                <th className="px-4 py-3 text-left">Pasien (No. MR)</th>
                <th className="px-4 py-3 text-left">Usia</th>
                <th className="px-4 py-3 text-left">Poli</th>
                <th className="px-4 py-3 text-left">Dokter</th>
                <th className="px-4 py-3 text-left">Penjamin</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Memuat data kunjungan...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Tidak ada data kunjungan ditemukan.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={`${r.klinik_id}-${r.Kunjungan_ID}`} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <span className="inline-block px-2 py-0.5 rounded bg-sky-50 text-sky-700 font-mono text-xs font-medium">
                        {r.klinik_id}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-800">
                      {r.Kunjungan_ID}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {r.Tgl_Kunjungan}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{r.Nama_Pasien}</div>
                      <div className="text-xs font-mono text-slate-500">{r.No_MR}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {r.usia_tahun !== null && r.usia_tahun >= 0 ? (
                        <span title={r.Tgl_Lahir ? `Lahir: ${r.Tgl_Lahir}` : undefined}>
                          <strong>{r.usia_tahun}</strong> thn
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{r.nama_poli}</td>
                    <td className="px-4 py-3 text-slate-700">{r.nama_dokter}</td>
                    <td className="px-4 py-3 text-slate-600">{r.nama_penjamin}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openDetail(r.klinik_id, r.Kunjungan_ID)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-sky-50 text-sky-700 hover:bg-sky-100 transition"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Detail
                      </button>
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
      ) : (
        <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200/80 text-xs text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Menampilkan pasien yang terdeteksi berkunjung ke <strong>2 klinik atau lebih</strong> dengan jarak antar-kunjungan{" "}
              <strong>≤ {multiDays} hari</strong> (dicocokkan berdasarkan NIK, No. Peserta, atau Nama + Tgl Lahir).
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 text-left">Pasien &amp; Identitas</th>
                  <th className="px-4 py-3 text-left">Klinik Dikunjungi</th>
                  <th className="px-4 py-3 text-left">Jarak Terdekat</th>
                  <th className="px-4 py-3 text-left">Rincian Kunjungan (≤ {multiDays} Hari)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {multiLoading ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-slate-400">
                      Menganalisis kunjungan lintas klinik...
                    </td>
                  </tr>
                ) : multiPatients.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-slate-400">
                      Tidak ditemukan pasien yang berkunjung ke ≥ 2 klinik dalam rentang ≤ {multiDays} hari.
                    </td>
                  </tr>
                ) : (
                  multiPatients.map((p) => (
                    <tr key={p.patient_key} className="align-top hover:bg-slate-50/60">
                      <td className="px-4 py-3.5 min-w-[200px]">
                        <div className="font-semibold text-slate-900">{p.nama_pasien}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {p.usia_tahun !== null && p.usia_tahun >= 0 ? `${p.usia_tahun} thn` : "-"}
                          {p.tgl_lahir ? ` · Lahir ${p.tgl_lahir}` : ""}
                        </div>
                        {p.no_identitas && (
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                            NIK: {p.no_identitas}
                          </div>
                        )}
                        {p.no_peserta && (
                          <div className="text-[11px] font-mono text-slate-500">
                            Peserta: {p.no_peserta}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          {p.clinics.map((cid) => (
                            <span
                              key={cid}
                              className="px-2 py-0.5 rounded bg-sky-50 text-sky-700 font-mono text-xs font-semibold"
                            >
                              {cid}
                            </span>
                          ))}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1">
                          {p.clinic_count} klinik · {p.visit_count} kunjungan
                        </p>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold ${
                            p.min_gap_days === 0
                              ? "bg-red-50 text-red-700 border border-red-200"
                              : "bg-amber-50 text-amber-800 border border-amber-200"
                          }`}
                        >
                          {p.min_gap_days === 0 ? "Hari yang sama" : `${p.min_gap_days} hari`}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 min-w-[340px]">
                        <div className="space-y-1.5">
                          {p.visits.slice(0, 6).map((v) => (
                            <div
                              key={`${v.klinik_id}-${v.Kunjungan_ID}`}
                              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-mono font-semibold text-sky-700 mr-1.5">
                                  {v.klinik_id}
                                </span>
                                <span className="text-slate-600 font-mono">{v.Tgl_Kunjungan}</span>
                                <span className="text-slate-400 mx-1">·</span>
                                <span className="text-slate-700">Poli {v.nama_poli}</span>
                                <span className="text-slate-400 mx-1">·</span>
                                <span className="text-slate-600">{v.nama_dokter}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => openDetail(v.klinik_id, v.Kunjungan_ID)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-50 text-sky-700 hover:bg-sky-100 font-medium shrink-0"
                              >
                                <Eye className="w-3 h-3" />
                                Detail
                              </button>
                            </div>
                          ))}
                          {p.visits.length > 6 && (
                            <p className="text-[11px] text-slate-400 pl-1">
                              +{p.visits.length - 6} kunjungan lintas-klinik lainnya
                            </p>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            page={multiPage}
            pageSize={multiPageSize}
            total={multiTotal}
            onPageChange={setMultiPage}
            onPageSizeChange={(size) => {
              setMultiPageSize(size);
              setMultiPage(1);
            }}
          />
        </section>
      )}

      {/* Modal Detail Kunjungan */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Detail Kunjungan Pasien</h2>
                {detail && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    <span className="font-mono font-semibold text-sky-700">{detail.klinik_id}</span>{" "}
                    · {detail.nama_klinik} · ID{" "}
                    <span className="font-mono font-semibold">{detail.Kunjungan_ID}</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Tabs */}
            {detail && !detailLoading && !detailError && (
              <div className="px-6 pt-3 border-b border-slate-200 bg-slate-50/70 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalTab("detail")}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition -mb-px ${
                    modalTab === "detail"
                      ? "border-sky-600 text-sky-700 bg-white rounded-t-lg"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Detail Kunjungan Ini
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab("history")}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition -mb-px ${
                    modalTab === "history"
                      ? "border-sky-600 text-sky-700 bg-white rounded-t-lg"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  Riwayat Kunjungan Pasien ({detail.riwayat_kunjungan?.length ?? 0})
                </button>
              </div>
            )}

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {detailLoading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-3 text-sm text-slate-500">
                  <Loader2 className="w-6 h-6 text-sky-600 animate-spin" />
                  <span>Memuat detail pasien, wilayah, diagnosa, dan resep dokter...</span>
                </div>
              ) : detailError ? (
                <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {detailError}
                </div>
              ) : detail && modalTab === "history" ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500">
                    Menampilkan riwayat kunjungan <strong>{detail.Nama_Pasien}</strong> lintas seluruh cabang klinik (maks. 50 kunjungan terakhir). Klik <strong>Lihat</strong> untuk membuka detail diagnosa &amp; resep kunjungan tersebut.
                  </p>
                  <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-4 py-2.5 text-left">Klinik</th>
                            <th className="px-3 py-2.5 text-left">Tanggal</th>
                            <th className="px-3 py-2.5 text-left">ID Kunjungan</th>
                            <th className="px-3 py-2.5 text-left">Poli</th>
                            <th className="px-3 py-2.5 text-left">Dokter</th>
                            <th className="px-3 py-2.5 text-left">Penjamin</th>
                            <th className="px-4 py-2.5 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(detail.riwayat_kunjungan ?? []).length === 0 ? (
                            <tr>
                              <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                                Tidak ada riwayat kunjungan lain tercatat.
                              </td>
                            </tr>
                          ) : (
                            (detail.riwayat_kunjungan ?? []).map((h) => (
                              <tr
                                key={`${h.klinik_id}-${h.Kunjungan_ID}`}
                                className={h.is_current ? "bg-sky-50/70" : "hover:bg-slate-50"}
                              >
                                <td className="px-4 py-2.5">
                                  <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-700 font-mono font-semibold">
                                    {h.klinik_id}
                                  </span>
                                </td>
                                <td className="px-3 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                                  {h.Tgl_Kunjungan}
                                </td>
                                <td className="px-3 py-2.5 font-mono text-slate-600">
                                  {h.Kunjungan_ID}
                                </td>
                                <td className="px-3 py-2.5 text-slate-800">{h.nama_poli}</td>
                                <td className="px-3 py-2.5 text-slate-700">{h.nama_dokter}</td>
                                <td className="px-3 py-2.5 text-slate-600">{h.nama_penjamin}</td>
                                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                  {h.is_current ? (
                                    <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-semibold text-[11px]">
                                      Sedang dibuka
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => openDetail(h.klinik_id, h.Kunjungan_ID)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-50 text-sky-700 hover:bg-sky-100 font-medium"
                                    >
                                      <Eye className="w-3 h-3" />
                                      Lihat
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : detail ? (
                <>
                  {detail.liveSourceError && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                      <span>
                        Sebagian detail live dari SQL Server gagal dimuat ({detail.liveSourceError}). Menampilkan data dari MySQL pusat.
                      </span>
                    </div>
                  )}

                  {/* Grid Info Kunjungan & Pasien */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Identitas Pasien */}
                    <div className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/50">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 uppercase tracking-wide pb-1.5 border-b border-slate-200">
                        <User className="w-4 h-4 text-sky-600" />
                        Identitas Pasien
                      </div>
                      <dl className="grid grid-cols-3 gap-y-1.5 text-xs">
                        <dt className="text-slate-500">Nama Pasien</dt>
                        <dd className="col-span-2 font-semibold text-slate-900">{detail.Nama_Pasien}</dd>

                        <dt className="text-slate-500">No. MR</dt>
                        <dd className="col-span-2 font-mono text-slate-800">{detail.No_MR || "-"}</dd>

                        <dt className="text-slate-500">Tgl Lahir / Usia</dt>
                        <dd className="col-span-2 text-slate-800">
                          {detail.Tgl_Lahir ?? "-"}{" "}
                          <span className="font-semibold text-sky-700">({detail.usia})</span>
                        </dd>

                        <dt className="text-slate-500">Jenis Kelamin</dt>
                        <dd className="col-span-2 text-slate-800">{formatGender(detail.JK)}</dd>

                        <dt className="text-slate-500">No. Peserta</dt>
                        <dd className="col-span-2 font-mono text-slate-800">{detail.No_KPK || "-"}</dd>

                        <dt className="text-slate-500">No. Identitas</dt>
                        <dd className="col-span-2 font-mono text-slate-800">{detail.NoIdentitas || "-"}</dd>

                        <dt className="text-slate-500">No. Telepon</dt>
                        <dd className="col-span-2 font-mono text-slate-800">{detail.NoTelp || "-"}</dd>
                      </dl>
                    </div>

                    {/* Info Kunjungan & Alamat */}
                    <div className="space-y-4">
                      <div className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/50">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 uppercase tracking-wide pb-1.5 border-b border-slate-200">
                          <Stethoscope className="w-4 h-4 text-emerald-600" />
                          Data Kunjungan
                        </div>
                        <dl className="grid grid-cols-3 gap-y-1.5 text-xs">
                          <dt className="text-slate-500">Tanggal</dt>
                          <dd className="col-span-2 font-mono text-slate-800">{detail.Tgl_Kunjungan}</dd>

                          <dt className="text-slate-500">Poli / Unit</dt>
                          <dd className="col-span-2 font-medium text-slate-800">{detail.nama_poli}</dd>

                          <dt className="text-slate-500">Dokter</dt>
                          <dd className="col-span-2 font-medium text-slate-800">{detail.nama_dokter}</dd>

                          <dt className="text-slate-500">Penjamin</dt>
                          <dd className="col-span-2 text-slate-800">{detail.nama_penjamin}</dd>

                          <dt className="text-slate-500">No. Antrian</dt>
                          <dd className="col-span-2 text-slate-800">{detail.NoAntrian ?? "-"}</dd>
                        </dl>
                      </div>

                      <div className="rounded-xl border border-slate-200 p-4 space-y-1.5 bg-slate-50/50">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 uppercase tracking-wide pb-1.5 border-b border-slate-200">
                          <MapPin className="w-4 h-4 text-amber-600" />
                          Alamat &amp; Wilayah
                        </div>
                        <p className="text-xs text-slate-800">{detail.Alamat || "-"}</p>
                        <p className="text-xs text-slate-500">{formatWilayah(detail)}</p>
                      </div>
                    </div>
                  </div>

                  {/* Diagnosa Dokter */}
                  <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-xs font-semibold text-slate-700 uppercase tracking-wide">
                      <FileText className="w-4 h-4 text-violet-600" />
                      Diagnosa Dokter ({detail.diagnosa.length})
                    </div>
                    <div className="p-4 space-y-3">
                      {detail.diagnosa.length === 0 ? (
                        <p className="text-xs text-slate-400">Tidak ada data diagnosa ICD tercatat.</p>
                      ) : (
                        <ul className="divide-y divide-slate-100">
                          {detail.diagnosa.map((dg, idx) => (
                            <li key={idx} className="py-2 first:pt-0 last:pb-0 flex items-start gap-2.5 text-xs">
                              <span className="px-2 py-0.5 rounded bg-violet-50 text-violet-700 font-mono font-semibold shrink-0">
                                {dg.kode_icd || "-"}
                              </span>
                              <div>
                                <p className="font-medium text-slate-800">{dg.nama_diagnosa}</p>
                                {dg.keterangan && dg.keterangan !== dg.nama_diagnosa && (
                                  <p className="text-slate-500 mt-0.5">{dg.keterangan}</p>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}

                      {(detail.MR_S || detail.MR_O || detail.MR_A || detail.MR_P) && (
                        <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          {detail.MR_S && (
                            <div className="bg-slate-50 rounded-lg p-2.5">
                              <span className="font-semibold text-slate-600">S (Subjektif): </span>
                              <span className="text-slate-800">{detail.MR_S}</span>
                            </div>
                          )}
                          {detail.MR_O && (
                            <div className="bg-slate-50 rounded-lg p-2.5">
                              <span className="font-semibold text-slate-600">O (Objektif): </span>
                              <span className="text-slate-800">{detail.MR_O}</span>
                            </div>
                          )}
                          {detail.MR_A && (
                            <div className="bg-slate-50 rounded-lg p-2.5">
                              <span className="font-semibold text-slate-600">A (Asesmen): </span>
                              <span className="text-slate-800">{detail.MR_A}</span>
                            </div>
                          )}
                          {detail.MR_P && (
                            <div className="bg-slate-50 rounded-lg p-2.5">
                              <span className="font-semibold text-slate-600">P (Plan): </span>
                              <span className="text-slate-800">{detail.MR_P}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Resep Obat */}
                  <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 uppercase tracking-wide">
                        <Pill className="w-4 h-4 text-emerald-600" />
                        Resep Obat Dokter ({detail.resep.length} item)
                      </div>
                      {detail.resep[0]?.no_resep && (
                        <span className="text-[11px] font-mono text-slate-500">
                          {detail.resep[0].sumber} · {detail.resep[0].no_resep}
                        </span>
                      )}
                    </div>

                    {detail.resep.length === 0 ? (
                      <div className="p-4 text-xs text-slate-400">
                        Tidak ada resep obat yang diberikan pada kunjungan ini.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-200">
                            <tr>
                              <th className="px-4 py-2.5 text-left">Nama Obat</th>
                              <th className="px-3 py-2.5 text-right">Qty</th>
                              <th className="px-3 py-2.5 text-left">Aturan Pakai (Signa)</th>
                              <th className="px-3 py-2.5 text-left">Keterangan</th>
                              <th className="px-4 py-2.5 text-right">Subtotal</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {detail.resep.map((item, idx) => (
                              <tr key={`${item.no_resep}-${idx}`}>
                                <td className="px-4 py-2.5 font-medium text-slate-800">
                                  {item.nama_obat}
                                </td>
                                <td className="px-3 py-2.5 text-right whitespace-nowrap text-slate-700">
                                  {item.qty} {item.satuan}
                                </td>
                                <td className="px-3 py-2.5 text-slate-700">{item.signa || "-"}</td>
                                <td className="px-3 py-2.5 text-slate-500">{item.keterangan || "-"}</td>
                                <td className="px-4 py-2.5 text-right font-mono text-slate-800 whitespace-nowrap">
                                  {formatRupiah(item.subtotal)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
