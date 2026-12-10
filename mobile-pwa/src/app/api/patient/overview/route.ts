import { NextResponse } from "next/server";
import sql from "mssql";
import { RowDataPacket } from "mysql2/promise";
import { ClinicConnRow, connectBranchSql, queryRows } from "@/lib/db";
import {
  calcAgeLabel,
  formatIsoDate,
  getPatientSession,
} from "@/lib/patientAuth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getPatientSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.records.length === 0) {
      return NextResponse.json({
        profile: {
          nama_pasien: session.nama_pasien,
          email: session.email ?? null,
          tgl_lahir: null,
          usia: "-",
          usia_tahun: null,
          jk: null,
          no_peserta: session.no_peserta || session.identifier,
          no_identitas: session.no_identitas,
          no_telp: null,
          alamat: null,
          kode_pos: null,
          kelurahan: null,
          kecamatan: null,
          kota: null,
          provinsi: null,
          nama_penjamin: "Umum",
          records: [],
        },
        stats: {
          totalKunjungan: 0,
          totalKlinik: 0,
          kunjunganTerakhir: null,
        },
        recentVisits: [],
      });
    }

    const pairClauses = session.records.map(() => "(k.klinik_id = ? AND k.No_MR = ?)").join(" OR ");
    const pairParams = session.records.flatMap((r) => [r.klinik_id, r.No_MR]);

    // 1. Hitung total kunjungan & ambil 5 kunjungan terakhir dari MySQL pusat
    const [countRow] = await queryRows<RowDataPacket>(
      `SELECT COUNT(*) AS total
       FROM KUNJUNGAN k
       WHERE COALESCE(k.gcrecord, 0) = 0
         AND k.Tgl_Batal IS NULL
         AND (${pairClauses})`,
      pairParams
    );

    const recentVisits = await queryRows<RowDataPacket>(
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
       LEFT JOIN UNIT u ON k.Unit_ID = u.Unit_ID AND k.klinik_id = u.klinik_id AND COALESCE(u.gcrecord, 0) = 0
       LEFT JOIN DOKTER d ON k.Dokter_ID = d.Dokter_ID AND k.klinik_id = d.klinik_id AND COALESCE(d.gcrecord, 0) = 0
       LEFT JOIN FAR_PENJAMIN pj ON k.PenjaminKey = pj.PenjaminKey AND k.klinik_id = pj.klinik_id AND COALESCE(pj.gcrecord, 0) = 0
       WHERE COALESCE(k.gcrecord, 0) = 0
         AND k.Tgl_Batal IS NULL
         AND (${pairClauses})
       ORDER BY k.Tgl_Kunjungan DESC
       LIMIT 5`,
      pairParams
    );

    // 2. Ambil profil lengkap pasien dari record pertama (MySQL + fallback wilayah dari SQL Server)
    const primaryRef = session.records[0];
    const [pMysql] = await queryRows<RowDataPacket>(
      `SELECT
         p.Nama_Pasien,
         DATE_FORMAT(p.Tgl_Lahir, '%Y-%m-%d') AS Tgl_Lahir,
         p.JK,
         p.No_KPK,
         p.NoIdentitas,
         p.NoTelp,
         p.Alamat,
         p.KodePos,
         COALESCE(pj.Description, 'Umum') AS nama_penjamin
       FROM PASIEN p
       LEFT JOIN FAR_PENJAMIN pj ON p.PenjaminKey = pj.PenjaminKey AND p.klinik_id = pj.klinik_id AND COALESCE(pj.gcrecord, 0) = 0
       WHERE p.klinik_id = ? AND p.No_MR = ?
       LIMIT 1`,
      [primaryRef.klinik_id, primaryRef.No_MR]
    );

    const profile = {
      nama_pasien: pMysql?.Nama_Pasien || session.nama_pasien,
      email: session.email ?? null,
      tgl_lahir: (pMysql?.Tgl_Lahir as string | null) ?? null,
      usia: calcAgeLabel(pMysql?.Tgl_Lahir),
      usia_tahun: pMysql?.Tgl_Lahir
        ? Math.floor((Date.now() - new Date(pMysql.Tgl_Lahir).getTime()) / (365.25 * 24 * 3600 * 1000))
        : null,
      jk: pMysql?.JK ?? null,
      no_peserta: pMysql?.No_KPK || session.no_peserta || null,
      no_identitas: pMysql?.NoIdentitas || session.no_identitas || null,
      no_telp: (pMysql?.NoTelp as string | null) ?? null,
      alamat: (pMysql?.Alamat as string | null) ?? null,
      kode_pos: (pMysql?.KodePos as string | null) ?? null,
      kelurahan: null as string | null,
      kecamatan: null as string | null,
      kota: null as string | null,
      provinsi: null as string | null,
      nama_penjamin: (pMysql?.nama_penjamin as string) || "Umum",
      records: session.records,
    };

    // Lengkapi alamat wilayah + data detail pasien dari SQL Server cabang utama
    const clinicRows = await queryRows<ClinicConnRow>(
      `SELECT klinik_id, nama_klinik, host, port, db_name, username, password, use_ssl
       FROM sync_clinics WHERE klinik_id = ? LIMIT 1`,
      [primaryRef.klinik_id]
    );

    if (clinicRows.length > 0) {
      let pool: sql.ConnectionPool | null = null;
      try {
        pool = await connectBranchSql(clinicRows[0]);
        const reqSql = pool.request();
        reqSql.input("noMr", sql.VarChar(16), primaryRef.No_MR);
        const resSql = await reqSql.query(`
          SELECT TOP 1
            p.Nama_Pasien, p.Tgl_Lahir, p.JK, p.No_KPK, p.NoIdentitas, p.NoTelp, p.Alamat, p.KodePos,
            kel.Kelurahan_Name AS kelurahan,
            kec.Kecamatan_Name AS kecamatan,
            kot.Kota_Name AS kota,
            pro.Propinsi_Name AS provinsi,
            pj.Description AS nama_penjamin
          FROM PASIEN p
          LEFT JOIN FAR_PENJAMIN pj ON p.PenjaminKey = pj.PenjaminKey
          LEFT JOIN WILAYAH_KELURAHAN kel ON p.Kelurahan_ID = kel.Kelurahan_ID
          LEFT JOIN WILAYAH_KECAMATAN kec ON p.Kecamatan_ID = kec.Kecamatan_ID
          LEFT JOIN WILAYAH_KOTA kot ON p.Kota_ID = kot.Kota_ID
          LEFT JOIN WILAYAH_PROPINSI pro ON p.Propinsi_ID = pro.Propinsi_ID
          WHERE p.No_MR = @noMr
        `);
        const r = resSql.recordset?.[0];
        if (r) {
          if (r.Nama_Pasien) profile.nama_pasien = r.Nama_Pasien;
          const dob = formatIsoDate(r.Tgl_Lahir);
          if (dob) {
            profile.tgl_lahir = dob;
            profile.usia = calcAgeLabel(dob);
            profile.usia_tahun = Math.floor(
              (Date.now() - new Date(dob).getTime()) / (365.25 * 24 * 3600 * 1000)
            );
          }
          if (r.JK !== null && r.JK !== undefined) profile.jk = r.JK;
          if (r.No_KPK) profile.no_peserta = r.No_KPK;
          if (r.NoIdentitas) profile.no_identitas = r.NoIdentitas;
          if (r.NoTelp) profile.no_telp = r.NoTelp;
          if (r.Alamat) profile.alamat = r.Alamat;
          if (r.KodePos) profile.kode_pos = r.KodePos;
          if (r.nama_penjamin) profile.nama_penjamin = r.nama_penjamin;
          profile.kelurahan = r.kelurahan ?? null;
          profile.kecamatan = r.kecamatan ?? null;
          profile.kota = r.kota ?? null;
          profile.provinsi = r.provinsi ?? null;
        }
      } catch {
        // Tetap gunakan data dari MySQL pusat bila cabang sedang offline
      } finally {
        await pool?.close().catch(() => {});
      }
    }

    return NextResponse.json({
      profile,
      stats: {
        totalKunjungan: Number(countRow?.total ?? 0),
        totalKlinik: session.records.length,
        kunjunganTerakhir: recentVisits[0]?.Tgl_Kunjungan ?? null,
      },
      recentVisits,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal memuat beranda pasien", detail }, { status: 500 });
  }
}
