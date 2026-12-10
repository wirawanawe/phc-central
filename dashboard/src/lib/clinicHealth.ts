import sql from "mssql";
import { RowDataPacket } from "mysql2/promise";
import { queryRows } from "@/lib/db";

export interface ClinicHealthItem {
  klinik_id: string;
  nama_klinik: string;
  host: string;
  port: number;
  is_active: number;
  status: "checking" | "connected" | "failed";
  connected: boolean;
  latencyMs?: number;
  serverName?: string;
  dbName?: string;
  error?: string;
  checkedAt: string;
}

export interface ClinicHealthState {
  checking: boolean;
  lastCheckedAt: string | null;
  items: Record<string, ClinicHealthItem>;
}

interface ClinicSecretRow extends RowDataPacket {
  klinik_id: string;
  nama_klinik: string;
  host: string;
  port: number;
  db_name: string;
  username: string;
  password: string;
  use_ssl: number;
  is_active: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __phcClinicHealth: ClinicHealthState | undefined;
  // eslint-disable-next-line no-var
  var __phcClinicHealthPromise: Promise<ClinicHealthState> | null | undefined;
}

export function getClinicHealthState(): ClinicHealthState {
  if (!global.__phcClinicHealth) {
    global.__phcClinicHealth = {
      checking: false,
      lastCheckedAt: null,
      items: {},
    };
  }
  return global.__phcClinicHealth;
}

export function setClinicHealthItem(item: ClinicHealthItem): void {
  const state = getClinicHealthState();
  state.items[item.klinik_id] = item;
  state.lastCheckedAt = item.checkedAt;
}

async function testSingleClinic(c: ClinicSecretRow): Promise<ClinicHealthItem> {
  const started = Date.now();
  const checkedAt = new Date().toISOString();

  const pool = new sql.ConnectionPool({
    server: c.host,
    port: Number(c.port) || 1433,
    database: c.db_name,
    user: c.username,
    password: c.password,
    connectionTimeout: 8000,
    requestTimeout: 8000,
    options: {
      encrypt: Boolean(c.use_ssl),
      trustServerCertificate: true,
      cryptoCredentialsDetails: {
        minVersion: "TLSv1",
        ciphers: "DEFAULT:@SECLEVEL=0",
      },
    },
  });

  try {
    await pool.connect();
    const result = await pool
      .request()
      .query("SELECT 1 AS ok, @@SERVERNAME AS server_name, DB_NAME() AS db_name");
    const row = result.recordset?.[0] ?? {};
    return {
      klinik_id: c.klinik_id,
      nama_klinik: c.nama_klinik,
      host: c.host,
      port: Number(c.port) || 1433,
      is_active: c.is_active,
      status: "connected",
      connected: true,
      latencyMs: Date.now() - started,
      serverName: row.server_name ?? c.host,
      dbName: row.db_name ?? c.db_name,
      checkedAt,
    };
  } catch (err) {
    return {
      klinik_id: c.klinik_id,
      nama_klinik: c.nama_klinik,
      host: c.host,
      port: Number(c.port) || 1433,
      is_active: c.is_active,
      status: "failed",
      connected: false,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "Gagal terhubung ke SQL Server",
      checkedAt,
    };
  } finally {
    await pool.close().catch(() => {});
  }
}

export async function runAllClinicHealthChecks(force = false): Promise<ClinicHealthState> {
  const state = getClinicHealthState();

  // Jika sedang mengecek, tunggu promise yang sama agar tidak dobel
  if (global.__phcClinicHealthPromise) {
    return global.__phcClinicHealthPromise;
  }

  // Jika tidak dipaksa dan baru saja dicek < 60 detik lalu, pakai cache
  if (!force && state.lastCheckedAt) {
    const ageMs = Date.now() - new Date(state.lastCheckedAt).getTime();
    if (ageMs < 60_000 && Object.keys(state.items).length > 0) {
      return state;
    }
  }

  const job = (async () => {
    state.checking = true;
    try {
      const clinics = await queryRows<ClinicSecretRow>(
        `SELECT klinik_id, nama_klinik, host, port, db_name, username, password, use_ssl, is_active
         FROM sync_clinics
         ORDER BY klinik_id ASC`
      );

      // Tandai semua sebagai checking sementara
      const nextItems: Record<string, ClinicHealthItem> = {};
      for (const c of clinics) {
        nextItems[c.klinik_id] = {
          klinik_id: c.klinik_id,
          nama_klinik: c.nama_klinik,
          host: c.host,
          port: Number(c.port) || 1433,
          is_active: c.is_active,
          status: "checking",
          connected: false,
          checkedAt: new Date().toISOString(),
        };
      }
      state.items = nextItems;

      // Tes semua cabang secara paralel
      const results = await Promise.all(clinics.map((c) => testSingleClinic(c)));
      const finalItems: Record<string, ClinicHealthItem> = {};
      for (const r of results) {
        finalItems[r.klinik_id] = r;
      }

      state.items = finalItems;
      state.lastCheckedAt = new Date().toISOString();
      return state;
    } finally {
      state.checking = false;
      global.__phcClinicHealthPromise = null;
    }
  })();

  global.__phcClinicHealthPromise = job;
  return job;
}
