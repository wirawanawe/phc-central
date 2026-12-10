import mysql, { Pool, RowDataPacket } from "mysql2/promise";
import sql from "mssql";

declare global {
  // eslint-disable-next-line no-var
  var __phcPwaMysqlPool: Pool | undefined;
}

function createPool(): Pool {
  const useSsl = (process.env.MYSQL_USE_SSL ?? "false").toLowerCase() === "true";
  const allowPublicKeyRetrieval =
    (process.env.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL ?? (!useSsl ? "true" : "false")).toLowerCase() ===
    "true";

  return mysql.createPool({
    host: process.env.MYSQL_HOST ?? "127.0.0.1",
    port: Number(process.env.MYSQL_PORT ?? "3306"),
    database: process.env.MYSQL_DATABASE ?? "phc_central",
    user: process.env.MYSQL_USER ?? "phc_app",
    password: process.env.MYSQL_PASSWORD ?? "phc_app_secret",
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    dateStrings: true,
    allowPublicKeyRetrieval,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
  } as mysql.PoolOptions);
}

export function getPool(): Pool {
  if (!global.__phcPwaMysqlPool) {
    global.__phcPwaMysqlPool = createPool();
  }
  return global.__phcPwaMysqlPool;
}

export async function queryRows<T extends RowDataPacket>(
  sqlText: string,
  params: (string | number | null)[] = []
): Promise<T[]> {
  const pool = getPool();
  const [rows] = await pool.execute<T[]>(sqlText, params);
  return rows;
}

export interface ClinicConnRow extends RowDataPacket {
  klinik_id: string;
  nama_klinik: string;
  host: string;
  port: number;
  db_name: string;
  username: string;
  password: string;
  use_ssl: number;
}

export async function connectBranchSql(c: ClinicConnRow): Promise<sql.ConnectionPool> {
  const pool = new sql.ConnectionPool({
    server: c.host,
    port: Number(c.port) || 1433,
    database: c.db_name,
    user: c.username,
    password: c.password,
    connectionTimeout: 7000,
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
  await pool.connect();
  return pool;
}
