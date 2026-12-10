import { NextRequest, NextResponse } from "next/server";
import { RowDataPacket } from "mysql2/promise";
import { queryRows } from "@/lib/db";

export const dynamic = "force-dynamic";

function isValidDate(value: string | null): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

function defaultDateRange(): { startDate: string; endDate: string } {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 29);
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const defaults = defaultDateRange();
    const startDate = isValidDate(searchParams.get("startDate"))
      ? (searchParams.get("startDate") as string)
      : defaults.startDate;
    const endDate = isValidDate(searchParams.get("endDate"))
      ? (searchParams.get("endDate") as string)
      : defaults.endDate;
    const rawKlinik = searchParams.get("klinikId");
    const klinikId = rawKlinik && rawKlinik !== "ALL" ? rawKlinik.trim() : null;

    const clinicFilterSql = klinikId ? " AND klinik_id = ?" : "";
    const dateParams: (string | number)[] = klinikId
      ? [startDate, endDate, klinikId]
      : [startDate, endDate];

    // 1. Daftar seluruh cabang klinik aktif
    const clinics = await queryRows<RowDataPacket>(
      `SELECT klinik_id, nama_klinik, is_active FROM sync_clinics ORDER BY klinik_id`
    );

    // 2. KPI Total Kunjungan Aktif
    const [visitKpi] = await queryRows<RowDataPacket>(
      `SELECT COALESCE(SUM(total_kunjungan), 0) AS total_kunjungan
       FROM vw_kunjungan_harian
       WHERE tanggal BETWEEN ? AND ?${clinicFilterSql}`,
      dateParams
    );

    // 3. KPI Total Pendapatan (Tindakan + Farmasi)
    const [revKpi] = await queryRows<RowDataPacket>(
      `SELECT
         COALESCE(SUM(pendapatan_tindakan), 0) AS pendapatan_tindakan,
         COALESCE(SUM(pendapatan_farmasi), 0)  AS pendapatan_farmasi,
         COALESCE(SUM(total_pendapatan), 0)    AS total_pendapatan
       FROM vw_pendapatan_harian_klinik
       WHERE tanggal BETWEEN ? AND ?${clinicFilterSql}`,
      dateParams
    );

    // 4. KPI Pasien Baru
    const [patientKpi] = await queryRows<RowDataPacket>(
      `SELECT COALESCE(SUM(pasien_baru), 0) AS pasien_baru
       FROM vw_pertumbuhan_pasien_baru
       WHERE tanggal BETWEEN ? AND ?${clinicFilterSql}`,
      dateParams
    );

    // 5. KPI Cabang Online (cabang aktif yang memiliki watermark SUCCESS & tidak gagal koneksi)
    const [onlineKpi] = await queryRows<RowDataPacket>(
      `SELECT
         COUNT(*) AS total_cabang,
         SUM(
           CASE
             WHEN c.is_active = 1
              AND EXISTS (
                SELECT 1 FROM sync_watermarks w
                WHERE w.klinik_id = c.klinik_id AND w.last_status = 'SUCCESS'
              )
              AND NOT EXISTS (
                SELECT 1 FROM sync_watermarks w2
                WHERE w2.klinik_id = c.klinik_id
                  AND w2.table_name = '__CONNECTION__'
                  AND w2.last_status = 'FAILED'
              )
             THEN 1 ELSE 0
           END
         ) AS cabang_online
       FROM sync_clinics c`
    );

    // 6. Tren Kunjungan Harian per Klinik
    const dailyVisits = await queryRows<RowDataPacket>(
      `SELECT
         DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal,
         klinik_id,
         nama_klinik,
         COALESCE(SUM(total_kunjungan), 0) AS total_kunjungan
       FROM vw_kunjungan_harian
       WHERE tanggal BETWEEN ? AND ?${clinicFilterSql}
       GROUP BY tanggal, klinik_id, nama_klinik
       ORDER BY tanggal ASC, klinik_id ASC`,
      dateParams
    );

    // 7. Perbandingan Pendapatan per Klinik
    const revenueByClinic = await queryRows<RowDataPacket>(
      `SELECT
         klinik_id,
         nama_klinik,
         COALESCE(SUM(pendapatan_tindakan), 0) AS pendapatan_tindakan,
         COALESCE(SUM(pendapatan_farmasi), 0)  AS pendapatan_farmasi,
         COALESCE(SUM(total_pendapatan), 0)    AS total_pendapatan
       FROM vw_pendapatan_harian_klinik
       WHERE tanggal BETWEEN ? AND ?${clinicFilterSql}
       GROUP BY klinik_id, nama_klinik
       ORDER BY total_pendapatan DESC`,
      dateParams
    );

    // 8. Distribusi Kunjungan per Poli
    const visitsByPoli = await queryRows<RowDataPacket>(
      `SELECT
         nama_poli,
         COALESCE(SUM(total_kunjungan), 0) AS total_kunjungan
       FROM vw_kunjungan_harian
       WHERE tanggal BETWEEN ? AND ?${clinicFilterSql}
       GROUP BY nama_poli
       ORDER BY total_kunjungan DESC
       LIMIT 10`,
      dateParams
    );

    // 9. Top 10 Pemakaian Obat
    const topMedicines = await queryRows<RowDataPacket>(
      `SELECT
         nama_obat,
         satuan,
         COALESCE(SUM(total_qty), 0)   AS total_qty,
         COALESCE(SUM(total_nilai), 0) AS total_nilai
       FROM vw_pemakaian_obat
       WHERE tanggal BETWEEN ? AND ?${clinicFilterSql}
       GROUP BY nama_obat, satuan
       ORDER BY total_qty DESC
       LIMIT 10`,
      dateParams
    );

    return NextResponse.json({
      filters: { startDate, endDate, klinikId: klinikId ?? "ALL" },
      clinics,
      kpi: {
        totalKunjungan: Number(visitKpi?.total_kunjungan ?? 0),
        totalPendapatan: Number(revKpi?.total_pendapatan ?? 0),
        pendapatanTindakan: Number(revKpi?.pendapatan_tindakan ?? 0),
        pendapatanFarmasi: Number(revKpi?.pendapatan_farmasi ?? 0),
        pasienBaru: Number(patientKpi?.pasien_baru ?? 0),
        cabangOnline: Number(onlineKpi?.cabang_online ?? 0),
        totalCabang: Number(onlineKpi?.total_cabang ?? 0),
      },
      dailyVisits,
      revenueByClinic,
      visitsByPoli,
      topMedicines,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown database error";
    return NextResponse.json(
      { error: "Gagal mengambil data analitik dari MySQL", detail: message },
      { status: 500 }
    );
  }
}
