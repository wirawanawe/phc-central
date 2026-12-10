import { NextRequest, NextResponse } from "next/server";
import { RowDataPacket } from "mysql2/promise";
import { queryRows } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const klinikId = searchParams.get("klinikId");
    const q = (searchParams.get("q") ?? "").trim();
    const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
    const pageSize = Math.min(Math.max(Number(searchParams.get("pageSize") ?? 25) || 25, 5), 100);
    const offset = (page - 1) * pageSize;
    const tab = searchParams.get("tab") === "pemakaian" ? "pemakaian" : "master";

    const masterConds: string[] = ["COALESCE(fp.gcrecord, 0) = 0"];
    const masterParams: (string | number)[] = [];
    if (klinikId && klinikId !== "ALL") {
      masterConds.push("fp.klinik_id = ?");
      masterParams.push(klinikId);
    }
    if (q) {
      masterConds.push("(fp.Detail LIKE ? OR fp.DetailDescription LIKE ? OR fp.KFA_Code LIKE ?)");
      const like = `%${q}%`;
      masterParams.push(like, like, like);
    }

    const usageConds: string[] = ["1 = 1"];
    const usageParams: (string | number)[] = [];
    if (klinikId && klinikId !== "ALL") {
      usageConds.push("klinik_id = ?");
      usageParams.push(klinikId);
    }
    if (q) {
      usageConds.push("nama_obat LIKE ?");
      usageParams.push(`%${q}%`);
    }

    const [masterCountRow] = await queryRows<RowDataPacket>(
      `SELECT COUNT(*) AS total FROM FAR_PRODUK fp WHERE ${masterConds.join(" AND ")}`,
      masterParams
    );
    const [usageCountRow] = await queryRows<RowDataPacket>(
      `SELECT COUNT(*) AS total FROM vw_pemakaian_obat WHERE ${usageConds.join(" AND ")}`,
      usageParams
    );

    const masterTotal = Number(masterCountRow?.total ?? 0);
    const usageTotal = Number(usageCountRow?.total ?? 0);

    const masterObat =
      tab === "master"
        ? await queryRows<RowDataPacket>(
            `SELECT
               fp.klinik_id,
               c.nama_klinik,
               fp.ElementDetailKey,
               COALESCE(fp.Detail, '-') AS nama_obat,
               COALESCE(fp.SmallUnit, '-') AS satuan,
               COALESCE(fp.HNA, 0) AS HNA,
               COALESCE(fp.HNAJual, 0) AS HNAJual,
               COALESCE(fp.Berlaku, 1) AS Berlaku,
               fp.KFA_Code
             FROM FAR_PRODUK fp
             INNER JOIN sync_clinics c ON fp.klinik_id = c.klinik_id
             WHERE ${masterConds.join(" AND ")}
             ORDER BY fp.klinik_id ASC, fp.Detail ASC
             LIMIT ${pageSize} OFFSET ${offset}`,
            masterParams
          )
        : [];

    const pemakaianObat =
      tab === "pemakaian"
        ? await queryRows<RowDataPacket>(
            `SELECT
               klinik_id,
               nama_klinik,
               DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal,
               ItemID,
               nama_obat,
               satuan,
               total_qty,
               total_nilai
             FROM vw_pemakaian_obat
             WHERE ${usageConds.join(" AND ")}
             ORDER BY tanggal DESC, total_qty DESC
             LIMIT ${pageSize} OFFSET ${offset}`,
            usageParams
          )
        : [];

    const clinics = await queryRows<RowDataPacket>(
      `SELECT klinik_id, nama_klinik FROM sync_clinics ORDER BY klinik_id`
    );

    const activeTotal = tab === "master" ? masterTotal : usageTotal;
    return NextResponse.json({
      masterObat,
      pemakaianObat,
      masterTotal,
      usageTotal,
      clinics,
      pagination: {
        page,
        pageSize,
        total: activeTotal,
        totalPages: Math.max(1, Math.ceil(activeTotal / pageSize)),
      },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal mengambil data obat-obatan", detail }, { status: 500 });
  }
}
