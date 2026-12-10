import { NextRequest, NextResponse } from "next/server";
import { RowDataPacket } from "mysql2/promise";
import { queryRows } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const klinikId = searchParams.get("klinikId");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const q = (searchParams.get("q") ?? "").trim();
    const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
    const pageSize = Math.min(Math.max(Number(searchParams.get("pageSize") ?? 25) || 25, 5), 100);
    const offset = (page - 1) * pageSize;

    const conditions: string[] = ["COALESCE(t.gcrecord, 0) = 0"];
    const params: (string | number)[] = [];

    if (klinikId && klinikId !== "ALL") {
      conditions.push("t.klinik_id = ?");
      params.push(klinikId);
    }
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      conditions.push("DATE(t.Tgl_Transaksi) >= ?");
      params.push(startDate);
    }
    if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      conditions.push("DATE(t.Tgl_Transaksi) <= ?");
      params.push(endDate);
    }
    if (q) {
      conditions.push("(t.No_Transaksi LIKE ? OR t.Kunjungan_ID LIKE ? OR t.No_MR LIKE ? OR p.Nama_Pasien LIKE ?)");
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }

    const whereSql = conditions.join(" AND ");

    const [summary] = await queryRows<RowDataPacket>(
      `SELECT
         COUNT(*) AS jumlah_transaksi,
         COALESCE(SUM(t.Total), 0) AS total_semua,
         COALESCE(SUM(t.TotalPenjamin), 0) AS total_penjamin,
         COALESCE(SUM(t.TotalPasien), 0) AS total_pasien
       FROM TRANSAKSI t
       LEFT JOIN PASIEN p ON t.No_MR = p.No_MR AND t.klinik_id = p.klinik_id AND COALESCE(p.gcrecord, 0) = 0
       WHERE ${whereSql}`,
      params
    );

    const rows = await queryRows<RowDataPacket>(
      `SELECT
         t.klinik_id,
         c.nama_klinik,
         t.No_Transaksi,
         t.Kunjungan_ID,
         DATE_FORMAT(t.Tgl_Transaksi, '%Y-%m-%d %H:%i') AS Tgl_Transaksi,
         t.No_MR,
         COALESCE(p.Nama_Pasien, '-') AS Nama_Pasien,
         COALESCE(u.Unit_Name, '-') AS nama_poli,
         COALESCE(t.Total, 0) AS Total,
         COALESCE(t.TotalPenjamin, 0) AS TotalPenjamin,
         COALESCE(t.TotalPasien, 0) AS TotalPasien,
         COALESCE(t.IsClose, 0) AS IsClose
       FROM TRANSAKSI t
       INNER JOIN sync_clinics c ON t.klinik_id = c.klinik_id
       LEFT JOIN PASIEN p ON t.No_MR = p.No_MR AND t.klinik_id = p.klinik_id AND COALESCE(p.gcrecord, 0) = 0
       LEFT JOIN KUNJUNGAN k ON t.Kunjungan_ID = k.Kunjungan_ID AND t.klinik_id = k.klinik_id AND COALESCE(k.gcrecord, 0) = 0
       LEFT JOIN UNIT u ON k.Unit_ID = u.Unit_ID AND k.klinik_id = u.klinik_id AND COALESCE(u.gcrecord, 0) = 0
       WHERE ${whereSql}
       ORDER BY t.Tgl_Transaksi DESC
       LIMIT ${pageSize} OFFSET ${offset}`,
      params
    );

    const clinics = await queryRows<RowDataPacket>(
      `SELECT klinik_id, nama_klinik FROM sync_clinics ORDER BY klinik_id`
    );

    const total = Number(summary?.jumlah_transaksi ?? 0);
    return NextResponse.json({
      rows,
      summary,
      clinics,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal mengambil daftar transaksi", detail }, { status: 500 });
  }
}
