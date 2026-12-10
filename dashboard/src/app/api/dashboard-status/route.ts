import { NextResponse } from "next/server";
import sql from "mssql";
import { RowDataPacket } from "mysql2/promise";
import { queryRows } from "@/lib/db";
import { setClinicHealthItem } from "@/lib/clinicHealth";

export const dynamic = "force-dynamic";

const MONITORED_TABLES = [
  "UNIT",
  "DOKTER",
  "FAR_PENJAMIN",
  "FAR_PRODUK",
  "PASIEN",
  "KUNJUNGAN",
  "TRANSAKSI",
  "FAR_RESEP",
  "FAR_RESEP_DETAIL",
] as const;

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

interface MysqlCountRow extends RowDataPacket {
  klinik_id: string;
  table_name: string;
  cnt: number;
}

interface TableStat {
  tableName: string;
  syncedRows: number;
  sourceRows: number | null;
  percent: number | null;
}

export interface ClinicDashboardStatus {
  klinik_id: string;
  nama_klinik: string;
  host: string;
  port: number;
  db_name: string;
  is_active: number;
  connected: boolean;
  latencyMs: number;
  serverName: string | null;
  error: string | null;
  totalSyncedRows: number;
  totalSourceRows: number | null;
  overallPercent: number | null;
  tables: TableStat[];
  checkedAt: string;
}

async function getMysqlCountsByClinic(): Promise<Map<string, Map<string, number>>> {
  const unionSql = MONITORED_TABLES.map(
    (tbl) => `SELECT klinik_id, '${tbl}' AS table_name, COUNT(*) AS cnt FROM \`${tbl}\` GROUP BY klinik_id`
  ).join(" UNION ALL ");

  const rows = await queryRows<MysqlCountRow>(unionSql);
  const map = new Map<string, Map<string, number>>();
  for (const r of rows) {
    let tblMap = map.get(r.klinik_id);
    if (!tblMap) {
      tblMap = new Map<string, number>();
      map.set(r.klinik_id, tblMap);
    }
    tblMap.set(r.table_name, Number(r.cnt || 0));
  }
  return map;
}

