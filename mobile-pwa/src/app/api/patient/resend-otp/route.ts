import { NextRequest, NextResponse } from "next/server";
import { RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import { createAndSendOtp, ensurePatientAccountTables } from "@/lib/patientAccount";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await ensurePatientAccountTables();
    const body = await req.json();
    const email = String(body.email ?? "").trim().toLowerCase();

    if (!email) {
      return NextResponse.json({ error: "Email wajib diisi." }, { status: 400 });
    }

    const pool = getPool();
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT id, full_name, is_verified FROM patient_accounts WHERE email = ? LIMIT 1`,
      [email]
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: "Email belum terdaftar." }, { status: 404 });
    }

    const otpResult = await createAndSendOtp(email, String(rows[0].full_name));

    return NextResponse.json({
      ok: true,
      sentViaSmtp: otpResult.sentViaSmtp,
      devOtp: otpResult.devOtp,
      message: otpResult.sentViaSmtp
        ? `Kode OTP baru telah dikirim ke ${email}.`
        : "Kode OTP baru berhasil dibuat (mode lokal tanpa SMTP).",
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal mengirim ulang OTP", detail }, { status: 500 });
  }
}
