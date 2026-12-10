"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Download,
  LogOut,
  MapPin,
  Phone,
  ShieldCheck,
  UserRound,
} from "lucide-react";

interface ProfileData {
  nama_pasien: string;
  tgl_lahir: string | null;
  usia: string;
  jk: number | null;
  no_peserta: string | null;
  no_identitas: string | null;
  no_telp: string | null;
  alamat: string | null;
  kode_pos: string | null;
  kelurahan: string | null;
  kecamatan: string | null;
  kota: string | null;
  provinsi: string | null;
  nama_penjamin: string;
  records: { klinik_id: string; nama_klinik: string; No_MR: string }[];
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

export default function ProfilPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    fetch("/api/patient/overview", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.profile) setProfile(d.profile);
      })
      .catch(() => {});

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  };

  const handleLogout = async () => {
    await fetch("/api/patient/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
    router.refresh();
  };

  const wilayah = profile
    ? [
        profile.kelurahan ? `Kel. ${profile.kelurahan}` : null,
        profile.kecamatan ? `Kec. ${profile.kecamatan}` : null,
        profile.kota,
        profile.provinsi,
        profile.kode_pos,
      ]
        .filter(Boolean)
        .join(", ")
    : "";

  const year = new Date().getFullYear();

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <header>
        <h1 className="text-xl font-bold text-[#182224] tracking-tight">Profil Pasien</h1>
        <p className="text-xs text-[#6c7d7f] mt-0.5">
          Informasi identitas dan rekam medis yang terdaftar di klinik PHC.
        </p>
      </header>

      {/* Identitas */}
      <section className="bg-white rounded-2xl border border-[#e5eae8] p-4 space-y-3">
        <div className="flex items-center gap-3 pb-3 border-b border-[#edf1f0]">
          <div className="w-11 h-11 rounded-full bg-[#eaf4f3] text-[#0d6e6e] flex items-center justify-center shrink-0">
            <UserRound className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#182224] truncate">
              {profile?.nama_pasien ?? "Memuat..."}
            </p>
            <p className="text-xs text-[#6c7d7f]">
              {profile?.jk === 12 || profile?.jk === 1
                ? "Laki-laki"
                : profile?.jk === 13 || profile?.jk === 2
                ? "Perempuan"
                : "-"}{" "}
              · {profile?.usia ?? "-"}
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-y-2.5 text-xs">
          <dt className="text-[#78888a]">No. Peserta</dt>
          <dd className="col-span-2 font-mono font-semibold text-[#182224]">
            {profile?.no_peserta || "-"}
          </dd>

          <dt className="text-[#78888a]">No. Identitas</dt>
          <dd className="col-span-2 font-mono text-[#182224]">{profile?.no_identitas || "-"}</dd>

          <dt className="text-[#78888a]">Tanggal Lahir</dt>
          <dd className="col-span-2 text-[#182224]">{profile?.tgl_lahir || "-"}</dd>

          <dt className="text-[#78888a]">Penjamin</dt>
          <dd className="col-span-2 text-[#182224] font-medium">
            {profile?.nama_penjamin || "Umum"}
          </dd>

          <dt className="text-[#78888a] flex items-center gap-1">
            <Phone className="w-3 h-3" /> Telepon
          </dt>
          <dd className="col-span-2 font-mono text-[#182224]">{profile?.no_telp || "-"}</dd>
        </dl>
      </section>

      {/* Alamat */}
      <section className="bg-white rounded-2xl border border-[#e5eae8] p-4 space-y-1.5">
        <p className="text-xs font-bold text-[#182224] flex items-center gap-1.5">
          <MapPin className="w-4 h-4 text-[#0d6e6e]" />
          Alamat Domisili
        </p>
        <p className="text-xs text-[#314143] leading-relaxed">{profile?.alamat || "-"}</p>
        {wilayah && <p className="text-[11.5px] text-[#6d7d7f]">{wilayah}</p>}
      </section>

      {/* Klinik Terdaftar */}
      <section className="bg-white rounded-2xl border border-[#e5eae8] p-4 space-y-2.5">
        <p className="text-xs font-bold text-[#182224] flex items-center gap-1.5">
          <Building2 className="w-4 h-4 text-[#0d6e6e]" />
          No. Rekam Medis per Klinik
        </p>
        <div className="divide-y divide-[#edf1f0]">
          {(profile?.records ?? []).map((r) => (
            <div
              key={`${r.klinik_id}-${r.No_MR}`}
              className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs"
            >
              <span className="text-[#314143] font-medium truncate">{r.nama_klinik}</span>
              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#f2f5f4] text-[#0d6e6e] font-semibold shrink-0">
                MR {r.No_MR}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Install PWA Button (muncul jika browser mendukung install prompt) */}
      {installPrompt && (
        <button
          type="button"
          onClick={handleInstall}
          className="w-full rounded-2xl bg-[#eaf4f3] border border-[#c3e2de] text-[#0d6e6e] py-3.5 px-4 text-xs font-bold inline-flex items-center justify-center gap-2"
        >
          <Download className="w-4 h-4" />
          Pasang PHC Care ke Layar Utama
        </button>
      )}

      {/* Logout */}
      <button
        type="button"
        onClick={handleLogout}
        className="w-full rounded-2xl bg-white border border-[#f2d6d4] text-[#b42318] hover:bg-[#fef3f2] py-3.5 px-4 text-xs font-bold inline-flex items-center justify-center gap-2 transition"
      >
        <LogOut className="w-4 h-4" />
        Keluar dari Akun
      </button>

      <div className="pt-2 text-center space-y-1">
        <p className="text-[11px] text-[#7a8a8c] inline-flex items-center gap-1 justify-center">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0d6e6e]" />
          PHC Care PWA
        </p>
        <p className="text-[11px] text-[#8d9d9f]">
          © {year} Copyrights by PT Doctor PHC Indonesia
        </p>
      </div>
    </div>
  );
}
