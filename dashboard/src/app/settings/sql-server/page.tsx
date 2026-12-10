"use client";

import React, { useCallback, useEffect, useState } from "react";
import Pagination from "@/components/Pagination";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Pencil,
  PlugZap,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";

interface ClinicServer {
  klinik_id: string;
  nama_klinik: string;
  host: string;
  port: number;
  db_name: string;
  username: string;
  use_ssl: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

interface ConnectionCheckResult {
  status: "checking" | "connected" | "failed";
  latencyMs?: number;
  serverName?: string;
  dbName?: string;
  error?: string;
  checkedAt?: string;
}

interface FormState {
  klinik_id: string;
  nama_klinik: string;
  host: string;
  port: string;
  db_name: string;
  username: string;
  password: string;
  use_ssl: boolean;
  is_active: boolean;
}

const EMPTY_FORM: FormState = {
  klinik_id: "",
  nama_klinik: "",
  host: "",
  port: "1433",
  db_name: "DB_KLINIK_PHC",
  username: "sync_reader",
  password: "",
  use_ssl: true,
  is_active: true,
};

export default function SqlServerSettingsPage() {
  const [clinics, setClinics] = useState<ClinicServer[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [checkingAll, setCheckingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [connMap, setConnMap] = useState<Record<string, ConnectionCheckResult>>({});

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formTest, setFormTest] = useState<ConnectionCheckResult | null>(null);

  const fetchClinics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/clinics", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Gagal memuat server klinik");
      setClinics(data.clinics ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, []);

  const applyHealthItems = useCallback(
    (items: Record<string, { status: "checking" | "connected" | "failed"; latencyMs?: number; serverName?: string; dbName?: string; error?: string; checkedAt?: string }> | undefined) => {
      if (!items) return;
      const mapped: Record<string, ConnectionCheckResult> = {};
      for (const [id, info] of Object.entries(items)) {
        mapped[id] = {
          status: info.status,
          latencyMs: info.latencyMs,
          serverName: info.serverName,
          dbName: info.dbName,
          error: info.error,
          checkedAt: info.checkedAt,
        };
      }
      setConnMap(mapped);
    },
    []
  );

  useEffect(() => {
    fetchClinics();

    // Ambil hasil auto-check koneksi yang berjalan saat buka web
    fetch("/api/clinics/health", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        applyHealthItems(data?.items);
        if (data?.checking) setCheckingAll(true);
      })
      .catch(() => {});

    const onHealthUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (detail?.items) {
        applyHealthItems(detail.items);
        setCheckingAll(Boolean(detail.checking));
      }
    };
    window.addEventListener("phc-health-updated", onHealthUpdated);
    return () => window.removeEventListener("phc-health-updated", onHealthUpdated);
  }, [fetchClinics, applyHealthItems]);

  const testClinicConnection = useCallback(async (klinikId: string) => {
    setConnMap((prev) => ({ ...prev, [klinikId]: { status: "checking" } }));
    try {
      const res = await fetch("/api/clinics/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ klinik_id: klinikId }),
      });
      const data = await res.json();
      if (data.connected) {
        setConnMap((prev) => ({
          ...prev,
          [klinikId]: {
            status: "connected",
            latencyMs: data.latencyMs,
            serverName: data.serverName,
            dbName: data.dbName,
            checkedAt: data.checkedAt,
          },
        }));
      } else {
        setConnMap((prev) => ({
          ...prev,
          [klinikId]: {
            status: "failed",
            latencyMs: data.latencyMs,
            error: data.error || "Gagal terhubung ke SQL Server",
            checkedAt: data.checkedAt,
          },
        }));
      }
    } catch (err) {
      setConnMap((prev) => ({
        ...prev,
        [klinikId]: {
          status: "failed",
          error: err instanceof Error ? err.message : "Gagal memeriksa koneksi",
        },
      }));
    }
  }, []);

  const handleCheckAll = async () => {
    if (clinics.length === 0) return;
    setCheckingAll(true);
    const pending: Record<string, ConnectionCheckResult> = {};
    for (const c of clinics) pending[c.klinik_id] = { status: "checking" };
    setConnMap(pending);
    try {
      const res = await fetch("/api/clinics/health", { method: "POST" });
      const data = await res.json();
      applyHealthItems(data?.items);
      window.dispatchEvent(new CustomEvent("phc-health-updated", { detail: data }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memeriksa koneksi");
    } finally {
      setCheckingAll(false);
    }
  };

  const handleTestFormConnection = async () => {
    setFormTest({ status: "checking" });
    try {
      const res = await fetch("/api/clinics/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          original_klinik_id: editingId ?? undefined,
          host: form.host,
          port: Number(form.port) || 1433,
          db_name: form.db_name,
          username: form.username,
          password: form.password,
          use_ssl: form.use_ssl,
        }),
      });
      const data = await res.json();
      if (data.connected) {
        setFormTest({
          status: "connected",
          latencyMs: data.latencyMs,
          serverName: data.serverName,
          dbName: data.dbName,
          checkedAt: data.checkedAt,
        });
      } else {
        setFormTest({
          status: "failed",
          latencyMs: data.latencyMs,
          error: data.error || "Koneksi gagal",
          checkedAt: data.checkedAt,
        });
      }
    } catch (err) {
      setFormTest({
        status: "failed",
        error: err instanceof Error ? err.message : "Koneksi gagal",
      });
    }
  };

  const openAddForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormTest(null);
    setSuccessMsg(null);
    setError(null);
    setShowForm(true);
  };

  const openEditForm = (c: ClinicServer) => {
    setEditingId(c.klinik_id);
    setForm({
      klinik_id: c.klinik_id,
      nama_klinik: c.nama_klinik,
      host: c.host,
      port: String(c.port),
      db_name: c.db_name,
      username: c.username,
      password: "",
      use_ssl: Boolean(c.use_ssl),
      is_active: Boolean(c.is_active),
    });
    setFormTest(null);
    setSuccessMsg(null);
    setError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const method = editingId ? "PUT" : "POST";
      const res = await fetch("/api/clinics", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          original_klinik_id: editingId ?? form.klinik_id,
          port: Number(form.port) || 1433,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Gagal menyimpan konfigurasi");
      setSuccessMsg(data.message);
      setShowForm(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      setFormTest(null);
      await fetchClinics();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (c: ClinicServer) => {
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/clinics", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          klinik_id: c.klinik_id,
          original_klinik_id: c.klinik_id,
          nama_klinik: c.nama_klinik,
          host: c.host,
          port: c.port,
          db_name: c.db_name,
          username: c.username,
          password: "",
          use_ssl: Boolean(c.use_ssl),
          is_active: !c.is_active,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error);
      setSuccessMsg(
        `Cabang ${c.klinik_id} sekarang ${!c.is_active ? "AKTIF" : "NONAKTIF"} untuk sinkronisasi.`
      );
      await fetchClinics();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah status");
    }
  };

  const handleDelete = async (klinikId: string) => {
    if (
      !window.confirm(
        `Hapus konfigurasi server ${klinikId} dari sync_clinics? (Data klinis yang sudah tersinkron tetap aman di MySQL pusat.)`
      )
    ) {
      return;
    }
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/clinics?klinikId=${encodeURIComponent(klinikId)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error);
      setSuccessMsg(data.message);
      await fetchClinics();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Setting SQL Server Cabang Klinik
          </h1>
          <p className="text-sm text-slate-500">
            Kelola daftar server SQL Server tiap cabang klinik dan uji koneksinya secara langsung.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            onClick={handleCheckAll}
            disabled={checkingAll || clinics.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-sm font-medium text-emerald-800 disabled:opacity-50"
          >
            {checkingAll ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <PlugZap className="w-4 h-4" />
            )}
            Cek Semua Koneksi
          </button>
          <button
            onClick={fetchClinics}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={openAddForm}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Tambah Server Klinik
          </button>
        </div>
      </div>

      {/* Info Box */}
      <div className="rounded-xl bg-sky-50 border border-sky-200 p-4 text-xs text-sky-900 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold">Sinkronisasi Otomatis Tanpa Restart</p>
          <p className="text-sky-800">
            Setiap perubahan di halaman ini langsung tersimpan ke tabel{" "}
            <code className="font-mono bg-sky-100 px-1 rounded">sync_clinics</code> di MySQL pusat.
            Gunakan tombol <strong>Cek Koneksi</strong> untuk memastikan server SQL Server cabang dapat
            dijangkau dan login berhasil sebelum sinkronisasi berjalan.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {successMsg}
        </div>
      )}

      {/* Form Tambah / Edit */}
      {showForm && (
        <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              {editingId ? `Edit Server Klinik: ${editingId}` : "Tambah Server SQL Server Klinik Baru"}
            </h2>
            <button
              onClick={() => setShowForm(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Kode Klinik (klinik_id) *
              </label>
              <input
                type="text"
                required
                value={form.klinik_id}
                onChange={(e) => setForm({ ...form, klinik_id: e.target.value.toUpperCase() })}
                placeholder="Contoh: KLN-BDG"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Nama Klinik *
              </label>
              <input
                type="text"
                required
                value={form.nama_klinik}
                onChange={(e) => setForm({ ...form, nama_klinik: e.target.value })}
                placeholder="Contoh: Klinik PHC Bandung"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Host / IP SQL Server *
              </label>
              <input
                type="text"
                required
                value={form.host}
                onChange={(e) => setForm({ ...form, host: e.target.value })}
                placeholder="Contoh: 192.168.10.11 atau sql-cabang.local"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Port SQL Server *
              </label>
              <input
                type="number"
                required
                value={form.port}
                onChange={(e) => setForm({ ...form, port: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Nama Database *
              </label>
              <input
                type="text"
                required
                value={form.db_name}
                onChange={(e) => setForm({ ...form, db_name: e.target.value })}
                placeholder="DB_KLINIK_PHC"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Username SQL Server *
              </label>
              <input
                type="text"
                required
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                placeholder="sync_reader"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Password SQL Server{" "}
                {editingId ? "(kosongkan jika tidak ingin mengubah password)" : "*"}
              </label>
              <input
                type="password"
                required={!editingId}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={
                  editingId
                    ? "•••••••• (biarkan kosong untuk mempertahankan)"
                    : "Masukkan password SQL Server"
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex items-center gap-6 md:col-span-2 pt-1">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.use_ssl}
                  onChange={(e) => setForm({ ...form, use_ssl: e.target.checked })}
                  className="rounded border-slate-300 text-sky-600"
                />
                Enkripsi SSL/TLS (Encrypt=yes)
              </label>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="rounded border-slate-300 text-sky-600"
                />
                Aktifkan Sinkronisasi (is_active)
              </label>
            </div>

            {/* Hasil Test Koneksi di Form */}
            {formTest && (
              <div
                className={`md:col-span-2 rounded-lg p-3 text-sm flex items-start gap-2.5 border ${
                  formTest.status === "connected"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : formTest.status === "failed"
                    ? "bg-red-50 border-red-200 text-red-800"
                    : "bg-slate-50 border-slate-200 text-slate-700"
                }`}
              >
                {formTest.status === "checking" && (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mt-0.5 shrink-0" />
                    <span>Sedang menguji koneksi ke {form.host}:{form.port}...</span>
                  </>
                )}
                {formTest.status === "connected" && (
                  <>
                    <Wifi className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold">
                        Server Terhubung! ({formTest.latencyMs} ms)
                      </p>
                      <p className="text-xs text-emerald-700 mt-0.5">
                        SQL Server: {formTest.serverName} · Database: {formTest.dbName}
                      </p>
                    </div>
                  </>
                )}
                {formTest.status === "failed" && (
                  <>
                    <WifiOff className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold">Koneksi Gagal</p>
                      <p className="text-xs text-red-700 mt-0.5 break-all">{formTest.error}</p>
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={handleTestFormConnection}
                disabled={formTest?.status === "checking" || !form.host || !form.db_name}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-sm font-medium text-emerald-800 disabled:opacity-50"
              >
                {formTest?.status === "checking" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <PlugZap className="w-4 h-4" />
                )}
                Cek Koneksi
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium disabled:opacity-50"
                >
                  {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Simpan Server Klinik"}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* Server List Table */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left">Klinik</th>
                <th className="px-4 py-3 text-left">SQL Server Host &amp; Port</th>
                <th className="px-4 py-3 text-left">Database &amp; User</th>
                <th className="px-4 py-3 text-left">Status Koneksi</th>
                <th className="px-4 py-3 text-center">SSL</th>
                <th className="px-4 py-3 text-center">Status Sync</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Memuat daftar server klinik...
                  </td>
                </tr>
              ) : clinics.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Belum ada server klinik terdaftar. Klik &quot;Tambah Server Klinik&quot; untuk memulai.
                  </td>
                </tr>
              ) : (
                clinics.slice((page - 1) * pageSize, page * pageSize).map((c) => {
                  const conn = connMap[c.klinik_id];
                  return (
                    <tr key={c.klinik_id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Server className="w-4 h-4 text-slate-400 shrink-0" />
                          <div>
                            <div className="font-mono text-xs font-bold text-slate-900">
                              {c.klinik_id}
                            </div>
                            <div className="text-xs text-slate-500">{c.nama_klinik}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {c.host}:{c.port}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs text-slate-800">{c.db_name}</div>
                        <div className="text-xs text-slate-500">user: {c.username}</div>
                      </td>
                      <td className="px-4 py-3">
                        {!conn ? (
                          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                            <span className="w-2 h-2 rounded-full bg-slate-300" />
                            Belum dicek
                          </span>
                        ) : conn.status === "checking" ? (
                          <span className="inline-flex items-center gap-1.5 text-xs text-sky-600">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Mengecek...
                          </span>
                        ) : conn.status === "connected" ? (
                          <div>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                              Terhubung · {conn.latencyMs} ms
                            </span>
                            {conn.serverName && (
                              <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                                {conn.serverName}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
                              <WifiOff className="w-3 h-3" />
                              Gagal Terhubung
                            </span>
                            {conn.error && (
                              <div
                                className="text-[11px] text-red-600 mt-0.5 max-w-[220px] truncate"
                                title={conn.error}
                              >
                                {conn.error}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {c.use_ssl ? (
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-sky-50 text-sky-700">
                            TLS
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500">
                            Off
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => handleToggleActive(c)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium transition ${
                            c.is_active
                              ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                          }`}
                          title="Klik untuk mengaktifkan / menonaktifkan"
                        >
                          {c.is_active ? "Aktif" : "Nonaktif"}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => testClinicConnection(c.klinik_id)}
                            disabled={conn?.status === "checking"}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                            title="Cek Koneksi SQL Server"
                          >
                            {conn?.status === "checking" ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <PlugZap className="w-3.5 h-3.5" />
                            )}
                            Cek
                          </button>
                          <button
                            onClick={() => openEditForm(c)}
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-sky-700"
                            title="Edit"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(c.klinik_id)}
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-600"
                            title="Hapus"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          pageSize={pageSize}
          total={clinics.length}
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
