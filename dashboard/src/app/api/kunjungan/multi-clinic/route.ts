import { NextRequest, NextResponse } from "next/server";
import { RowDataPacket } from "mysql2/promise";
import { queryRows } from "@/lib/db";

export const dynamic = "force-dynamic";

interface RawVisitRow extends RowDataPacket {
  klinik_id: string;
  nama_klinik: string;
  Kunjungan_ID: string;
  Tgl_Kunjungan: string;
  No_MR: string;
  Nama_Pasien: string;
  Tgl_Lahir: string | null;
  usia_tahun: number | null;
  NoIdentitas: string | null;
  No_KPK: string | null;
  nama_poli: string;
  nama_dokter: string;
  nama_penjamin: string;
  patient_key: string | null;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const days = Math.min(Math.max(Number(searchParams.get("days") ?? 7) || 7, 1), 60);
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const q = (searchParams.get("q") ?? "").trim().toLowerCase();
    const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
    const pageSize = Math.min(Math.max(Number(searchParams.get("pageSize") ?? 10) || 10, 5), 100);

    const conditions: string[] = ["COALESCE(k.gcrecord, 0) = 0", "k.Tgl_Batal IS NULL"];
    const params: (string | number)[] = [];

    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      conditions.push("DATE(k.Tgl_Kunjungan) >= ?");
      params.push(startDate);
    }
    if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      conditions.push("DATE(k.Tgl_Kunjungan) <= ?");
      params.push(endDate);
    }

    const whereSql = conditions.join(" AND ");

    // Kunci pasien lintas klinik:
    // 1. NoIdentitas (NIK) bila >= 8 karakter (menghindari angka dummy seperti '0' / '327')
    // 2. No_KPK (No. Peserta) bila >= 8 karakter
    // 3. Fallback: Nama Lengkap + Tanggal Lahir
    const rows = await queryRows<RawVisitRow>(
      `SELECT
         k.klinik_id,
         c.nama_klinik,
         k.Kunjungan_ID,
         DATE_FORMAT(k.Tgl_Kunjungan, '%Y-%m-%d %H:%i') AS Tgl_Kunjungan,
         k.No_MR,
         COALESCE(p.Nama_Pasien, '-') AS Nama_Pasien,
         DATE_FORMAT(p.Tgl_Lahir, '%Y-%m-%d') AS Tgl_Lahir,
         CASE
           WHEN p.Tgl_Lahir IS NULL THEN NULL
           ELSE TIMESTAMPDIFF(YEAR, p.Tgl_Lahir, CURDATE())
         END AS usia_tahun,
         NULLIF(TRIM(p.NoIdentitas), '') AS NoIdentitas,
         COALESCE(NULLIF(TRIM(k.No_KPK), ''), NULLIF(TRIM(p.No_KPK), '')) AS No_KPK,
         COALESCE(u.Unit_Name, '-') AS nama_poli,
         COALESCE(NULLIF(TRIM(d.FullName), ''), NULLIF(TRIM(d.Dokter_Name), ''), '-') AS nama_dokter,
         COALESCE(pj.Description, 'Umum') AS nama_penjamin,
         COALESCE(
           CASE WHEN CHAR_LENGTH(TRIM(COALESCE(p.NoIdentitas, ''))) >= 8 THEN CONCAT('NIK:', TRIM(p.NoIdentitas)) END,
           CASE WHEN CHAR_LENGTH(TRIM(COALESCE(NULLIF(k.No_KPK, ''), p.No_KPK, ''))) >= 8 THEN CONCAT('KPK:', TRIM(COALESCE(NULLIF(k.No_KPK, ''), p.No_KPK))) END,
           CASE
             WHEN TRIM(COALESCE(p.Nama_Pasien, '')) <> '' AND p.Tgl_Lahir IS NOT NULL
             THEN CONCAT('NM:', UPPER(TRIM(p.Nama_Pasien)), '|', DATE_FORMAT(p.Tgl_Lahir, '%Y-%m-%d'))
           END
         ) AS patient_key
       FROM KUNJUNGAN k
       INNER JOIN sync_clinics c ON k.klinik_id = c.klinik_id
       INNER JOIN PASIEN p ON k.No_MR = p.No_MR AND k.klinik_id = p.klinik_id AND COALESCE(p.gcrecord, 0) = 0
       LEFT JOIN UNIT u ON k.Unit_ID = u.Unit_ID AND k.klinik_id = u.klinik_id AND COALESCE(u.gcrecord, 0) = 0
       LEFT JOIN DOKTER d ON k.Dokter_ID = d.Dokter_ID AND k.klinik_id = d.klinik_id AND COALESCE(d.gcrecord, 0) = 0
       LEFT JOIN FAR_PENJAMIN pj ON k.PenjaminKey = pj.PenjaminKey AND k.klinik_id = pj.klinik_id AND COALESCE(pj.gcrecord, 0) = 0
       WHERE ${whereSql}`,
      params
    );

    const byPatient = new Map<string, (RawVisitRow & { tsMs: number })[]>();
    for (const r of rows) {
      if (!r.patient_key) continue;
      const tsMs = new Date(r.Tgl_Kunjungan.replace(" ", "T")).getTime();
      if (Number.isNaN(tsMs)) continue;
      let list = byPatient.get(r.patient_key);
      if (!list) {
        list = [];
        byPatient.set(r.patient_key, list);
      }
      list.push({ ...r, tsMs });
    }

    const windowMs = days * 24 * 60 * 60 * 1000;
    const matchedPatients: {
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
      last_visit_ms: number;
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
    }[] = [];

    for (const [key, list] of byPatient.entries()) {
      const uniqueClinicsAll = new Set(list.map((v) => v.klinik_id));
      if (uniqueClinicsAll.size < 2) continue;

      list.sort((a, b) => a.tsMs - b.tsMs);

      // Tandai kunjungan mana saja yang memiliki pasangan kunjungan di klinik BERBEDA dalam <= `days` hari
      const flaggedIdx = new Set<number>();
      let minGapMs = Number.POSITIVE_INFINITY;

      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const diff = list[j].tsMs - list[i].tsMs;
          if (diff > windowMs) break;
          if (list[j].klinik_id !== list[i].klinik_id) {
            flaggedIdx.add(i);
            flaggedIdx.add(j);
            if (diff < minGapMs) minGapMs = diff;
          }
        }
      }

      if (flaggedIdx.size === 0) continue;

      const flaggedVisits = Array.from(flaggedIdx)
        .map((idx) => list[idx])
        .sort((a, b) => b.tsMs - a.tsMs);

      const clinics = Array.from(new Set(flaggedVisits.map((v) => v.klinik_id))).sort();
      const first = flaggedVisits[0];
      const noIdentitas = flaggedVisits.find((v) => v.NoIdentitas)?.NoIdentitas ?? null;
      const noPeserta = flaggedVisits.find((v) => v.No_KPK)?.No_KPK ?? null;

      if (q) {
        const hay = `${first.Nama_Pasien} ${noIdentitas ?? ""} ${noPeserta ?? ""} ${clinics.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      matchedPatients.push({
        patient_key: key,
        nama_pasien: first.Nama_Pasien,
        tgl_lahir: first.Tgl_Lahir,
        usia_tahun: first.usia_tahun,
        no_identitas: noIdentitas,
        no_peserta: noPeserta,
        clinics,
        clinic_count: clinics.length,
        visit_count: flaggedVisits.length,
        min_gap_days: Math.floor(minGapMs / (24 * 60 * 60 * 1000)),
        last_visit: first.Tgl_Kunjungan,
        last_visit_ms: first.tsMs,
        visits: flaggedVisits.map((v) => ({
          klinik_id: v.klinik_id,
          nama_klinik: v.nama_klinik,
          Kunjungan_ID: v.Kunjungan_ID,
          Tgl_Kunjungan: v.Tgl_Kunjungan,
          No_MR: v.No_MR,
          nama_poli: v.nama_poli,
          nama_dokter: v.nama_dokter,
          nama_penjamin: v.nama_penjamin,
        })),
      });
    }

    // Urutkan dari kunjungan lintas-klinik terbaru
    matchedPatients.sort((a, b) => b.last_visit_ms - a.last_visit_ms);

    const total = matchedPatients.length;
    const offset = (page - 1) * pageSize;
    const paged = matchedPatients.slice(offset, offset + pageSize).map(({ last_visit_ms: _ms, ...rest }) => rest);

    return NextResponse.json({
      days,
      patients: paged,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Gagal mendeteksi pasien kunjungan multi-klinik", detail },
      { status: 500 }
    );
  }
}
