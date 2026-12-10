import crypto from "crypto";
import sql from "mssql";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { ClinicConnRow, connectBranchSql, getPool, queryRows } from "@/lib/db";
import { sendOtpEmail, SendOtpResult } from "@/lib/mailer";
import { PatientRecordRef } from "@/lib/patientAuth";

declare global {
  // eslint-disable-next-line no-var
  var __phcPatientTablesReady: boolean | undefined;
}

export async function ensurePatientAccountTables(): Promise<void> {
  if (global.__phcPatientTablesReady) return;
  const pool = getPool();
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS patient_accounts (
      id                  INT          NOT NULL AUTO_INCREMENT,
      email               VARCHAR(150) NOT NULL,
      password_hash       VARCHAR(255) NOT NULL,
      full_name           VARCHAR(100) NOT NULL,
      phone               VARCHAR(30)  NULL,
      identifier          VARCHAR(60)  NOT NULL,
      is_verified         TINYINT(1)   NOT NULL DEFAULT 0,
      linked_records_json JSON         NULL,
      last_login_at       DATETIME     NULL,
      created_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_patient_accounts_email (email),
      KEY idx_patient_accounts_identifier (identifier)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS patient_otps (
      id          BIGINT       NOT NULL AUTO_INCREMENT,
      email       VARCHAR(150) NOT NULL,
      otp_code    VARCHAR(6)   NOT NULL,
      expires_at  DATETIME     NOT NULL,
      used_at     DATETIME     NULL,
      created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_patient_otps_email (email, created_at DESC)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  global.__phcPatientTablesReady = true;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, "hex");
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export interface ResolvedPatientRme {
  records: PatientRecordRef[];
  nama_pasien: string | null;
  no_peserta: string | null;
  no_identitas: string | null;
}

interface MysqlPatientMatch extends RowDataPacket {
  klinik_id: string;
  nama_klinik: string;
  No_MR: string;
  Nama_Pasien: string;
  No_KPK: string | null;
  NoIdentitas: string | null;
}

/**
 * Mencari & menautkan data RME pasien dari MySQL pusat + seluruh SQL Server klinik aktif
 * berdasarkan No. Peserta (No_KPK) atau No. Identitas (NIK).
 */
export async function resolvePatientRme(identifier: string): Promise<ResolvedPatientRme> {
  const clean = identifier.trim();
  const foundMap = new Map<string, PatientRecordRef>();
  let namaPasien: string | null = null;
  let noPeserta: string | null = null;
  let noIdentitas: string | null = null;

  if (!clean) {
    return { records: [], nama_pasien: null, no_peserta: null, no_identitas: null };
  }

  // 1. Cari di MySQL pusat terlebih dahulu
  const mysqlMatches = await queryRows<MysqlPatientMatch>(
    `SELECT DISTINCT
       p.klinik_id,
       c.nama_klinik,
       p.No_MR,
       p.Nama_Pasien,
       p.No_KPK,
       p.NoIdentitas
     FROM PASIEN p
     INNER JOIN sync_clinics c ON p.klinik_id = c.klinik_id
     WHERE COALESCE(p.gcrecord, 0) = 0
       AND (TRIM(COALESCE(p.No_KPK, '')) = ? OR TRIM(COALESCE(p.NoIdentitas, '')) = ?)`,
    [clean, clean]
  );

  for (const row of mysqlMatches) {
    foundMap.set(`${row.klinik_id}::${row.No_MR}`, {
      klinik_id: row.klinik_id,
      nama_klinik: row.nama_klinik,
      No_MR: row.No_MR,
    });
    if (!namaPasien && row.Nama_Pasien) namaPasien = row.Nama_Pasien;
    if (!noPeserta && row.No_KPK) noPeserta = row.No_KPK;
    if (!noIdentitas && row.NoIdentitas) noIdentitas = row.NoIdentitas;
  }

  // 2. Fallback/lengkapi dengan pencarian paralel di semua SQL Server cabang aktif
  if (foundMap.size === 0) {
    const clinics = await queryRows<ClinicConnRow>(
      `SELECT klinik_id, nama_klinik, host, port, db_name, username, password, use_ssl
       FROM sync_clinics
       WHERE is_active = 1`
    );

    await Promise.all(
      clinics.map(async (c) => {
        let pool: sql.ConnectionPool | null = null;
        try {
          pool = await connectBranchSql(c);
          const r = pool.request();
          r.input("ident", sql.VarChar(60), clean);
          const res = await r.query(`
            SELECT TOP 3
              No_MR, Nama_Pasien, No_KPK, NoIdentitas
            FROM PASIEN
            WHERE COALESCE(GcRecord, 0) = 0
              AND (LTRIM(RTRIM(COALESCE(No_KPK, ''))) = @ident
                OR LTRIM(RTRIM(COALESCE(NoIdentitas, ''))) = @ident)
          `);
          for (const row of res.recordset ?? []) {
            foundMap.set(`${c.klinik_id}::${row.No_MR}`, {
              klinik_id: c.klinik_id,
              nama_klinik: c.nama_klinik,
              No_MR: String(row.No_MR),
            });
            if (!namaPasien && row.Nama_Pasien) namaPasien = String(row.Nama_Pasien);
            if (!noPeserta && row.No_KPK) noPeserta = String(row.No_KPK);
            if (!noIdentitas && row.NoIdentitas) noIdentitas = String(row.NoIdentitas);
          }
        } catch {
          // Abaikan cabang offline
        } finally {
          await pool?.close().catch(() => {});
        }
      })
    );
  }

  return {
    records: Array.from(foundMap.values()),
    nama_pasien: namaPasien,
    no_peserta: noPeserta,
    no_identitas: noIdentitas,
  };
}

export async function createAndSendOtp(email: string, fullName: string): Promise<SendOtpResult> {
  await ensurePatientAccountTables();
  const otpCode = String(crypto.randomInt(100000, 1000000));
  const pool = getPool();

  // Invalidasi OTP lama yang belum dipakai
  await pool.execute<ResultSetHeader>(
    `UPDATE patient_otps SET used_at = NOW() WHERE email = ? AND used_at IS NULL`,
    [email]
  );

  // Simpan OTP baru (berlaku 10 menit)
  await pool.execute<ResultSetHeader>(
    `INSERT INTO patient_otps (email, otp_code, expires_at)
     VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))`,
    [email, otpCode]
  );

  return sendOtpEmail(email, fullName, otpCode);
}
