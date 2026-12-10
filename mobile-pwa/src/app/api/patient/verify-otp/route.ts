import { NextRequest, NextResponse } from "next/server";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import {
  ensurePatientAccountTables,
  resolvePatientRme,
} from "@/lib/patientAccount";
import {
  PATIENT_COOKIE_NAME,
  PatientRecordRef,
  signPatientSession,
} from "@/lib/patientAuth";

export const dynamic = "force-dynamic";

interface AccountRow extends RowDataPacket {
  id: number;
  email: string;
  full_name: string;
  identifier: string;
  linked_records_json: string | PatientRecordRef[] | null;
}

export async function POST(req: NextRequest) {
  try {
    await ensurePatientAccountTables();
    const body = await req.json();
    const email = String(body.email ?? "").trim().toLowerCase();
    const otpCode = String(body.otp_code ?? "").trim();

    if (!email || !/^\d{6}$/.test(otpCode)) {
      return NextResponse.json(
        { error: "Masukkan 6 digit kode OTP yang dikirim ke email Anda." },
        { status: 400 }
      );
    }

    const pool = getPool();
    const [otpRows] = await pool.execute<RowDataPacket[]>(
      `SELECT id
       FROM patient_otps
       WHERE email = ?
         AND otp_code = ?
         AND used_at IS NULL
         AND expires_at >= NOW()
       ORDER BY id DESC
       LIMIT 1`,
      [email, otpCode]
    );

    if (otpRows.length === 0) {
      return NextResponse.json(
        { error: "Kode OTP tidak valid atau sudah kedaluwarsa. Silakan minta kode baru." },
        { status: 400 }
      );
    }

    await pool.execute<ResultSetHeader>(`UPDATE patient_otps SET used_at = NOW() WHERE id = ?`, [
      otpRows[0].id,
    ]);

    const [accRows] = await pool.execute<AccountRow[]>(
      `SELECT id, email, full_name, identifier, linked_records_json
       FROM patient_accounts
       WHERE email = ?
       LIMIT 1`,
      [email]
    );

    const acc = accRows[0];
    if (!acc) {
      return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });
    }

    // Pastikan data RME tersinkronkan dengan identifier saat registrasi
    let records: PatientRecordRef[] = [];
    if (Array.isArray(acc.linked_records_json)) {
      records = acc.linked_records_json;
    } else if (typeof acc.linked_records_json === "string" && acc.linked_records_json) {
      try {
        records = JSON.parse(acc.linked_records_json);
      } catch {
        records = [];
      }
    }

    let rmeName = acc.full_name;
    let noPeserta: string | null = null;
    let noIdentitas: string | null = null;

    if (records.length === 0) {
      const rme = await resolvePatientRme(acc.identifier);
      records = rme.records;
      if (rme.nama_pasien) rmeName = rme.nama_pasien;
      noPeserta = rme.no_peserta;
      noIdentitas = rme.no_identitas;
    }

    await pool.execute<ResultSetHeader>(
      `UPDATE patient_accounts
       SET is_verified = 1, last_login_at = NOW(), linked_records_json = ?
       WHERE id = ?`,
      [JSON.stringify(records), acc.id]
    );

    const token = signPatientSession({
      account_id: acc.id,
      email: acc.email,
      identifier: acc.identifier,
      nama_pasien: rmeName,
      no_peserta: noPeserta,
      no_identitas: noIdentitas,
      records,
    });

    const res = NextResponse.json({
      ok: true,
      message: "Email berhasil diverifikasi. Selamat datang di PHC Care!",
      rmeLinkedCount: records.length,
    });

    res.cookies.set(PATIENT_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE === "true",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return res;
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal memverifikasi OTP", detail }, { status: 500 });
  }
}
