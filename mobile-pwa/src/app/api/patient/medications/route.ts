import { NextResponse } from "next/server";
import sql from "mssql";
import { RowDataPacket } from "mysql2/promise";
import { ClinicConnRow, connectBranchSql, queryRows } from "@/lib/db";
import { formatIsoDate, getPatientSession } from "@/lib/patientAuth";

export const dynamic = "force-dynamic";

interface MedicationItem {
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

export async function GET() {
  try {
    const session = await getPatientSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (session.records.length === 0) {
      return NextResponse.json({ items: [] });
    }

    const pairClauses = session.records.map(() => "(r.klinik_id = ? AND r.No_MR = ?)").join(" OR ");
    const pairParams = session.records.flatMap((r) => [r.klinik_id, r.No_MR]);

    // 1. Ambil dari FAR_RESEP MySQL pusat
    const mysqlMeds = await queryRows<RowDataPacket>(
      `SELECT
         r.klinik_id,
         c.nama_klinik,
         r.NoInvoice AS no_resep,
         r.Kunjungan_ID AS kunjungan_id,
         DATE_FORMAT(r.TgInvoice, '%Y-%m-%d %H:%i') AS tanggal,
         COALESCE(NULLIF(TRIM(r.DokterDesc), ''), '-') AS dokter,
         COALESCE(fp.Detail, TRIM(d.ItemDesc), '-') AS nama_obat,
         COALESCE(d.Qty, 0) AS qty,
         COALESCE(fp.SmallUnit, TRIM(d.Satuan), '-') AS satuan,
         TRIM(CONCAT_WS(' ', NULLIF(d.SIGNA1, ''), NULLIF(d.SIGNA2, ''), NULLIF(d.SIGNA3, ''))) AS signa,
         d.Ket_Etiket AS keterangan
       FROM FAR_RESEP r
       INNER JOIN sync_clinics c ON r.klinik_id = c.klinik_id
       INNER JOIN FAR_RESEP_DETAIL d
         ON r.NoInvoice = d.NoInvoice AND r.klinik_id = d.klinik_id AND COALESCE(d.gcrecord, 0) = 0
       LEFT JOIN FAR_PRODUK fp
         ON d.ItemID = fp.ElementDetailKey AND d.klinik_id = fp.klinik_id AND COALESCE(fp.gcrecord, 0) = 0
       WHERE COALESCE(r.gcrecord, 0) = 0
         AND (${pairClauses})
       ORDER BY r.TgInvoice DESC, d.NoUrut ASC
       LIMIT 100`,
      pairParams
    );

    const items: MedicationItem[] = mysqlMeds.map((m) => ({
      klinik_id: String(m.klinik_id),
      nama_klinik: String(m.nama_klinik),
      no_resep: String(m.no_resep),
      kunjungan_id: m.kunjungan_id ? String(m.kunjungan_id) : null,
      tanggal: String(m.tanggal),
      dokter: String(m.dokter),
      nama_obat: String(m.nama_obat),
      qty: Number(m.qty || 0),
      satuan: String(m.satuan),
      signa: m.signa ? String(m.signa) : null,
      keterangan: m.keterangan ? String(m.keterangan) : null,
    }));

    // 2. Jika MySQL belum memiliki resep farmasi untuk pasien ini, cek Resep Dokter di SQL Server cabang
    if (items.length === 0) {
      const clinicIds = session.records.map((r) => r.klinik_id);
      const inPlaceholders = clinicIds.map(() => "?").join(",");
      const clinicRows = await queryRows<ClinicConnRow>(
        `SELECT klinik_id, nama_klinik, host, port, db_name, username, password, use_ssl
         FROM sync_clinics WHERE klinik_id IN (${inPlaceholders})`,
        clinicIds
      );

      await Promise.all(
        clinicRows.map(async (c) => {
          const ref = session.records.find((r) => r.klinik_id === c.klinik_id);
          if (!ref) return;
          let pool: sql.ConnectionPool | null = null;
          try {
            pool = await connectBranchSql(c);
            const r = pool.request();
            r.input("noMr", sql.VarChar(16), ref.No_MR);
            const res = await r.query(`
              SELECT TOP 60
                r.NoInvoice AS no_resep,
                r.Kunjungan_ID AS kunjungan_id,
                r.TgInvoice AS tanggal,
                COALESCE(NULLIF(LTRIM(RTRIM(r.DokterDesc)), ''), '-') AS dokter,
                COALESCE(fp.Detail, d.ItemDesc, '-') AS nama_obat,
                COALESCE(d.Qty, 0) AS qty,
                COALESCE(fp.SmallUnit, d.Satuan, '-') AS satuan,
                LTRIM(RTRIM(
                  COALESCE(d.SIGNA1, '') + ' ' + COALESCE(d.SIGNA2, '') + ' ' + COALESCE(d.SIGNA3, '')
                )) AS signa,
                d.Ket_Etiket AS keterangan
              FROM Resep r
              INNER JOIN Resep_Detail d ON r.NoInvoice = d.NoInvoice AND COALESCE(d.GCRecord, 0) = 0
              LEFT JOIN FAR_PRODUK fp ON d.ItemID = fp.ElementDetailKey
              WHERE r.PasienMR = @noMr AND COALESCE(r.GCRecord, 0) = 0
              ORDER BY r.TgInvoice DESC, d.NoUrut ASC
            `);
            for (const row of res.recordset ?? []) {
              items.push({
                klinik_id: c.klinik_id,
                nama_klinik: c.nama_klinik,
                no_resep: String(row.no_resep),
                kunjungan_id: row.kunjungan_id ? String(row.kunjungan_id) : null,
                tanggal: formatIsoDate(row.tanggal, true) ?? "-",
                dokter: String(row.dokter),
                nama_obat: String(row.nama_obat),
                qty: Number(row.qty || 0),
                satuan: String(row.satuan),
                signa: row.signa && String(row.signa).trim() ? String(row.signa).trim() : null,
                keterangan: row.keterangan ? String(row.keterangan) : null,
              });
            }
          } catch {
            // Lewati jika cabang offline
          } finally {
            await pool?.close().catch(() => {});
          }
        })
      );
    }

    return NextResponse.json({ items });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal memuat daftar obat pasien", detail }, { status: 500 });
  }
}
