import { NextRequest, NextResponse } from "next/server";
import { RowDataPacket } from "mysql2/promise";
import { queryRows } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawKlinik = searchParams.get("klinikId");
    const klinikId = rawKlinik && rawKlinik !== "ALL" ? rawKlinik.trim() : null;

    const wmPage = Math.max(1, Number(searchParams.get("wmPage") ?? 1) || 1);
    const wmPageSize = Math.min(Math.max(Number(searchParams.get("wmPageSize") ?? 10) || 10, 5), 100);
    const wmOffset = (wmPage - 1) * wmPageSize;

    const logPage = Math.max(1, Number(searchParams.get("logPage") ?? 1) || 1);
    const logPageSize = Math.min(Math.max(Number(searchParams.get("logPageSize") ?? 10) || 10, 5), 100);
    const logOffset = (logPage - 1) * logPageSize;

    const whereSql = klinikId ? "WHERE klinik_id = ?" : "";
    const filterParams = klinikId ? [klinikId] : [];

    const [wmCountRow] = await queryRows<RowDataPacket>(
      `SELECT COUNT(*) AS total FROM vw_sync_monitor ${whereSql}`,
      filterParams
    );

    const watermarks = await queryRows<RowDataPacket>(
      `SELECT klinik_id, nama_klinik, host, port, db_name, is_active,
              table_name, last_synced_at, last_status, rows_affected,
              error_message, updated_at
       FROM vw_sync_monitor
       ${whereSql}
       ORDER BY klinik_id ASC, table_name ASC
       LIMIT ${wmPageSize} OFFSET ${wmOffset}`,
      filterParams
    );

    const [logCountRow] = await queryRows<RowDataPacket>(
      `SELECT COUNT(*) AS total FROM sync_logs ${whereSql}`,
      filterParams
    );

    const recentLogs = await queryRows<RowDataPacket>(
      `SELECT id, cycle_id, klinik_id, table_name, sync_mode, started_at,
              finished_at, duration_ms, status, rows_fetched, rows_affected, error_message
       FROM sync_logs
       ${whereSql}
       ORDER BY id DESC
       LIMIT ${logPageSize} OFFSET ${logOffset}`,
      filterParams
    );

    return NextResponse.json({
      watermarks,
      wmTotal: Number(wmCountRow?.total ?? 0),
      recentLogs,
      logTotal: Number(logCountRow?.total ?? 0),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown database error";
    return NextResponse.json(
      { error: "Gagal mengambil data Sync Monitor dari MySQL", detail: message },
      { status: 500 }
    );
  }
}
