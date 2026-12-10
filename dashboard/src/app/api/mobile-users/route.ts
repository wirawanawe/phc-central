import { NextRequest, NextResponse } from "next/server";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool, queryRows } from "@/lib/db";
import { hashPassword } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function ensurePatientAccountsTable() {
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
}

export async function GET(req: NextRequest) {
  try {
    await ensurePatientAccountsTable();
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") ?? "").trim();
    const verified = searchParams.get("verified") ?? "ALL";
    const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
    const pageSize = Math.min(Math.max(Number(searchParams.get("pageSize") ?? 10) || 10, 5), 100);
    const offset = (page - 1) * pageSize;

    const conds: string[] = ["1 = 1"];
    const params: (string | number)[] = [];

    if (verified === "VERIFIED") {
      conds.push("is_verified = 1");
    } else if (verified === "UNVERIFIED") {
      conds.push("is_verified = 0");
    }

    if (q) {
      conds.push("(email LIKE ? OR full_name LIKE ? OR phone LIKE ? OR identifier LIKE ?)");
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }

    const whereSql = conds.join(" AND ");

    const [countRow] = await queryRows<RowDataPacket>(
      `SELECT COUNT(*) AS total FROM patient_accounts WHERE ${whereSql}`,
      params
    );

    const rows = await queryRows<RowDataPacket>(
      `SELECT
         id,
         email,
         full_name,
         phone,
         identifier,
         is_verified,
         linked_records_json,
         DATE_FORMAT(last_login_at, '%Y-%m-%d %H:%i') AS last_login_at,
         DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at
       FROM patient_accounts
       WHERE ${whereSql}
       ORDER BY id DESC
       LIMIT ${pageSize} OFFSET ${offset}`,
      params
    );

    const users = rows.map((r) => {
      let linkedRecords: { klinik_id: string; nama_klinik: string; No_MR: string }[] = [];
      if (Array.isArray(r.linked_records_json)) {
        linkedRecords = r.linked_records_json;
      } else if (typeof r.linked_records_json === "string" && r.linked_records_json) {
        try {
          linkedRecords = JSON.parse(r.linked_records_json);
        } catch {
          linkedRecords = [];
        }
      }
      return {
        id: r.id,
        email: r.email,
        full_name: r.full_name,
        phone: r.phone,
        identifier: r.identifier,
        is_verified: Number(r.is_verified || 0),
        linked_records: linkedRecords,
        last_login_at: r.last_login_at,
        created_at: r.created_at,
      };
    });

    const total = Number(countRow?.total ?? 0);
    return NextResponse.json({
      users,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Gagal mengambil daftar user mobile", detail },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    await ensurePatientAccountsTable();
    const body = await req.json();
    const id = Number(body.id);
    const full_name = String(body.full_name ?? "").trim();
    const phone = String(body.phone ?? "").trim();
    const identifier = String(body.identifier ?? "").trim();
    const is_verified = body.is_verified ? 1 : 0;
    const password = body.password !== undefined ? String(body.password) : "";

    if (!id || !full_name || !identifier) {
      return NextResponse.json(
        { error: "ID, nama lengkap, dan No. Peserta/NIK wajib diisi." },
        { status: 400 }
      );
    }

    if (password.trim().length > 0 && password.length < 6) {
      return NextResponse.json({ error: "Password baru minimal 6 karakter." }, { status: 400 });
    }

    const pool = getPool();
    if (password.trim().length > 0) {
      await pool.execute<ResultSetHeader>(
        `UPDATE patient_accounts
         SET full_name = ?, phone = ?, identifier = ?, is_verified = ?, password_hash = ?
         WHERE id = ?`,
        [full_name, phone || null, identifier, is_verified, hashPassword(password), id]
      );
    } else {
      await pool.execute<ResultSetHeader>(
        `UPDATE patient_accounts
         SET full_name = ?, phone = ?, identifier = ?, is_verified = ?
         WHERE id = ?`,
        [full_name, phone || null, identifier, is_verified, id]
      );
    }

    return NextResponse.json({ message: `Akun user mobile '${full_name}' berhasil diperbarui.` });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Gagal memperbarui user mobile", detail },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensurePatientAccountsTable();
    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ error: "Parameter id wajib diisi." }, { status: 400 });
    }

    const pool = getPool();
    await pool.execute<ResultSetHeader>(`DELETE FROM patient_accounts WHERE id = ?`, [id]);
    return NextResponse.json({ message: "Akun user mobile berhasil dihapus." });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal menghapus user mobile", detail }, { status: 500 });
  }
}
