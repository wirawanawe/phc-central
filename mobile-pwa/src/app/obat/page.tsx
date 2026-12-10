"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Calendar, Pill, Stethoscope } from "lucide-react";

interface MedItem {
  klinik_id: string;
  nama_klinik: string;
  no_resep: string;
  kunjungan_id: string | null;
  tanggal: string;
  dokter: string;
  nama_obat: string;
  qty: number;
  satuan: string;
  signa: string | null;
  keterangan: string | null;
}

export default function ObatPage() {
  const [items, setItems] = useState<MedItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/patient/medications", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setItems(d.items ?? []))
      .finally(() => setLoading(false));
  }, []);

  // Kelompokkan berdasarkan no_resep agar tampil seperti lembar resep yang rapi
  const grouped = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        no_resep: string;
        tanggal: string;
        nama_klinik: string;
        dokter: string;
        meds: MedItem[];
      }
    >();
    for (const item of items) {
      const key = `${item.klinik_id}-${item.no_resep}`;
      const existing = map.get(key);
      if (existing) {
        existing.meds.push(item);
      } else {
        map.set(key, {
          key,
          no_resep: item.no_resep,
          tanggal: item.tanggal,
          nama_klinik: item.nama_klinik,
          dokter: item.dokter,
          meds: [item],
        });
      }
    }
    return Array.from(map.values());
  }, [items]);

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <header>
        <h1 className="text-xl font-bold text-[#182224] tracking-tight">Resep &amp; Obat</h1>
        <p className="text-xs text-[#6c7d7f] mt-0.5">
          Catatan obat dan aturan pakai yang pernah diberikan oleh dokter.
        </p>
      </header>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-white border border-[#e7ecea] animate-pulse" />
          ))}
        </div>
      ) : grouped.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#e5eae8] p-8 text-center space-y-2">
          <Pill className="w-7 h-7 text-[#9fb0b2] mx-auto" />
          <p className="text-xs text-[#7d8d8f]">Belum ada riwayat resep obat tercatat.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {grouped.map((g) => (
            <section
              key={g.key}
              className="bg-white rounded-2xl border border-[#e5eae8] overflow-hidden"
            >
              <div className="px-4 py-3 bg-[#f7faf9] border-b border-[#eaf0ee] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-[#0d6e6e]">
                    {g.no_resep}
                  </span>
                  <span className="text-[11px] text-[#778789] inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {g.tanggal}
                  </span>
                </div>
                <p className="text-xs font-semibold text-[#182224] flex items-center gap-1.5">
                  <Stethoscope className="w-3.5 h-3.5 text-[#0d6e6e]" />
                  <span>{g.dokter}</span>
                </p>
                <p className="text-[11px] text-[#6d7d7f]">{g.nama_klinik}</p>
              </div>

              <div className="divide-y divide-[#edf2f0]">
                {g.meds.map((m, idx) => (
                  <div key={idx} className="px-4 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-[#182224]">{m.nama_obat}</p>
                      {m.signa && (
                        <p className="text-xs font-medium text-[#0d6e6e] mt-0.5">{m.signa}</p>
                      )}
                      {m.keterangan && (
                        <p className="text-[11px] text-[#748486] mt-0.5">{m.keterangan}</p>
                      )}
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-[#f2f5f4] text-xs font-semibold text-[#314143] whitespace-nowrap">
                      {m.qty} {m.satuan}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
