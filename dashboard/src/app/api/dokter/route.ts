import { NextRequest, NextResponse } from "next/server";
import { RowDataPacket } from "mysql2/promise";
import { queryRows } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const klinikId = searchParams.get("klinikId");
    const status = searchParams.get("status") ?? "ALL";
    const poli = (searchParams.get("poli") ?? "ALL").trim();
    const q = (searchParams.get("q") ?? "").trim();
    const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
    const pageSize = Math.min(Math.max(Number(searchParams.get("pageSize") ?? 25) || 25, 5), 100);
    const offset = (page - 1) * pageSize;

    const conds: string[] = [
      "COALESCE(d.gcrecord, 0) = 0",
      "(TRIM(COALESCE(d.FullName, '')) <> '' OR TRIM(COALESCE(d.Dokter_Name, '')) <> '')",
    ];
    const params: (string | number)[] = [];

    if (klinikId && klinikId !== "ALL") {
      conds.push("d.klinik_id = ?");
      params.push(klinikId);
    }
    if (status === "ACTIVE") {
      conds.push("COALESCE(d.Dr_Aktif, 0) = 1");
    } else if (status === "INACTIVE") {
      conds.push("COALESCE(d.Dr_Aktif, 0) = 0");
    }
    if (poli && poli !== "ALL") {
      conds.push("UPPER(TRIM(u.Unit_Name)) = UPPER(?)");
      params.push(poli);
    }
    if (q) {
      conds.push("(d.Dokter_Name LIKE ? OR d.FullName LIKE ? OR d.NoSIP LIKE ? OR u.Unit_Name LIKE ?)");
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }

    const whereSql = conds.join(" AND ");

    const [countRow] = await queryRows<RowDataPacket>(
      `SELECT COUNT(*) AS total
       FROM DOKTER d
       LEFT JOIN UNIT u ON d.Unit_ID = u.Unit_ID AND d.klinik_id = u.klinik_id AND COALESCE(u.gcrecord, 0) = 0
       WHERE ${whereSql}`,
      params
    );

    const rows = await queryRows<RowDataPacket>(
      `SELECT
         d.klinik_id,
         c.nama_klinik,
         d.Dokter_ID,
         COALESCE(NULLIF(TRIM(d.FullName), ''), NULLIF(TRIM(d.Dokter_Name), ''), '-') AS nama_dokter,
         COALESCE(u.Unit_Name, '-') AS nama_poli,
         COALESCE(d.NoSIP, '-') AS NoSIP,
         COALESCE(d.NoTelp, '-') AS NoTelp,
         COALESCE(d.Dr_Aktif, 1) AS Dr_Aktif,
         COALESCE(d.isSenin, 0) AS isSenin,
         COALESCE(d.isSelasa, 0) AS isSelasa,
         COALESCE(d.isRabu, 0) AS isRabu,
         COALESCE(d.isKamis, 0) AS isKamis,
         COALESCE(d.isJumat, 0) AS isJumat,
         COALESCE(d.isSabtu, 0) AS isSabtu
       FROM DOKTER d
       INNER JOIN sync_clinics c ON d.klinik_id = c.klinik_id
       LEFT JOIN UNIT u ON d.Unit_ID = u.Unit_ID AND d.klinik_id = u.klinik_id AND COALESCE(u.gcrecord, 0) = 0
       WHERE ${whereSql}
       ORDER BY d.klinik_id ASC, nama_dokter ASC
       LIMIT ${pageSize} OFFSET ${offset}`,
      params
    );

    const clinics = await queryRows<RowDataPacket>(
      `SELECT klinik_id, nama_klinik FROM sync_clinics ORDER BY klinik_id`
    );

    const poliRows = await queryRows<RowDataPacket>(
      klinikId && klinikId !== "ALL"
        ? `SELECT DISTINCT TRIM(Unit_Name) AS nama_poli
           FROM UNIT
           WHERE COALESCE(gcrecord, 0) = 0
             AND TRIM(COALESCE(Unit_Name, '')) <> ''
             AND klinik_id = ?
           ORDER BY nama_poli ASC`
        : `SELECT DISTINCT TRIM(Unit_Name) AS nama_poli
           FROM UNIT
           WHERE COALESCE(gcrecord, 0) = 0
             AND TRIM(COALESCE(Unit_Name, '')) <> ''
           ORDER BY nama_poli ASC`,
      klinikId && klinikId !== "ALL" ? [klinikId] : []
    );

    const total = Number(countRow?.total ?? 0);
    return NextResponse.json({
      rows,
      clinics,
      polis: poliRows.map((r) => String(r.nama_poli)),
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal mengambil daftar dokter", detail }, { status: 500 });
  }
}
