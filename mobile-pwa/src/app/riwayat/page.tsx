"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Building2, Calendar, ChevronRight, Stethoscope } from "lucide-react";
import VisitDetailSheet from "@/components/VisitDetailSheet";

interface VisitItem {
  klinik_id: string;
  nama_klinik: string;
  Kunjungan_ID: string;
  Tgl_Kunjungan: string;
  nama_poli: string;
  nama_dokter: string;
  nama_penjamin: string;
}

interface ClinicRef {
  klinik_id: string;
  nama_klinik: string;
  No_MR: string;
}

export default function RiwayatPage() {
  const [visits, setVisits] = useState<VisitItem[]>([]);
  const [clinics, setClinics] = useState<ClinicRef[]>([]);
  const [selectedClinic, setSelectedClinic] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [selectedVisit, setSelectedVisit] = useState<{
    klinikId: string;
    kunjunganId: string;
  } | null>(null);

  const loadVisits = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/patient/visits?klinikId=${encodeURIComponent(selectedClinic)}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      setVisits(data.visits ?? []);
      setClinics(data.clinics ?? []);
    } finally {
      setLoading(false);
    }
  }, [selectedClinic]);

  useEffect(() => {
    loadVisits();
  }, [loadVisits]);

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <header>
        <h1 className="text-xl font-bold text-[#182224] tracking-tight">Riwayat Kunjungan</h1>
        <p className="text-xs text-[#6c7d7f] mt-0.5">
          Ketuk salah satu kunjungan untuk melihat diagnosa &amp; resep obat dokter.
        </p>
      </header>

      {/* Filter chip jika pasien terdaftar di >1 cabang */}
      {clinics.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedClinic("ALL")}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
              selectedClinic === "ALL"
                ? "bg-[#0d6e6e] text-white"
                : "bg-white border border-[#dfe6e4] text-[#536466]"
            }`}
          >
            Semua Klinik
          </button>
          {clinics.map((c) => (
            <button
              key={c.klinik_id}
              type="button"
              onClick={() => setSelectedClinic(c.klinik_id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
                selectedClinic === c.klinik_id
                  ? "bg-[#0d6e6e] text-white"
                  : "bg-white border border-[#dfe6e4] text-[#536466]"
              }`}
            >
              {c.nama_klinik}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-white border border-[#e7ecea] animate-pulse" />
          ))}
        </div>
      ) : visits.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#e5eae8] p-8 text-center text-xs text-[#7d8d8f]">
          Belum ada riwayat kunjungan pada klinik ini.
        </div>
      ) : (
        <div className="space-y-3">
          {visits.map((v) => (
            <button
              key={`${v.klinik_id}-${v.Kunjungan_ID}`}
              type="button"
              onClick={() =>
                setSelectedVisit({ klinikId: v.klinik_id, kunjunganId: v.Kunjungan_ID })
              }
              className="w-full text-left bg-white rounded-2xl border border-[#e5eae8] p-4 hover:border-[#b7d6d3] active:scale-[0.99] transition space-y-2.5"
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
                <div className="min-w-0 space-y-1">
                  <p className="text-[13.5px] font-semibold text-[#182224] flex items-center gap-1.5">
                    <Stethoscope className="w-3.5 h-3.5 text-[#0d6e6e] shrink-0" />
                    <span className="truncate">{v.nama_dokter}</span>
                  </p>
                  <p className="text-[11.5px] text-[#6d7d7f] flex items-center gap-1.5">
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

      <VisitDetailSheet target={selectedVisit} onClose={() => setSelectedVisit(null)} />
    </div>
  );
}