async function inspectClinic(
  c: ClinicSecretRow,
  mysqlCounts: Map<string, number>
): Promise<ClinicDashboardStatus> {
  const started = Date.now();
  const checkedAt = new Date().toISOString();

  const pool = new sql.ConnectionPool({
    server: c.host,
    port: Number(c.port) || 1433,
    database: c.db_name,
    user: c.username,
    password: c.password,
    connectionTimeout: 8000,
    requestTimeout: 10000,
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
    const inList = MONITORED_TABLES.map((t) => `'${t}'`).join(", ");
    const [infoRes, countRes] = await Promise.all([
      pool.request().query("SELECT @@SERVERNAME AS server_name, DB_NAME() AS db_name"),
      pool.request().query(`
        SELECT t.name AS table_name, CAST(SUM(p.rows) AS BIGINT) AS row_count
        FROM sys.tables t
        INNER JOIN sys.partitions p ON t.object_id = p.object_id
        WHERE p.index_id IN (0, 1)
          AND t.name IN (${inList})
        GROUP BY t.name
      `),
    ]);

    const latencyMs = Date.now() - started;
    const serverName = infoRes.recordset?.[0]?.server_name ?? c.host;
    const dbName = infoRes.recordset?.[0]?.db_name ?? c.db_name;

    const sourceMap = new Map<string, number>();
    for (const r of countRes.recordset ?? []) {
      sourceMap.set(String(r.table_name).toUpperCase(), Number(r.row_count || 0));
    }

    let totalSyncedRows = 0;
    let totalSourceRows = 0;
    const tables: TableStat[] = MONITORED_TABLES.map((tbl) => {
      const synced = mysqlCounts.get(tbl) ?? 0;
      const source = sourceMap.get(tbl.toUpperCase()) ?? 0;
      totalSyncedRows += synced;
      totalSourceRows += source;
      const percent =
        source === 0 ? 100 : Math.min(100, Number(((synced / source) * 100).toFixed(1)));
      return {
        tableName: tbl,
        syncedRows: synced,
        sourceRows: source,
        percent,
      };
    });

    const overallPercent =
      totalSourceRows === 0
        ? 100
        : Math.min(100, Number(((totalSyncedRows / totalSourceRows) * 100).toFixed(1)));

    // Sinkronkan juga ke cache health global untuk Sidebar
    setClinicHealthItem({
      klinik_id: c.klinik_id,
      nama_klinik: c.nama_klinik,
      host: c.host,
      port: Number(c.port) || 1433,
      is_active: c.is_active,
      status: "connected",
      connected: true,
      latencyMs,
      serverName,
      dbName,
      checkedAt,
    });

    return {
      klinik_id: c.klinik_id,
      nama_klinik: c.nama_klinik,
      host: c.host,
      port: Number(c.port) || 1433,
      db_name: c.db_name,
      is_active: c.is_active,
      connected: true,
      latencyMs,
      serverName,
      error: null,
      totalSyncedRows,
      totalSourceRows,
      overallPercent,
      tables,
      checkedAt,
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const errorMsg = err instanceof Error ? err.message : "Gagal terhubung ke SQL Server";

    let totalSyncedRows = 0;
    const tables: TableStat[] = MONITORED_TABLES.map((tbl) => {
      const synced = mysqlCounts.get(tbl) ?? 0;
      totalSyncedRows += synced;
      return {
        tableName: tbl,
        syncedRows: synced,
        sourceRows: null,
        percent: null,
      };
    });

    setClinicHealthItem({
      klinik_id: c.klinik_id,
      nama_klinik: c.nama_klinik,
      host: c.host,
      port: Number(c.port) || 1433,
      is_active: c.is_active,
      status: "failed",
      connected: false,
      latencyMs,
      error: errorMsg,
      checkedAt,
    });

    return {
      klinik_id: c.klinik_id,
      nama_klinik: c.nama_klinik,
      host: c.host,
      port: Number(c.port) || 1433,
      db_name: c.db_name,
      is_active: c.is_active,
      connected: false,
      latencyMs,
      serverName: null,
      error: errorMsg,
      totalSyncedRows,
      totalSourceRows: null,
      overallPercent: null,
      tables,
      checkedAt,
    };
  } finally {
    await pool.close().catch(() => {});
  }
}

export async function GET() {
  try {
    const [clinics, mysqlCountMap] = await Promise.all([
      queryRows<ClinicSecretRow>(
        `SELECT klinik_id, nama_klinik, host, port, db_name, username, password, use_ssl, is_active
         FROM sync_clinics
         ORDER BY klinik_id ASC`
      ),
      getMysqlCountsByClinic(),
    ]);

    const results = await Promise.all(
      clinics.map((c) => inspectClinic(c, mysqlCountMap.get(c.klinik_id) ?? new Map()))
    );

    const connectedCount = results.filter((r) => r.connected).length;
    const totalSyncedAll = results.reduce((sum, r) => sum + r.totalSyncedRows, 0);
    const totalSourceAll = results.reduce((sum, r) => sum + (r.totalSourceRows ?? 0), 0);
    const globalPercent =
      totalSourceAll === 0
        ? 0
        : Math.min(100, Number(((totalSyncedAll / totalSourceAll) * 100).toFixed(1)));

    return NextResponse.json({
      checkedAt: new Date().toISOString(),
      summary: {
        connectedCount,
        totalClinics: results.length,
        totalSyncedRows: totalSyncedAll,
        totalSourceRows: totalSourceAll,
        globalPercent,
      },
      clinics: results,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Gagal mengambil status koneksi & progres data klinik", detail },
      { status: 500 }
    );
  }
}
