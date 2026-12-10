import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { RowDataPacket } from "mysql2/promise";
import { queryRows } from "@/lib/db";

export const dynamic = "force-dynamic";

interface ClinicSecretRow extends RowDataPacket {
  klinik_id: string;
  nama_klinik: string;
  host: string;
  port: number;
  db_name: string;
  username: string;
  password: string;
  use_ssl: number;
}

function calcAgeLabel(tglLahirStr: string | null | undefined): string {
  if (!tglLahirStr) return "-";
  const dob = new Date(tglLahirStr);
  if (Number.isNaN(dob.getTime())) return "-";
  const now = new Date();
  let years = now.getFullYear() - dob.getFullYear();
  let months = now.getMonth() - dob.getMonth();
  let days = now.getDate() - dob.getDate();
  if (days < 0) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) return "-";
  if (years === 0) return `${months} bln`;
  return months > 0 ? `${years} thn ${months} bln` : `${years} thn`;
}

function formatDate(val: unknown, withTime = false): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    const iso = val.toISOString();
    return withTime ? iso.slice(0, 16).replace("T", " ") : iso.slice(0, 10);
  }
  const s = String(val);
  return withTime ? s.slice(0, 16).replace("T", " ") : s.slice(0, 10);
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const klinikId = (searchParams.get("klinikId") ?? "").trim();
    const kunjunganId = (searchParams.get("kunjunganId") ?? "").trim();

    if (!klinikId || !kunjunganId) {
      return NextResponse.json(
        { error: "Parameter klinikId dan kunjunganId wajib diisi." },
        { status: 400 }
      );
    }

    // 1. Ambil data dasar kunjungan + pasien dari MySQL pusat
    const baseRows = await queryRows<RowDataPacket>(
      `SELECT
         k.klinik_id,
         c.nama_klinik,
         k.Kunjungan_ID,
         DATE_FORMAT(k.Tgl_Kunjungan, '%Y-%m-%d %H:%i') AS Tgl_Kunjungan,
         k.No_MR,
         COALESCE(p.Nama_Pasien, '-') AS Nama_Pasien,
         DATE_FORMAT(p.Tgl_Lahir, '%Y-%m-%d') AS Tgl_Lahir,
         p.JK,
         COALESCE(NULLIF(k.No_KPK, ''), p.No_KPK) AS No_KPK,
         p.NoIdentitas,
         p.NoTelp,
         p.Alamat,
         p.KodePos,
         COALESCE(u.Unit_Name, '-') AS nama_poli,
         COALESCE(NULLIF(TRIM(d.FullName), ''), NULLIF(TRIM(d.Dokter_Name), ''), '-') AS nama_dokter,
         COALESCE(pj.Description, 'Umum') AS nama_penjamin,
         COALESCE(k.IsBaru, 0) AS IsBaru,
         k.NoAntrian,
         k.Catatan,
         k.MR_S,
         k.MR_O,
         k.MR_A,
         k.MR_P
       FROM KUNJUNGAN k
       INNER JOIN sync_clinics c ON k.klinik_id = c.klinik_id
       LEFT JOIN PASIEN p ON k.No_MR = p.No_MR AND k.klinik_id = p.klinik_id AND COALESCE(p.gcrecord, 0) = 0
       LEFT JOIN UNIT u ON k.Unit_ID = u.Unit_ID AND k.klinik_id = u.klinik_id AND COALESCE(u.gcrecord, 0) = 0
       LEFT JOIN DOKTER d ON k.Dokter_ID = d.Dokter_ID AND k.klinik_id = d.klinik_id AND COALESCE(d.gcrecord, 0) = 0
       LEFT JOIN FAR_PENJAMIN pj ON k.PenjaminKey = pj.PenjaminKey AND k.klinik_id = pj.klinik_id AND COALESCE(pj.gcrecord, 0) = 0
       WHERE k.klinik_id = ? AND k.Kunjungan_ID = ?
       LIMIT 1`,
      [klinikId, kunjunganId]
    );

    if (baseRows.length === 0) {
      return NextResponse.json({ error: "Data kunjungan tidak ditemukan." }, { status: 404 });
    }

    const base = baseRows[0];

    // Ambil resep farmasi dari MySQL pusat sebagai baseline
    const mysqlFarmasiResep = await queryRows<RowDataPacket>(
      `SELECT
         r.NoInvoice,
         DATE_FORMAT(r.TgInvoice, '%Y-%m-%d %H:%i') AS tanggal,
         COALESCE(fp.Detail, TRIM(d.ItemDesc), '-') AS nama_obat,
         COALESCE(d.Qty, 0) AS qty,
         COALESCE(fp.SmallUnit, TRIM(d.Satuan), '-') AS satuan,
         COALESCE(d.Harga, 0) AS harga,
         COALESCE(d.RpNetto, 0) AS subtotal,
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

    const detail: Record<string, unknown> & {
      usia: string;
      kelurahan: string | null;
      kecamatan: string | null;
      kota: string | null;
      provinsi: string | null;
      diagnosa: {
        kode_icd: string | null;
        nama_diagnosa: string;
        keterangan: string | null;
      }[];
      resep: {
        sumber: string;
        no_resep: string;
        tanggal: string | null;
        nama_obat: string;
        qty: number;
        satuan: string;
        harga: number;
        subtotal: number;
        signa: string | null;
        keterangan: string | null;
      }[];
      riwayat_kunjungan: {
        klinik_id: string;
        nama_klinik: string;
        Kunjungan_ID: string;
        Tgl_Kunjungan: string;
        nama_poli: string;
        nama_dokter: string;
        nama_penjamin: string;
        is_current: boolean;
      }[];
      liveSourceLoaded: boolean;
      liveSourceError: string | null;
    } = {
      ...base,
      usia: calcAgeLabel(base.Tgl_Lahir),
      kelurahan: null,
      kecamatan: null,
      kota: null,
      provinsi: null,
      diagnosa: [],
      resep: mysqlFarmasiResep.map((r) => ({
        sumber: "Farmasi",
        no_resep: r.NoInvoice,
        tanggal: r.tanggal,
        nama_obat: r.nama_obat,
        qty: Number(r.qty || 0),
        satuan: r.satuan,
        harga: Number(r.harga || 0),
        subtotal: Number(r.subtotal || 0),
        signa: r.signa || null,
        keterangan: r.keterangan || null,
      })),
      riwayat_kunjungan: [],
      liveSourceLoaded: false,
      liveSourceError: null,
    };

    // 2. Tarik detail lengkap (No_KPK, NoIdentitas, Alamat Wilayah, Diagnosa ICD, Resep Dokter)
    // langsung dari SQL Server klinik terkait untuk 1 kunjungan ini
    const clinicRows = await queryRows<ClinicSecretRow>(
      `SELECT klinik_id, nama_klinik, host, port, db_name, username, password, use_ssl
       FROM sync_clinics
       WHERE klinik_id = ?
       LIMIT 1`,
      [klinikId]
    );

    if (clinicRows.length > 0) {
      const c = clinicRows[0];
      const pool = new sql.ConnectionPool({
        server: c.host,
        port: Number(c.port) || 1433,
        database: c.db_name,
        user: c.username,
        password: c.password,
        connectionTimeout: 8000,
        requestTimeout: 10000,
        options: {
          encrypt: Boolean(c.use_ssl),
          trustServerCertificate: true,
          cryptoCredentialsDetails: {
            minVersion: "TLSv1",
            ciphers: "DEFAULT:@SECLEVEL=0",
          },
        },
      });

      try {
        await pool.connect();

        // 2a. Pasien + Wilayah lengkap + SOAP kunjungan
        const pReq = pool.request();
        pReq.input("kunjunganId", sql.VarChar(20), kunjunganId);
        const pRes = await pReq.query(`
          SELECT TOP 1
            p.Tgl_Lahir,
            p.JK,
            COALESCE(NULLIF(k.No_KPK, ''), p.No_KPK) AS No_KPK,
            p.NoIdentitas,
            p.NoTelp,
            p.Alamat,
            p.KodePos,
            kel.Kelurahan_Name AS kelurahan,
            kec.Kecamatan_Name AS kecamatan,
            kot.Kota_Name AS kota,
            pro.Propinsi_Name AS provinsi,
            COALESCE(NULLIF(LTRIM(RTRIM(d.FullName)), ''), NULLIF(LTRIM(RTRIM(d.Dokter_Name)), '')) AS nama_dokter,
            k.Catatan,
            k.MR_S,
            k.MR_O,
            k.MR_A,
            k.MR_P
          FROM KUNJUNGAN k
          LEFT JOIN PASIEN p ON k.No_MR = p.No_MR
          LEFT JOIN DOKTER d ON k.Dokter_ID = d.Dokter_ID
          LEFT JOIN WILAYAH_KELURAHAN kel ON p.Kelurahan_ID = kel.Kelurahan_ID
          LEFT JOIN WILAYAH_KECAMATAN kec ON p.Kecamatan_ID = kec.Kecamatan_ID
          LEFT JOIN WILAYAH_KOTA kot ON p.Kota_ID = kot.Kota_ID
          LEFT JOIN WILAYAH_PROPINSI pro ON p.Propinsi_ID = pro.Propinsi_ID
          WHERE k.Kunjungan_ID = @kunjunganId
        `);

        const pRow = pRes.recordset?.[0];
        if (pRow) {
          const dob = formatDate(pRow.Tgl_Lahir, false);
          if (dob) {
            detail.Tgl_Lahir = dob;
            detail.usia = calcAgeLabel(dob);
          }
          if (pRow.JK !== null && pRow.JK !== undefined) detail.JK = pRow.JK;
          if (pRow.No_KPK) detail.No_KPK = pRow.No_KPK;
          if (pRow.NoIdentitas) detail.NoIdentitas = pRow.NoIdentitas;
          if (pRow.NoTelp) detail.NoTelp = pRow.NoTelp;
          if (pRow.Alamat) detail.Alamat = pRow.Alamat;
          if (pRow.KodePos) detail.KodePos = pRow.KodePos;
          detail.kelurahan = pRow.kelurahan ?? null;
          detail.kecamatan = pRow.kecamatan ?? null;
          detail.kota = pRow.kota ?? null;
          detail.provinsi = pRow.provinsi ?? null;
          if (pRow.nama_dokter) detail.nama_dokter = pRow.nama_dokter;
          if (pRow.Catatan) detail.Catatan = pRow.Catatan;
          if (pRow.MR_S) detail.MR_S = pRow.MR_S;
          if (pRow.MR_O) detail.MR_O = pRow.MR_O;
          if (pRow.MR_A) detail.MR_A = pRow.MR_A;
          if (pRow.MR_P) detail.MR_P = pRow.MR_P;
        }

        // 2b. Diagnosa dokter (MR_Diagnosis + MR_ICD)
        const dReq = pool.request();
        dReq.input("kunjunganId", sql.VarChar(20), kunjunganId);
        const dRes = await dReq.query(`
          SELECT
            icd.ICD AS kode_icd,
            COALESCE(icd.Disease, md.Description, '-') AS nama_diagnosa,
            md.Description AS keterangan
          FROM MR_Diagnosis md
          LEFT JOIN MR_ICD icd ON md.ICD_ID = icd.ID
          WHERE md.Kunjungan_ID = @kunjunganId
            AND COALESCE(md.gcrecord, 0) = 0
          ORDER BY md.ID ASC
        `);

        detail.diagnosa = (dRes.recordset ?? []).map((r) => ({
          kode_icd: r.kode_icd ?? null,
          nama_diagnosa: r.nama_diagnosa ?? "-",
          keterangan: r.keterangan ?? null,
        }));

        // 2c. Resep Dokter (tabel Resep + Resep_Detail)
        const rReq = pool.request();
        rReq.input("kunjunganId", sql.VarChar(20), kunjunganId);
        const rRes = await rReq.query(`
          SELECT
            r.NoInvoice AS no_resep,
            r.TgInvoice AS tanggal,
            COALESCE(fp.Detail, d.ItemDesc, '-') AS nama_obat,
            COALESCE(d.Qty, 0) AS qty,
            COALESCE(fp.SmallUnit, d.Satuan, '-') AS satuan,
            COALESCE(d.Harga, 0) AS harga,
            COALESCE(d.Jumlah, 0) AS subtotal,
            LTRIM(RTRIM(
              COALESCE(d.SIGNA1, '') + ' ' + COALESCE(d.SIGNA2, '') + ' ' + COALESCE(d.SIGNA3, '')
            )) AS signa,
            d.Ket_Etiket AS keterangan
          FROM Resep r
          INNER JOIN Resep_Detail d ON r.NoInvoice = d.NoInvoice AND COALESCE(d.GCRecord, 0) = 0
          LEFT JOIN FAR_PRODUK fp ON d.ItemID = fp.ElementDetailKey
          WHERE r.Kunjungan_ID = @kunjunganId
            AND COALESCE(r.GCRecord, 0) = 0
          ORDER BY r.NoInvoice ASC, d.NoUrut ASC
        `);

        if ((rRes.recordset ?? []).length > 0) {
          detail.resep = rRes.recordset.map((r) => ({
            sumber: "Resep Dokter",
            no_resep: r.no_resep,
            tanggal: formatDate(r.tanggal, true),
            nama_obat: r.nama_obat,
            qty: Number(r.qty || 0),
            satuan: r.satuan,
            harga: Number(r.harga || 0),
            subtotal: Number(r.subtotal || 0),
            signa: r.signa && String(r.signa).trim() ? String(r.signa).trim() : null,
            keterangan: r.keterangan || null,
          }));
        }

        detail.liveSourceLoaded = true;
      } catch (liveErr) {
        detail.liveSourceError =
          liveErr instanceof Error ? liveErr.message : "Gagal memuat detail live dari SQL Server";
      } finally {
        await pool.close().catch(() => {});
      }
    }

    // 3. Ambil riwayat kunjungan pasien tersebut lintas seluruh klinik (maks 50 terbaru)
    const matchClauses: string[] = ["(k.klinik_id = ? AND k.No_MR = ?)"];
    const matchParams: (string | number)[] = [klinikId, String(base.No_MR ?? "")];

    const nikClean = String(detail.NoIdentitas ?? "").trim();
    if (nikClean.length >= 8) {
      matchClauses.push("TRIM(COALESCE(p.NoIdentitas, '')) = ?");
      matchParams.push(nikClean);
    }

    const kpkClean = String(detail.No_KPK ?? "").trim();
    if (kpkClean.length >= 8) {
      matchClauses.push("TRIM(COALESCE(NULLIF(k.No_KPK, ''), p.No_KPK, '')) = ?");
      matchParams.push(kpkClean);
    }

    const namaClean = String(detail.Nama_Pasien ?? "").trim();
    const dobClean = String(detail.Tgl_Lahir ?? "").trim();
    if (namaClean && namaClean !== "-" && /^\d{4}-\d{2}-\d{2}$/.test(dobClean)) {
      matchClauses.push("(UPPER(TRIM(p.Nama_Pasien)) = UPPER(?) AND DATE(p.Tgl_Lahir) = ?)");
      matchParams.push(namaClean, dobClean);
    }

    const historyRows = await queryRows<RowDataPacket>(
      `SELECT
         k.klinik_id,
         c.nama_klinik,
         k.Kunjungan_ID,
         DATE_FORMAT(k.Tgl_Kunjungan, '%Y-%m-%d %H:%i') AS Tgl_Kunjungan,
         COALESCE(u.Unit_Name, '-') AS nama_poli,
         COALESCE(NULLIF(TRIM(d.FullName), ''), NULLIF(TRIM(d.Dokter_Name), ''), '-') AS nama_dokter,
         COALESCE(pj.Description, 'Umum') AS nama_penjamin
       FROM KUNJUNGAN k
       INNER JOIN sync_clinics c ON k.klinik_id = c.klinik_id
       LEFT JOIN PASIEN p ON k.No_MR = p.No_MR AND k.klinik_id = p.klinik_id AND COALESCE(p.gcrecord, 0) = 0
       LEFT JOIN UNIT u ON k.Unit_ID = u.Unit_ID AND k.klinik_id = u.klinik_id AND COALESCE(u.gcrecord, 0) = 0
       LEFT JOIN DOKTER d ON k.Dokter_ID = d.Dokter_ID AND k.klinik_id = d.klinik_id AND COALESCE(d.gcrecord, 0) = 0
       LEFT JOIN FAR_PENJAMIN pj ON k.PenjaminKey = pj.PenjaminKey AND k.klinik_id = pj.klinik_id AND COALESCE(pj.gcrecord, 0) = 0
       WHERE COALESCE(k.gcrecord, 0) = 0
         AND k.Tgl_Batal IS NULL
         AND (${matchClauses.join(" OR ")})
       ORDER BY k.Tgl_Kunjungan DESC
       LIMIT 50`,
      matchParams
    );

    detail.riwayat_kunjungan = historyRows.map((h) => ({
      klinik_id: String(h.klinik_id),
      nama_klinik: String(h.nama_klinik),
      Kunjungan_ID: String(h.Kunjungan_ID),
      Tgl_Kunjungan: String(h.Tgl_Kunjungan),
      nama_poli: String(h.nama_poli),
      nama_dokter: String(h.nama_dokter),
      nama_penjamin: String(h.nama_penjamin),
      is_current: String(h.klinik_id) === klinikId && String(h.Kunjungan_ID) === kunjunganId,
    }));

    return NextResponse.json({ detail });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Gagal mengambil detail kunjungan", detail },
      { status: 500 }
    );
  }
}
