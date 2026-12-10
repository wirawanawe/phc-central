import { NextRequest, NextResponse } from "next/server";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import {
  createAndSendOtp,
  ensurePatientAccountTables,
  hashPassword,
  resolvePatientRme,
} from "@/lib/patientAccount";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await ensurePatientAccountTables();
    const body = await req.json();

    const full_name = String(body.full_name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const phone = String(body.phone ?? "").trim();
    const identifier = String(body.identifier ?? "").trim();
    const password = String(body.password ?? "");

    if (!full_name || !email || !identifier || !password) {
      return NextResponse.json(
        { error: "Nama lengkap, email, No. Peserta/NIK, dan password wajib diisi." },
        { status: 400 }
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Format email tidak valid." }, { status: 400 });
    }

    if (identifier.length < 4) {
      return NextResponse.json(
        { error: "No. Peserta atau No. Identitas (NIK) minimal 4 karakter." },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json({ error: "Password minimal 6 karakter." }, { status: 400 });
    }

    const pool = getPool();
    const [existingRows] = await pool.execute<RowDataPacket[]>(
      `SELECT id, is_verified FROM patient_accounts WHERE email = ? LIMIT 1`,
      [email]
    );

    if (existingRows.length > 0 && Number(existingRows[0].is_verified) === 1) {
      return NextResponse.json(
        { error: "Email ini sudah terdaftar dan terverifikasi. Silakan langsung login." },
        { status: 409 }
      );
    }

    // Otomatis mencari & menautkan data RME pasien dari MySQL pusat / SQL Server cabang
    const rme = await resolvePatientRme(identifier);
    const passwordHash = hashPassword(password);
    const linkedJson = JSON.stringify(rme.records);

    if (existingRows.length > 0) {
      // Timpa registrasi lama yang belum diverifikasi
      await pool.execute<ResultSetHeader>(
        `UPDATE patient_accounts
         SET password_hash = ?, full_name = ?, phone = ?, identifier = ?, linked_records_json = ?
         WHERE id = ?`,
        [passwordHash, rme.nama_pasien || full_name, phone || null, identifier, linkedJson, existingRows[0].id]
      );
    } else {
      await pool.execute<ResultSetHeader>(
        `INSERT INTO patient_accounts
           (email, password_hash, full_name, phone, identifier, is_verified, linked_records_json)
         VALUES (?, ?, ?, ?, ?, 0, ?)`,
        [email, passwordHash, rme.nama_pasien || full_name, phone || null, identifier, linkedJson]
      );
    }

    const otpResult = await createAndSendOtp(email, rme.nama_pasien || full_name);

    return NextResponse.json(
      {
        ok: true,
        email,
        rmeLinkedCount: rme.records.length,
        rmePatientName: rme.nama_pasien,
        sentViaSmtp: otpResult.sentViaSmtp,
        devOtp: otpResult.devOtp,
        message: otpResult.sentViaSmtp
          ? `Kode OTP 6 digit telah dikirim ke ${email}.`
          : `Kode OTP berhasil dibuat (mode lokal tanpa SMTP).`,
      },
      { status: 201 }
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal memproses registrasi", detail }, { status: 500 });
  }
}
