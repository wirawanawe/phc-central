import { NextRequest, NextResponse } from "next/server";
import { RowDataPacket } from "mysql2/promise";
import { queryRows } from "@/lib/db";
import { getPatientSession } from "@/lib/patientAuth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await getPatientSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const klinikFilter = searchParams.get("klinikId");
    const targetRecords =
      klinikFilter && klinikFilter !== "ALL"
        ? session.records.filter((r) => r.klinik_id === klinikFilter)
        : session.records;

    if (targetRecords.length === 0) {
      return NextResponse.json({ visits: [], clinics: session.records });
    }

    const pairClauses = targetRecords.map(() => "(k.klinik_id = ? AND k.No_MR = ?)").join(" OR ");
    const pairParams = targetRecords.flatMap((r) => [r.klinik_id, r.No_MR]);

    const visits = await queryRows<RowDataPacket>(
      `SELECT
         k.klinik_id,
         c.nama_klinik,
         k.Kunjungan_ID,
         DATE_FORMAT(k.Tgl_Kunjungan, '%Y-%m-%d %H:%i') AS Tgl_Kunjungan,
         COALESCE(u.Unit_Name, '-') AS nama_poli,
         COALESCE(NULLIF(TRIM(d.FullName), ''), NULLIF(TRIM(d.Dokter_Name), ''), '-') AS nama_dokter,
         COALESCE(pj.Description, 'Umum') AS nama_penjamin,
         k.NoAntrian
       FROM KUNJUNGAN k
       INNER JOIN sync_clinics c ON k.klinik_id = c.klinik_id
       LEFT JOIN UNIT u ON k.Unit_ID = u.Unit_ID AND k.klinik_id = u.klinik_id AND COALESCE(u.gcrecord, 0) = 0
       LEFT JOIN DOKTER d ON k.Dokter_ID = d.Dokter_ID AND k.klinik_id = d.klinik_id AND COALESCE(d.gcrecord, 0) = 0
       LEFT JOIN FAR_PENJAMIN pj ON k.PenjaminKey = pj.PenjaminKey AND k.klinik_id = pj.klinik_id AND COALESCE(pj.gcrecord, 0) = 0
       WHERE COALESCE(k.gcrecord, 0) = 0
         AND k.Tgl_Batal IS NULL
         AND (${pairClauses})
       ORDER BY k.Tgl_Kunjungan DESC
       LIMIT 100`,
      pairParams
    );

    return NextResponse.json({ visits, clinics: session.records });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal memuat riwayat kunjungan", detail }, { status: 500 });
  }
}
