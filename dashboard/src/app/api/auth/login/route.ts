import { NextRequest, NextResponse } from "next/server";
import { RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";
import {
  ensureUsersTable,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

interface UserRow extends RowDataPacket {
  id: number;
  username: string;
  full_name: string;
  role: "ADMIN" | "OPERATOR" | "VIEWER";
  password_hash: string;
  is_active: number;
}

export async function POST(req: NextRequest) {
  try {
    await ensureUsersTable();
    const body = await req.json();
    const username = String(body.username ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");

    if (!username || !password) {
      return NextResponse.json(
        { error: "Username dan password wajib diisi." },
        { status: 400 }
      );
    }

    const pool = getPool();
    const [rows] = await pool.execute<UserRow[]>(
      `SELECT id, username, full_name, role, password_hash, is_active
       FROM app_users
       WHERE username = ?
       LIMIT 1`,
      [username]
    );

    const user = rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      return NextResponse.json(
        { error: "Username atau password salah." },
        { status: 401 }
      );
    }

    if (!user.is_active) {
      return NextResponse.json(
        { error: "Akun Anda sedang dinonaktifkan. Hubungi Administrator." },
        { status: 403 }
      );
    }

    await pool.execute(`UPDATE app_users SET last_login_at = NOW() WHERE id = ?`, [user.id]);

    const token = signSessionToken({
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      role: user.role,
    });

    const res = NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        role: user.role,
      },
    });

    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE === "true",
      path: "/",
      maxAge: 60 * 60 * 24,
    });

    return res;
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Gagal memproses login", detail }, { status: 500 });
  }
}
