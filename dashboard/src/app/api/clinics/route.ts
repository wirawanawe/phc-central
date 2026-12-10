import { NextRequest, NextResponse } from "next/server";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool, queryRows } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // Password tidak dikirim dalam bentuk plaintext ke frontend
    const clinics = await queryRows<RowDataPacket>(
      `SELECT
         klinik_id,
         nama_klinik,
         host,
         port,
         db_name,
         username,
         use_ssl,
         is_active,
         DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at,
         DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i') AS updated_at
       FROM sync_clinics
       ORDER BY klinik_id ASC`
    );
    return NextResponse.json({ clinics });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal mengambil daftar server klinik", detail }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const klinik_id = String(body.klinik_id ?? "").trim().toUpperCase();
    const nama_klinik = String(body.nama_klinik ?? "").trim();
    const host = String(body.host ?? "").trim();
    const port = Number(body.port ?? 1433);
    const db_name = String(body.db_name ?? "").trim();
    const username = String(body.username ?? "").trim();
    const password = String(body.password ?? "");
    const use_ssl = body.use_ssl ? 1 : 0;
    const is_active = body.is_active === false ? 0 : 1;

    if (!klinik_id || !nama_klinik || !host || !db_name || !username || !password) {
      return NextResponse.json(
        { error: "Semua field wajib diisi (klinik_id, nama_klinik, host, db_name, username, password)." },
        { status: 400 }
      );
    }

    if (!/^[A-Z0-9_-]{2,20}$/.test(klinik_id)) {
      return NextResponse.json(
        { error: "klinik_id harus 2-20 karakter (huruf kapital, angka, tanda - atau _)." },
        { status: 400 }
      );
    }

    const pool = getPool();
    await pool.execute<ResultSetHeader>(
      `INSERT INTO sync_clinics
         (klinik_id, nama_klinik, host, port, db_name, username, password, use_ssl, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [klinik_id, nama_klinik, host, port || 1433, db_name, username, password, use_ssl, is_active]
    );

    return NextResponse.json({ message: `Server klinik ${klinik_id} berhasil ditambahkan.` }, { status: 201 });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    const status = detail.includes("Duplicate entry") ? 409 : 500;
    return NextResponse.json({ error: "Gagal menambahkan server klinik", detail }, { status });
  }
}

const CLINIC_DATA_TABLES = [
  "sync_logs",
  "UNIT",
  "DOKTER",
  "FAR_PENJAMIN",
  "PERUSAHAAN",
  "ITEM_PRODUK",
  "FAR_PRODUK",
  "PaymentType",
  "MR_ICD",
  "PASIEN",
  "KUNJUNGAN",
  "MR_Diagnosis",
  "TRANSAKSI",
  "TRANSAKSI_DETAIL",
  "Payment",
  "FAR_RESEP",
  "FAR_RESEP_DETAIL",
  "Far_Payment",
] as const;

export async function PUT(req: NextRequest) {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    const body = await req.json();
    const klinik_id = String(body.klinik_id ?? "").trim().toUpperCase();
    const original_klinik_id = String(body.original_klinik_id ?? klinik_id).trim().toUpperCase();
    const nama_klinik = String(body.nama_klinik ?? "").trim();
    const host = String(body.host ?? "").trim();
    const port = Number(body.port ?? 1433);
    const db_name = String(body.db_name ?? "").trim();
    const username = String(body.username ?? "").trim();
    const password = body.password !== undefined ? String(body.password) : "";
    const use_ssl = body.use_ssl ? 1 : 0;
    const is_active = body.is_active ? 1 : 0;

    if (!klinik_id || !original_klinik_id || !nama_klinik || !host || !db_name || !username) {
      return NextResponse.json(
        { error: "Field wajib tidak boleh kosong." },
        { status: 400 }
      );
    }

    if (!/^[A-Z0-9_-]{2,20}$/.test(klinik_id)) {
      return NextResponse.json(
        { error: "klinik_id harus 2-20 karakter (huruf kapital, angka, tanda - atau _)." },
        { status: 400 }
      );
    }

    await conn.beginTransaction();

    if (password.trim().length > 0) {
      await conn.execute<ResultSetHeader>(
        `UPDATE sync_clinics
         SET klinik_id = ?, nama_klinik = ?, host = ?, port = ?, db_name = ?,
             username = ?, password = ?, use_ssl = ?, is_active = ?
         WHERE klinik_id = ?`,
        [klinik_id, nama_klinik, host, port || 1433, db_name, username, password, use_ssl, is_active, original_klinik_id]
      );
    } else {
      await conn.execute<ResultSetHeader>(
        `UPDATE sync_clinics
         SET klinik_id = ?, nama_klinik = ?, host = ?, port = ?, db_name = ?,
             username = ?, use_ssl = ?, is_active = ?
         WHERE klinik_id = ?`,
        [klinik_id, nama_klinik, host, port || 1433, db_name, username, use_ssl, is_active, original_klinik_id]
      );
    }

    // Jika kode klinik berubah, ikut perbarui klinik_id pada seluruh tabel data & log
    if (original_klinik_id !== klinik_id) {
      for (const table of CLINIC_DATA_TABLES) {
        await conn.execute<ResultSetHeader>(
          `UPDATE \`${table}\` SET klinik_id = ? WHERE klinik_id = ?`,
          [klinik_id, original_klinik_id]
        );
      }
    }

    await conn.commit();

    return NextResponse.json({
      message:
        original_klinik_id !== klinik_id
          ? `Kode klinik berhasil diubah dari ${original_klinik_id} menjadi ${klinik_id}.`
          : `Konfigurasi server ${klinik_id} berhasil diperbarui.`,
    });
  } catch (error) {
    await conn.rollback();
    const detail = error instanceof Error ? error.message : "Unknown error";
    const status = detail.includes("Duplicate entry") ? 409 : 500;
    return NextResponse.json({ error: "Gagal memperbarui server klinik", detail }, { status });
  } finally {
    conn.release();
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const klinikId = (searchParams.get("klinikId") ?? "").trim();
    if (!klinikId) {
      return NextResponse.json({ error: "Parameter klinikId wajib diisi." }, { status: 400 });
    }

    const pool = getPool();
    await pool.execute<ResultSetHeader>(
      `DELETE FROM sync_clinics WHERE klinik_id = ?`,
      [klinikId]
    );

    return NextResponse.json({ message: `Server klinik ${klinikId} berhasil dihapus.` });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal menghapus server klinik", detail }, { status: 500 });
  }
}
