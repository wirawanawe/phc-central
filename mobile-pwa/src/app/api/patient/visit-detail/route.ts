import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { RowDataPacket } from "mysql2/promise";
import { ClinicConnRow, connectBranchSql, queryRows } from "@/lib/db";
import { formatIsoDate, getPatientSession } from "@/lib/patientAuth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await getPatientSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const klinikId = (searchParams.get("klinikId") ?? "").trim();
    const kunjunganId = (searchParams.get("kunjunganId") ?? "").trim();

    // Validasi kepemilikan: pastikan klinikId ada di sesi pasien
    const ownerRef = session.records.find((r) => r.klinik_id === klinikId);
    if (!ownerRef || !kunjunganId) {
      return NextResponse.json({ error: "Kunjungan tidak ditemukan." }, { status: 404 });
    }

    const baseRows = await queryRows<RowDataPacket>(
      `SELECT
         k.klinik_id,
         c.nama_klinik,
         k.Kunjungan_ID,
         DATE_FORMAT(k.Tgl_Kunjungan, '%Y-%m-%d %H:%i') AS Tgl_Kunjungan,
         COALESCE(u.Unit_Name, '-') AS nama_poli,
         COALESCE(NULLIF(TRIM(d.FullName), ''), NULLIF(TRIM(d.Dokter_Name), ''), '-') AS nama_dokter,
         COALESCE(pj.Description, 'Umum') AS nama_penjamin,
         k.NoAntrian,
         k.Catatan,
         k.MR_S,
         k.MR_O,
         k.MR_A,
         k.MR_P
       FROM KUNJUNGAN k
       INNER JOIN sync_clinics c ON k.klinik_id = c.klinik_id
       LEFT JOIN UNIT u ON k.Unit_ID = u.Unit_ID AND k.klinik_id = u.klinik_id AND COALESCE(u.gcrecord, 0) = 0
       LEFT JOIN DOKTER d ON k.Dokter_ID = d.Dokter_ID AND k.klinik_id = d.klinik_id AND COALESCE(d.gcrecord, 0) = 0
       LEFT JOIN FAR_PENJAMIN pj ON k.PenjaminKey = pj.PenjaminKey AND k.klinik_id = pj.klinik_id AND COALESCE(pj.gcrecord, 0) = 0
       WHERE k.klinik_id = ? AND k.Kunjungan_ID = ? AND k.No_MR = ?
       LIMIT 1`,
      [klinikId, kunjunganId, ownerRef.No_MR]
    );

    if (baseRows.length === 0) {
      return NextResponse.json({ error: "Data kunjungan tidak ditemukan." }, { status: 404 });
    }

    const base = baseRows[0];

    const mysqlResep = await queryRows<RowDataPacket>(
      `SELECT
         r.NoInvoice AS no_resep,
         DATE_FORMAT(r.TgInvoice, '%Y-%m-%d %H:%i') AS tanggal,
         COALESCE(fp.Detail, TRIM(d.ItemDesc), '-') AS nama_obat,
         COALESCE(d.Qty, 0) AS qty,
         COALESCE(fp.SmallUnit, TRIM(d.Satuan), '-') AS satuan,
         TRIM(CONCAT_WS(' ', NULLIF(d.SIGNA1, ''), NULLIF(d.SIGNA2, ''), NULLIF(d.SIGNA3, ''))) AS signa,
         d.Ket_Etiket AS keterangan
       FROM FAR_RESEP r
       INNER JOIN FAR_RESEP_DETAIL d
         ON r.NoInvoice = d.NoInvoice AND r.klinik_id = d.klinik_id AND COALESCE(d.gcrecord, 0) = 0
       LEFT JOIN FAR_PRODUK fp
         ON d.ItemID = fp.ElementDetailKey AND d.klinik_id = fp.klinik_id AND COALESCE(fp.gcrecord, 0) = 0
       WHERE r.klinik_id = ? AND r.Kunjungan_ID = ? AND COALESCE(r.gcrecord, 0) = 0
       ORDER BY r.NoInvoice ASC, d.NoUrut ASC`,
      [klinikId, kunjunganId]
    );

    const detail = {
      klinik_id: String(base.klinik_id),
      nama_klinik: String(base.nama_klinik),
      Kunjungan_ID: String(base.Kunjungan_ID),
      Tgl_Kunjungan: String(base.Tgl_Kunjungan),
      nama_poli: String(base.nama_poli),
      nama_dokter: String(base.nama_dokter),
      nama_penjamin: String(base.nama_penjamin),
      NoAntrian: base.NoAntrian as number | null,
      MR_S: (base.MR_S as string | null) ?? null,
      MR_O: (base.MR_O as string | null) ?? null,
      MR_A: (base.MR_A as string | null) ?? null,
      MR_P: (base.MR_P as string | null) ?? null,
      diagnosa: [] as { kode_icd: string | null; nama_diagnosa: string; keterangan: string | null }[],
      resep: mysqlResep.map((r) => ({
        no_resep: String(r.no_resep),
        tanggal: r.tanggal ? String(r.tanggal) : null,
        nama_obat: String(r.nama_obat),
        qty: Number(r.qty || 0),
        satuan: String(r.satuan),
        signa: r.signa ? String(r.signa) : null,
        keterangan: r.keterangan ? String(r.keterangan) : null,
      })),
    };

    // Tarik diagnosa ICD, SOAP, dan resep dokter dari SQL Server cabang terkait
    const clinicRows = await queryRows<ClinicConnRow>(
      `SELECT klinik_id, nama_klinik, host, port, db_name, username, password, use_ssl
       FROM sync_clinics WHERE klinik_id = ? LIMIT 1`,
      [klinikId]
    );

    if (clinicRows.length > 0) {
      let pool: sql.ConnectionPool | null = null;
      try {
        pool = await connectBranchSql(clinicRows[0]);

        const kReq = pool.request();
        kReq.input("kunjunganId", sql.VarChar(20), kunjunganId);
        const kRes = await kReq.query(`
          SELECT TOP 1
            COALESCE(NULLIF(LTRIM(RTRIM(d.FullName)), ''), NULLIF(LTRIM(RTRIM(d.Dokter_Name)), '')) AS nama_dokter,
            k.MR_S, k.MR_O, k.MR_A, k.MR_P
          FROM KUNJUNGAN k
          LEFT JOIN DOKTER d ON k.Dokter_ID = d.Dokter_ID
          WHERE k.Kunjungan_ID = @kunjunganId
        `);
        const kr = kRes.recordset?.[0];
        if (kr) {
          if (kr.nama_dokter) detail.nama_dokter = kr.nama_dokter;
          if (kr.MR_S) detail.MR_S = kr.MR_S;
          if (kr.MR_O) detail.MR_O = kr.MR_O;
          if (kr.MR_A) detail.MR_A = kr.MR_A;
          if (kr.MR_P) detail.MR_P = kr.MR_P;
        }

        const dReq = pool.request();
        dReq.input("kunjunganId", sql.VarChar(20), kunjunganId);
        const dRes = await dReq.query(`
          SELECT
            icd.ICD AS kode_icd,
            COALESCE(icd.Disease, md.Description, '-') AS nama_diagnosa,
            md.Description AS keterangan
          FROM MR_Diagnosis md
          LEFT JOIN MR_ICD icd ON md.ICD_ID = icd.ID
          WHERE md.Kunjungan_ID = @kunjunganId AND COALESCE(md.gcrecord, 0) = 0
          ORDER BY md.ID ASC
        `);
        detail.diagnosa = (dRes.recordset ?? []).map((r) => ({
          kode_icd: r.kode_icd ?? null,
          nama_diagnosa: r.nama_diagnosa ?? "-",
          keterangan: r.keterangan ?? null,
        }));

        const rReq = pool.request();
        rReq.input("kunjunganId", sql.VarChar(20), kunjunganId);
        const rRes = await rReq.query(`
          SELECT
            r.NoInvoice AS no_resep,
            r.TgInvoice AS tanggal,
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
          WHERE r.Kunjungan_ID = @kunjunganId AND COALESCE(r.GCRecord, 0) = 0
          ORDER BY r.NoInvoice ASC, d.NoUrut ASC
        `);
        if ((rRes.recordset ?? []).length > 0) {
          detail.resep = rRes.recordset.map((r) => ({
            no_resep: String(r.no_resep),
            tanggal: formatIsoDate(r.tanggal, true),
            nama_obat: String(r.nama_obat),
            qty: Number(r.qty || 0),
            satuan: String(r.satuan),
            signa: r.signa && String(r.signa).trim() ? String(r.signa).trim() : null,
            keterangan: r.keterangan ? String(r.keterangan) : null,
          }));
        }
      } catch {
        // Fallback diam ke data MySQL pusat
      } finally {
        await pool?.close().catch(() => {});
      }
    }

    return NextResponse.json({ detail });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal memuat detail kunjungan", detail }, { status: 500 });
  }
}
