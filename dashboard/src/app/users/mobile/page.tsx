"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Pencil,
  RefreshCw,
  Search,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import Pagination from "@/components/Pagination";

interface LinkedRecord {
  klinik_id: string;
  nama_klinik: string;
  No_MR: string;
}

interface MobileUserRow {
  id: number;
  email: string;
  full_name: string;
  phone: string | null;
  identifier: string;
  is_verified: number;
  linked_records: LinkedRecord[];
  last_login_at: string | null;
  created_at: string;
}

interface EditFormState {
  id: number;
  email: string;
  full_name: string;
  phone: string;
  identifier: string;
  password: string;
  is_verified: boolean;
}

export default function MobileUsersPage() {
  const [users, setUsers] = useState<MobileUserRow[]>([]);
  const [q, setQ] = useState("");
  const [verified, setVerified] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [editForm, setEditForm] = useState<EditFormState | null>(null);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        verified,
        page: String(page),
        pageSize: String(pageSize),
      });
      if (q.trim()) params.set("q", q.trim());

      const res = await fetch(`/api/mobile-users?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Gagal memuat user mobile");
      setUsers(data.users ?? []);
      setTotal(Number(data.pagination?.total ?? 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [q, verified, page, pageSize]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const openEdit = (u: MobileUserRow) => {
    setError(null);
    setSuccessMsg(null);
    setEditForm({
      id: u.id,
      email: u.email,
      full_name: u.full_name,
      phone: u.phone ?? "",
      identifier: u.identifier,
      password: "",
      is_verified: Boolean(u.is_verified),
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editForm) return;
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/mobile-users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Gagal menyimpan perubahan");
      setSuccessMsg(data.message);
      setEditForm(null);
      await fetchUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleVerified = async (u: MobileUserRow) => {
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/mobile-users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: u.id,
          full_name: u.full_name,
          phone: u.phone ?? "",
          identifier: u.identifier,
          password: "",
          is_verified: !u.is_verified,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error);
      setSuccessMsg(
        `Status verifikasi '${u.email}' diubah menjadi ${!u.is_verified ? "Terverifikasi" : "Belum Verifikasi"}.`
      );
      await fetchUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah status");
    }
  };

  const handleDelete = async (u: MobileUserRow) => {
    if (!window.confirm(`Hapus akun user mobile '${u.full_name}' (${u.email})?`)) return;
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/mobile-users?id=${u.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error);
      setSuccessMsg(data.message);
      await fetchUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus user");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">User Mobile (PWA)</h1>
          <p className="text-sm text-slate-500">
            Daftar akun pasien yang terdaftar di aplikasi Mobile PWA PHC Care beserta status verifikasi &amp; tautan RME.
          </p>
        </div>
        <button
          onClick={fetchUsers}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 self-start"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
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

      {/* Form Edit User Mobile */}
      {editForm && (
        <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Edit User Mobile: {editForm.email}
            </h2>
            <button
              onClick={() => setEditForm(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Nama Lengkap *</label>
              <input
                type="text"
                required
                value={editForm.full_name}
                onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">No. HP</label>
              <input
                type="text"
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                No. Peserta / NIK *
              </label>
              <input
                type="text"
                required
                value={editForm.identifier}
                onChange={(e) => setEditForm({ ...editForm, identifier: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Reset Password (kosongkan jika tidak diubah)
              </label>
              <input
                type="password"
                value={editForm.password}
                onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                placeholder="•••••••• (opsional, min 6 karakter)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="md:col-span-2 pt-1">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editForm.is_verified}
                  onChange={(e) => setEditForm({ ...editForm, is_verified: e.target.checked })}
                  className="rounded border-slate-300 text-sky-600"
                />
                Email Terverifikasi (dapat langsung login)
              </label>
            </div>

            <div className="md:col-span-2 flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditForm(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Filter & Search */}
      <section className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-end gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Status Verifikasi</label>
          <select
            value={verified}
            onChange={(e) => {
              setVerified(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="ALL">Semua Status</option>
            <option value="VERIFIED">Terverifikasi</option>
            <option value="UNVERIFIED">Belum Verifikasi</option>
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
              placeholder="Nama, email, No. HP, atau No. Peserta / NIK..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
            />
          </div>
        </div>
      </section>

      {/* Table */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left">Pasien / Email</th>
                <th className="px-4 py-3 text-left">No. Peserta / NIK</th>
                <th className="px-4 py-3 text-left">No. HP</th>
                <th className="px-4 py-3 text-left">Tautan RME Klinik</th>
                <th className="px-4 py-3 text-center">Verifikasi</th>
                <th className="px-4 py-3 text-left">Login Terakhir</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Memuat daftar user mobile...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    <Smartphone className="w-6 h-6 mx-auto mb-2 text-slate-300" />
                    Belum ada pasien yang mendaftar di aplikasi Mobile PWA.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{u.full_name}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{u.identifier}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{u.phone || "-"}</td>
                    <td className="px-4 py-3">
                      {u.linked_records.length === 0 ? (
                        <span className="text-xs text-slate-400">Belum tertaut</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {u.linked_records.map((r) => (
                            <span
                              key={`${r.klinik_id}-${r.No_MR}`}
                              className="inline-block px-2 py-0.5 rounded bg-sky-50 text-sky-700 font-mono text-[11px] font-medium"
                              title={r.nama_klinik}
                            >
                              {r.klinik_id} · MR {r.No_MR}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => handleToggleVerified(u)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium transition ${
                          u.is_verified
                            ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "bg-amber-50 text-amber-700 hover:bg-amber-100"
                        }`}
                        title="Klik untuk ubah status verifikasi"
                      >
                        {u.is_verified ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Terverifikasi
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            Belum OTP
                          </>
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                      {u.last_login_at ?? "Belum login"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => openEdit(u)}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-sky-700"
                          title="Edit User Mobile"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(u)}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-600"
                          title="Hapus User Mobile"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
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
