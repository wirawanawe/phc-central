import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { RowDataPacket } from "mysql2/promise";
import { queryRows } from "@/lib/db";

export const dynamic = "force-dynamic";

interface ClinicSecretRow extends RowDataPacket {
  klinik_id: string;
  host: string;
  port: number;
  db_name: string;
  username: string;
  password: string;
  use_ssl: number;
}

export async function POST(req: NextRequest) {
  const started = Date.now();
  const checkedAt = new Date().toISOString();

  try {
    const body = await req.json();

    let host = String(body.host ?? "").trim();
    let port = Number(body.port ?? 1433);
    let dbName = String(body.db_name ?? "").trim();
    let username = String(body.username ?? "").trim();
    let password = body.password !== undefined ? String(body.password) : "";
    let useSsl = body.use_ssl !== undefined ? Boolean(body.use_ssl) : true;

    const lookupId = String(body.klinik_id ?? body.original_klinik_id ?? "").trim();

    // Jika hanya mengirim klinik_id (dari tombol "Cek Koneksi" di tabel)
    // atau password dikosongkan saat mode edit, ambil kredensial tersimpan dari sync_clinics
    if ((!host || !password) && lookupId) {
      const rows = await queryRows<ClinicSecretRow>(
        `SELECT klinik_id, host, port, db_name, username, password, use_ssl
         FROM sync_clinics
         WHERE klinik_id = ?
         LIMIT 1`,
        [lookupId]
      );

      if (rows.length === 0) {
        return NextResponse.json(
          { connected: false, error: `Server klinik '${lookupId}' tidak ditemukan.`, checkedAt },
          { status: 404 }
        );
      }

      const saved = rows[0];
      if (!host) host = saved.host;
      if (!body.port) port = Number(saved.port) || 1433;
      if (!dbName) dbName = saved.db_name;
      if (!username) username = saved.username;
      if (!password) password = saved.password;
      if (body.use_ssl === undefined) useSsl = Boolean(saved.use_ssl);
    }

    if (!host || !dbName || !username || !password) {
      return NextResponse.json(
        {
          connected: false,
          error: "Host, nama database, username, dan password wajib diisi untuk cek koneksi.",
          checkedAt,
        },
        { status: 400 }
      );
    }

    const config: sql.config = {
      server: host,
      port: port || 1433,
      database: dbName,
      user: username,
      password,
      connectionTimeout: 8000,
      requestTimeout: 8000,
      options: {
        encrypt: useSsl,
        trustServerCertificate: true,
        cryptoCredentialsDetails: {
          minVersion: "TLSv1",
          ciphers: "DEFAULT:@SECLEVEL=0",
        },
      },
    };

    const pool = new sql.ConnectionPool(config);
    try {
      await pool.connect();
      const result = await pool
        .request()
        .query("SELECT 1 AS ok, @@SERVERNAME AS server_name, DB_NAME() AS db_name");
      const latencyMs = Date.now() - started;
      const row = result.recordset?.[0] ?? {};

      return NextResponse.json({
        connected: true,
        latencyMs,
        serverName: row.server_name ?? host,
        dbName: row.db_name ?? dbName,
        checkedAt,
      });
    } finally {
      await pool.close().catch(() => {});
    }
  } catch (error) {
    const latencyMs = Date.now() - started;
    const message = error instanceof Error ? error.message : "Koneksi ke SQL Server gagal";
    return NextResponse.json({
      connected: false,
      latencyMs,
      error: message,
      checkedAt,
    });
  }
}
