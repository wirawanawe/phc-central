"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Calendar,
  Check,
  ChevronRight,
  Copy,
  RefreshCw,
  Stethoscope,
} from "lucide-react";
import VisitDetailSheet from "@/components/VisitDetailSheet";

interface VisitRow {
  klinik_id: string;
  nama_klinik: string;
  Kunjungan_ID: string;
  Tgl_Kunjungan: string;
  nama_poli: string;
  nama_dokter: string;
  nama_penjamin: string;
}

interface OverviewPayload {
  profile: {
    nama_pasien: string;
    tgl_lahir: string | null;
    usia: string;
    usia_tahun: number | null;
    jk: number | null;
    no_peserta: string | null;
    no_identitas: string | null;
    nama_penjamin: string;
    records: { klinik_id: string; nama_klinik: string; No_MR: string }[];
  };
  stats: {
    totalKunjungan: number;
    totalKlinik: number;
    kunjunganTerakhir: string | null;
  };
  recentVisits: VisitRow[];
}

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 11) return "Selamat pagi";
  if (h < 15) return "Selamat siang";
  if (h < 18) return "Selamat sore";
  return "Selamat malam";
}

function formatSalutation(
  full: string,
  usiaTahun: number | null | undefined,
  jk: number | null | undefined
): string {
  const clean = full.trim();
  if (!clean) return "Pasien";
  const first = clean.split(/\s+/)[0];
  const name = first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();

  const isMale = jk === 12 || jk === 1;
  const isFemale = jk === 13 || jk === 2;

  if (usiaTahun !== null && usiaTahun !== undefined && usiaTahun >= 0) {
    if (usiaTahun < 13) return `Adik ${name}`;
    if (usiaTahun <= 25) return `Kak ${name}`;
    if (isMale) return `Bapak ${name}`;
    if (isFemale) return `Ibu ${name}`;
    return `Bapak/Ibu ${name}`;
  }
  if (isMale) return `Bapak ${name}`;
  if (isFemale) return `Ibu ${name}`;
  return name;
}

export default function HomePage() {
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [selectedVisit, setSelectedVisit] = useState<{
    klinikId: string;
    kunjunganId: string;
  } | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/patient/overview", { cache: "no-store" });
      if (!res.ok) return;
      const body = await res.json();
      setData(body);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const copyCardNo = async () => {
    const val = data?.profile.no_peserta || data?.profile.no_identitas;
    if (!val) return;
    await navigator.clipboard.writeText(val).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="px-5 pt-6 pb-4 space-y-6">
      {/* Top Bar */}
      <header className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-[#6c7d7f]">{getGreeting()},</p>
          <h1 className="text-xl font-bold text-[#182224] tracking-tight">
            {data
              ? formatSalutation(
                  data.profile.nama_pasien,
                  data.profile.usia_tahun,
                  data.profile.jk
                )
              : "..."}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="w-9 h-9 rounded-full bg-white border border-[#e3e9e7] flex items-center justify-center text-[#4b5b5d] active:scale-95 transition"
            aria-label="Muat ulang"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <img src="/logoPHC.png" alt="Logo PHC" className="w-9 h-9 object-contain" />
        </div>
      </header>

      {/* Kartu Kepesertaan Digital PHC */}
      <section className="phc-card-surface rounded-[22px] p-5 text-white shadow-[0_10px_28px_rgba(11,93,94,0.22)] space-y-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[10.5px] uppercase tracking-[0.14em] text-[#bfe3df] font-semibold">
              Kartu Pasien PHC
            </p>
            <p className="text-base font-bold mt-1 leading-snug">
              {data?.profile.nama_pasien ?? "Memuat data..."}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-sm text-[11px] font-medium text-white shrink-0">
            {data?.profile.nama_penjamin ?? "Peserta"}
          </span>
        </div>

        <div className="space-y-1">
          <p className="text-[10px] uppercase tracking-wider text-[#bfe3df]">
            {data?.profile.no_peserta ? "No. Peserta" : "No. Identitas (NIK)"}
          </p>
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-[17px] tracking-wider font-semibold">
              {data?.profile.no_peserta || data?.profile.no_identitas || "—"}
            </p>
            {(data?.profile.no_peserta || data?.profile.no_identitas) && (
              <button
                type="button"
                onClick={copyCardNo}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-medium transition"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Tersalin" : "Salin"}
              </button>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-white/15 flex items-center justify-between text-[11px] text-[#d3ece9]">
          <span>Usia: {data?.profile.usia ?? "-"}</span>
          <span className="font-mono">
            MR: {data?.profile.records[0]?.No_MR ?? "-"}
          </span>
        </div>
      </section>

      {/* Ringkasan 2 Kolom */}
      <section className="grid grid-cols-2 gap-3">
        <div className="bg-white rounded-2xl border border-[#e5eae8] p-4">
          <p className="text-[11px] font-medium text-[#708082]">Total Kunjungan</p>
          <p className="text-2xl font-bold text-[#182224] mt-1">
            {data?.stats.totalKunjungan ?? 0}
          </p>
          <p className="text-[11px] text-[#8a9a9c] mt-0.5">Tercatat di sistem</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e5eae8] p-4">
          <p className="text-[11px] font-medium text-[#708082]">Klinik Terdaftar</p>
          <p className="text-2xl font-bold text-[#0d6e6e] mt-1">
            {data?.stats.totalKlinik ?? 0}
          </p>
          <p className="text-[11px] text-[#8a9a9c] mt-0.5 truncate">
            {data?.profile.records[0]?.nama_klinik ?? "Jaringan PHC"}
          </p>
        </div>
      </section>

      {/* Kunjungan Terakhir */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#182224]">Kunjungan Terakhir</h2>
          <Link
            href="/riwayat"
            className="text-xs font-semibold text-[#0d6e6e] inline-flex items-center gap-0.5"
          >
            Lihat semua
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading && !data ? (
          <div className="space-y-2.5">
            {[1, 2].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-white border border-[#e7ecea] animate-pulse" />
            ))}
          </div>
        ) : (data?.recentVisits ?? []).length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#e5eae8] p-6 text-center text-xs text-[#7d8d8f]">
            Belum ada riwayat kunjungan tercatat.
          </div>
        ) : (
          <div className="space-y-2.5">
            {(data?.recentVisits ?? []).map((v) => (
              <button
                key={`${v.klinik_id}-${v.Kunjungan_ID}`}
                type="button"
                onClick={() =>
                  setSelectedVisit({ klinikId: v.klinik_id, kunjunganId: v.Kunjungan_ID })
                }
                className="w-full text-left bg-white rounded-2xl border border-[#e5eae8] p-4 hover:border-[#b7d6d3] active:scale-[0.99] transition space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#eaf4f3] text-[#0d6e6e] text-[11px] font-semibold">
                    Poli {v.nama_poli}
                  </span>
                  <span className="text-[11px] text-[#7c8c8e] inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {v.Tgl_Kunjungan}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[13px] font-semibold text-[#182224] flex items-center gap-1.5 truncate">
                      <Stethoscope className="w-3.5 h-3.5 text-[#0d6e6e] shrink-0" />
                      <span className="truncate">{v.nama_dokter}</span>
                    </p>
                    <p className="text-[11.5px] text-[#6d7d7f] flex items-center gap-1.5 truncate">
                      <Building2 className="w-3.5 h-3.5 text-[#95a4a6] shrink-0" />
                      <span className="truncate">{v.nama_klinik}</span>
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#a0b0b2] shrink-0" />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <VisitDetailSheet target={selectedVisit} onClose={() => setSelectedVisit(null)} />
    </div>
  );
}
