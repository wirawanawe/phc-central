"use client";

import React, { useEffect, useState } from "react";
import { Building2, Calendar, FileText, Loader2, Pill, Stethoscope, X } from "lucide-react";

interface VisitDetailData {
  klinik_id: string;
  nama_klinik: string;
  Kunjungan_ID: string;
  Tgl_Kunjungan: string;
  nama_poli: string;
  nama_dokter: string;
  nama_penjamin: string;
  NoAntrian: number | null;
  MR_S: string | null;
  MR_O: string | null;
  MR_A: string | null;
  MR_P: string | null;
  diagnosa: { kode_icd: string | null; nama_diagnosa: string; keterangan: string | null }[];
  resep: {
    no_resep: string;
    tanggal: string | null;
    nama_obat: string;
    qty: number;
    satuan: string;
    signa: string | null;
    keterangan: string | null;
  }[];
}

interface Props {
  target: { klinikId: string; kunjunganId: string } | null;
  onClose: () => void;
}

export default function VisitDetailSheet({ target, onClose }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<VisitDetailData | null>(null);

  useEffect(() => {
    if (!target) {
      setDetail(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      klinikId: target.klinikId,
      kunjunganId: target.kunjunganId,
    });
    fetch(`/api/patient/visit-detail?${params.toString()}`, { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || "Gagal memuat detail");
        return body.detail as VisitDetailData;
      })
      .then((d) => {
        if (active) setDetail(d);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Terjadi kesalahan");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [target]);

  if (!target) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0f1f20]/45 backdrop-blur-[1px]">
      <div className="w-full max-w-[440px] bg-white rounded-t-[26px] max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Handle bar */}
        <div className="pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-[#d6dedc]" />
        </div>

        <div className="px-5 py-3 border-b border-[#edf1f0] flex items-center justify-between">
          <div>
            <h2 className="text-[15px] font-bold text-[#182224]">Ringkasan Pemeriksaan</h2>
            <p className="text-[11px] text-[#728284] font-mono">ID {target.kunjunganId}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#f2f5f4] flex items-center justify-center text-[#526264]"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {loading ? (
            <div className="py-12 flex flex-col items-center gap-2.5 text-xs text-[#6e7e80]">
              <Loader2 className="w-5 h-5 text-[#0d6e6e] animate-spin" />
              <span>Memuat diagnosa &amp; resep dokter...</span>
            </div>
          ) : error ? (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-100 text-xs text-red-700">
              {error}
            </div>
          ) : detail ? (
            <>
              {/* Info Klinik & Dokter */}
              <div className="rounded-2xl bg-[#f7f9f8] border border-[#e8eeec] p-4 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <Building2 className="w-4 h-4 text-[#0d6e6e] mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-[#182224]">{detail.nama_klinik}</p>
                    <p className="text-[11px] text-[#667779]">
                      Poli {detail.nama_poli} · {detail.nama_penjamin}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 text-xs text-[#3b4b4d]">
                  <Stethoscope className="w-4 h-4 text-[#0d6e6e] shrink-0" />
                  <span className="font-medium">{detail.nama_dokter}</span>
                </div>
                <div className="flex items-center gap-2.5 text-xs text-[#667779]">
                  <Calendar className="w-4 h-4 text-[#899a9c] shrink-0" />
                  <span>{detail.Tgl_Kunjungan}</span>
                </div>
              </div>

              {/* Diagnosa */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#182224]">
                  <FileText className="w-4 h-4 text-[#0d6e6e]" />
                  <span>Diagnosa Dokter</span>
                </div>
                {detail.diagnosa.length === 0 ? (
                  <p className="text-xs text-[#839496] bg-[#f8fafa] rounded-xl p-3 border border-[#edf1f0]">
                    Belum ada catatan diagnosa pada kunjungan ini.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detail.diagnosa.map((dg, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-[#e6ecea] bg-white p-3 flex items-start gap-2.5"
                      >
                        <span className="px-2 py-0.5 rounded-md bg-[#eaf4f3] text-[#0d6e6e] font-mono text-[11px] font-bold shrink-0">
                          {dg.kode_icd || "ICD"}
                        </span>
                        <div>
                          <p className="text-xs font-semibold text-[#182224]">{dg.nama_diagnosa}</p>
                          {dg.keterangan && dg.keterangan !== dg.nama_diagnosa && (
                            <p className="text-[11px] text-[#6b7b7d] mt-0.5">{dg.keterangan}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {(detail.MR_S || detail.MR_A || detail.MR_P) && (
                  <div className="rounded-xl bg-[#fafbfb] border border-[#ebf0ef] p-3 space-y-1.5 text-[11px] text-[#4c5c5e]">
                    {detail.MR_S && (
                      <p>
                        <strong className="text-[#182224]">Keluhan:</strong> {detail.MR_S}
                      </p>
                    )}
                    {detail.MR_A && (
                      <p>
                        <strong className="text-[#182224]">Asesmen:</strong> {detail.MR_A}
                      </p>
                    )}
                    {detail.MR_P && (
                      <p>
                        <strong className="text-[#182224]">Anjuran:</strong> {detail.MR_P}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Resep Obat */}
              <div className="space-y-2 pb-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#182224]">
                    <Pill className="w-4 h-4 text-[#0d6e6e]" />
                    <span>Resep Obat ({detail.resep.length})</span>
                  </div>
                </div>
                {detail.resep.length === 0 ? (
                  <p className="text-xs text-[#839496] bg-[#f8fafa] rounded-xl p-3 border border-[#edf1f0]">
                    Tidak ada resep obat yang diberikan.
                  </p>
                ) : (
                  <div className="divide-y divide-[#edf1f0] rounded-xl border border-[#e6ecea] overflow-hidden">
                    {detail.resep.map((item, idx) => (
                      <div key={idx} className="p-3 bg-white flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#182224]">{item.nama_obat}</p>
                          {item.signa && (
                            <p className="text-[11px] font-medium text-[#0d6e6e] mt-0.5">
                              Aturan pakai: {item.signa}
                            </p>
                          )}
                          {item.keterangan && (
                            <p className="text-[11px] text-[#758587] mt-0.5">{item.keterangan}</p>
                          )}
                        </div>
                        <span className="text-xs font-semibold text-[#314143] whitespace-nowrap bg-[#f3f6f5] px-2 py-0.5 rounded-md">
                          {item.qty} {item.satuan}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
