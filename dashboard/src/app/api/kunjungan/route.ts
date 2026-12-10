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

    const conditions: string[] = ["COALESCE(k.gcrecord, 0) = 0", "k.Tgl_Batal IS NULL"];
    const params: (string | number)[] = [];

    if (klinikId && klinikId !== "ALL") {
      conditions.push("k.klinik_id = ?");
      params.push(klinikId);
    }
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      conditions.push("DATE(k.Tgl_Kunjungan) >= ?");
      params.push(startDate);
    }
    if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      conditions.push("DATE(k.Tgl_Kunjungan) <= ?");
      params.push(endDate);
    }
    if (q) {
      conditions.push("(k.Kunjungan_ID LIKE ? OR k.No_MR LIKE ? OR p.Nama_Pasien LIKE ? OR d.Dokter_Name LIKE ?)");
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }

    const whereSql = conditions.join(" AND ");

    const [countRow] = await queryRows<RowDataPacket>(
      `SELECT COUNT(*) AS total
       FROM KUNJUNGAN k
       LEFT JOIN PASIEN p ON k.No_MR = p.No_MR AND k.klinik_id = p.klinik_id AND COALESCE(p.gcrecord, 0) = 0
       LEFT JOIN DOKTER d ON k.Dokter_ID = d.Dokter_ID AND k.klinik_id = d.klinik_id AND COALESCE(d.gcrecord, 0) = 0
       WHERE ${whereSql}`,
      params
    );

    const rows = await queryRows<RowDataPacket>(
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
         COALESCE(u.Unit_Name, '-') AS nama_poli,
         COALESCE(d.Dokter_Name, '-') AS nama_dokter,
         COALESCE(pj.Description, 'Umum') AS nama_penjamin,
         COALESCE(k.IsBaru, 0) AS IsBaru,
         k.NoAntrian
       FROM KUNJUNGAN k
       INNER JOIN sync_clinics c ON k.klinik_id = c.klinik_id
       LEFT JOIN PASIEN p ON k.No_MR = p.No_MR AND k.klinik_id = p.klinik_id AND COALESCE(p.gcrecord, 0) = 0
       LEFT JOIN UNIT u ON k.Unit_ID = u.Unit_ID AND k.klinik_id = u.klinik_id AND COALESCE(u.gcrecord, 0) = 0
       LEFT JOIN DOKTER d ON k.Dokter_ID = d.Dokter_ID AND k.klinik_id = d.klinik_id AND COALESCE(d.gcrecord, 0) = 0
       LEFT JOIN FAR_PENJAMIN pj ON k.PenjaminKey = pj.PenjaminKey AND k.klinik_id = pj.klinik_id AND COALESCE(pj.gcrecord, 0) = 0
       WHERE ${whereSql}
       ORDER BY k.Tgl_Kunjungan DESC
       LIMIT ${pageSize} OFFSET ${offset}`,
      params
    );

    const clinics = await queryRows<RowDataPacket>(
      `SELECT klinik_id, nama_klinik FROM sync_clinics ORDER BY klinik_id`
    );

    const total = Number(countRow?.total ?? 0);
    return NextResponse.json({
      rows,
      clinics,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal mengambil daftar kunjungan", detail }, { status: 500 });
  }
}
