import mysql, { Pool, RowDataPacket } from "mysql2/promise";

declare global {
  // eslint-disable-next-line no-var
  var __phcMysqlPoolV2: Pool | undefined;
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
  if (!global.__phcMysqlPoolV2) {
    global.__phcMysqlPoolV2 = createPool();
  }
  return global.__phcMysqlPoolV2;
}

export async function queryRows<T extends RowDataPacket>(
  sql: string,
  params: (string | number | null)[] = []
): Promise<T[]> {
  const pool = getPool();
  const [rows] = await pool.execute<T[]>(sql, params);
  return rows;
}
