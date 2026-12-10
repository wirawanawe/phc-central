import { NextRequest, NextResponse } from "next/server";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool, queryRows } from "@/lib/db";
import { ensureUsersTable, getSessionUser, hashPassword } from "@/lib/auth";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES = new Set(["ADMIN", "OPERATOR", "VIEWER"]);

export async function GET(req: NextRequest) {
  try {
    await ensureUsersTable();
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") ?? "").trim();
    const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
    const pageSize = Math.min(Math.max(Number(searchParams.get("pageSize") ?? 10) || 10, 5), 100);
    const offset = (page - 1) * pageSize;

    const whereSql = q ? "WHERE username LIKE ? OR full_name LIKE ?" : "";
    const params = q ? [`%${q}%`, `%${q}%`] : [];

    const [countRow] = await queryRows<RowDataPacket>(
      `SELECT COUNT(*) AS total FROM app_users ${whereSql}`,
      params
    );

    const users = await queryRows<RowDataPacket>(
      `SELECT
         id,
         username,
         full_name,
         role,
         is_active,
         DATE_FORMAT(last_login_at, '%Y-%m-%d %H:%i') AS last_login_at,
         DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at
       FROM app_users
       ${whereSql}
       ORDER BY id ASC
       LIMIT ${pageSize} OFFSET ${offset}`,
      params
    );

    const total = Number(countRow?.total ?? 0);
    return NextResponse.json({
      users,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal memuat daftar user", detail }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureUsersTable();
    const body = await req.json();
    const username = String(body.username ?? "").trim().toLowerCase();
    const full_name = String(body.full_name ?? "").trim();
    const role = String(body.role ?? "OPERATOR").toUpperCase();
    const password = String(body.password ?? "");
    const is_active = body.is_active === false ? 0 : 1;

    if (!username || !full_name || !password) {
      return NextResponse.json(
        { error: "Username, nama lengkap, dan password wajib diisi." },
        { status: 400 }
      );
    }
    if (!/^[a-z0-9._-]{3,50}$/.test(username)) {
      return NextResponse.json(
        { error: "Username minimal 3 karakter (huruf kecil, angka, titik, underscore, atau strip)." },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password minimal 6 karakter." },
        { status: 400 }
      );
    }
    if (!ALLOWED_ROLES.has(role)) {
      return NextResponse.json({ error: "Role tidak valid." }, { status: 400 });
    }

    const pool = getPool();
    await pool.execute<ResultSetHeader>(
      `INSERT INTO app_users (username, full_name, role, password_hash, is_active)
       VALUES (?, ?, ?, ?, ?)`,
      [username, full_name, role, hashPassword(password), is_active]
    );

    return NextResponse.json({ message: `User '${username}' berhasil ditambahkan.` }, { status: 201 });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    const status = detail.includes("Duplicate entry") ? 409 : 500;
    return NextResponse.json(
      { error: status === 409 ? "Username sudah digunakan." : "Gagal menambah user", detail },
      { status }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    await ensureUsersTable();
    const body = await req.json();
    const id = Number(body.id);
    const username = String(body.username ?? "").trim().toLowerCase();
    const full_name = String(body.full_name ?? "").trim();
    const role = String(body.role ?? "OPERATOR").toUpperCase();
    const password = body.password !== undefined ? String(body.password) : "";
    const is_active = body.is_active ? 1 : 0;

    if (!id || !username || !full_name) {
      return NextResponse.json({ error: "ID, username, dan nama lengkap wajib diisi." }, { status: 400 });
    }
    if (!ALLOWED_ROLES.has(role)) {
      return NextResponse.json({ error: "Role tidak valid." }, { status: 400 });
    }
    if (password.trim().length > 0 && password.length < 6) {
      return NextResponse.json({ error: "Password baru minimal 6 karakter." }, { status: 400 });
    }

    const pool = getPool();
    if (password.trim().length > 0) {
      await pool.execute<ResultSetHeader>(
        `UPDATE app_users
         SET username = ?, full_name = ?, role = ?, password_hash = ?, is_active = ?
         WHERE id = ?`,
        [username, full_name, role, hashPassword(password), is_active, id]
      );
    } else {
      await pool.execute<ResultSetHeader>(
        `UPDATE app_users
         SET username = ?, full_name = ?, role = ?, is_active = ?
         WHERE id = ?`,
        [username, full_name, role, is_active, id]
      );
    }

    return NextResponse.json({ message: `User '${username}' berhasil diperbarui.` });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    const status = detail.includes("Duplicate entry") ? 409 : 500;
    return NextResponse.json(
      { error: status === 409 ? "Username sudah digunakan." : "Gagal memperbarui user", detail },
      { status }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureUsersTable();
    const session = await getSessionUser();
    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ error: "Parameter id wajib diisi." }, { status: 400 });
    }
    if (session && session.id === id) {
      return NextResponse.json(
        { error: "Anda tidak dapat menghapus akun yang sedang digunakan untuk login." },
        { status: 400 }
      );
    }

    const pool = getPool();
    await pool.execute<ResultSetHeader>(`DELETE FROM app_users WHERE id = ?`, [id]);
    return NextResponse.json({ message: "User berhasil dihapus." });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal menghapus user", detail }, { status: 500 });
  }
}
