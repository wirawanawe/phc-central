import { NextRequest, NextResponse } from "next/server";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import {
  createAndSendOtp,
  ensurePatientAccountTables,
  resolvePatientRme,
  verifyPassword,
} from "@/lib/patientAccount";
import {
  PATIENT_COOKIE_NAME,
  signPatientSession,
} from "@/lib/patientAuth";

export const dynamic = "force-dynamic";

interface AccountRow extends RowDataPacket {
  id: number;
  email: string;
  password_hash: string;
  full_name: string;
  identifier: string;
  is_verified: number;
}

export async function POST(req: NextRequest) {
  try {
    await ensurePatientAccountTables();
    const body = await req.json();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email dan password wajib diisi." },
        { status: 400 }
      );
    }

    const pool = getPool();
    const [rows] = await pool.execute<AccountRow[]>(
      `SELECT id, email, password_hash, full_name, identifier, is_verified
       FROM patient_accounts
       WHERE email = ?
       LIMIT 1`,
      [email]
    );

    const acc = rows[0];
    if (!acc || !verifyPassword(password, acc.password_hash)) {
      return NextResponse.json(
        { error: "Email atau password salah." },
        { status: 401 }
      );
    }

    // Jika akun belum verifikasi email, kirim OTP baru dan arahkan ke verifikasi OTP
    if (!acc.is_verified) {
      const otpResult = await createAndSendOtp(acc.email, acc.full_name);
      return NextResponse.json(
        {
          requireOtp: true,
          email: acc.email,
          sentViaSmtp: otpResult.sentViaSmtp,
          devOtp: otpResult.devOtp,
          message: "Akun Anda belum diverifikasi. Silakan masukkan kode OTP yang dikirim ke email Anda.",
        },
        { status: 403 }
      );
    }

    // Otomatis segarkan tautan RME dari No. Peserta / NIK agar data kunjungan terbaru lintas klinik langsung terhubung
    const rme = await resolvePatientRme(acc.identifier);

    await pool.execute<ResultSetHeader>(
      `UPDATE patient_accounts
       SET last_login_at = NOW(), linked_records_json = ?
       WHERE id = ?`,
      [JSON.stringify(rme.records), acc.id]
    );

    const token = signPatientSession({
      account_id: acc.id,
      email: acc.email,
      identifier: acc.identifier,
      nama_pasien: rme.nama_pasien || acc.full_name,
      no_peserta: rme.no_peserta,
      no_identitas: rme.no_identitas,
      records: rme.records,
    });

    const res = NextResponse.json({
      ok: true,
      patient: {
        email: acc.email,
        nama_pasien: rme.nama_pasien || acc.full_name,
        clinicsCount: rme.records.length,
      },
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
    return NextResponse.json({ error: "Gagal memproses login", detail }, { status: 500 });
  }
}
