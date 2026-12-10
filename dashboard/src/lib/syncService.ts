import crypto from "crypto";
import sql from "mssql";
import { PoolConnection, RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";

interface ClinicRow extends RowDataPacket {
  klinik_id: string;
  nama_klinik: string;
  host: string;
  port: number;
  db_name: string;
  username: string;
  password: string;
  use_ssl: number;
}

interface TableSyncConfig {
  tableName: string;
  pkColumns: string[];
  /** Pasangan [sourceColSqlServer, targetColMysql] */
  columns: [string, string][];
  mode: "FULL" | "WINDOW";
  buildWhere?: (cutoffIso: string) => string;
  fromClause?: string;
}

const SYNC_TABLES: TableSyncConfig[] = [
  {
    tableName: "UNIT",
    pkColumns: ["Unit_ID"],
    columns: [
      ["Unit_ID", "Unit_ID"],
      ["Unit_Name", "Unit_Name"],
      ["Unit_Type_ID", "Unit_Type_ID"],
      ["Biaya_Daftar", "Biaya_Daftar"],
      ["Biaya_Dokter", "Biaya_Dokter"],
      ["CreatedDate", "CreatedDate"],
      ["LastModifiedDate", "LastModifiedDate"],
      ["gcrecord", "gcrecord"],
    ],
    mode: "FULL",
  },
  {
    tableName: "DOKTER",
    pkColumns: ["Dokter_ID"],
    columns: [
      ["Dokter_ID", "Dokter_ID"],
      ["Dokter_Name", "Dokter_Name"],
      ["FullName", "FullName"],
      ["Alamat", "Alamat"],
      ["NoTelp", "NoTelp"],
      ["NoSIP", "NoSIP"],
      ["Dr_Aktif", "Dr_Aktif"],
      ["Unit_ID", "Unit_ID"],
      ["isSenin", "isSenin"],
      ["isSelasa", "isSelasa"],
      ["isRabu", "isRabu"],
      ["isKamis", "isKamis"],
      ["isJumat", "isJumat"],
      ["isSabtu", "isSabtu"],
      ["CreatedDate", "CreatedDate"],
      ["LastModifiedDate", "LastModifiedDate"],
      ["gcrecord", "gcrecord"],
    ],
    mode: "FULL",
  },
  {
    tableName: "FAR_PENJAMIN",
    pkColumns: ["PenjaminKey"],
    columns: [
      ["PenjaminKey", "PenjaminKey"],
      ["Description", "Description"],
      ["IsBerlaku", "IsBerlaku"],
      ["gcrecord", "gcrecord"],
    ],
    mode: "FULL",
  },
  {
    tableName: "FAR_PRODUK",
    pkColumns: ["ElementDetailKey"],
    columns: [
      ["ElementDetailKey", "ElementDetailKey"],
      ["Detail", "Detail"],
      ["DetailDescription", "DetailDescription"],
      ["HNA", "HNA"],
      ["HNAJual", "HNAJual"],
      ["SmallUnit", "SmallUnit"],
      ["MediumUnit", "MediumUnit"],
      ["LargeUnit", "LargeUnit"],
      ["Berlaku", "Berlaku"],
      ["GCRecord", "gcrecord"],
      ["KFA_Code", "KFA_Code"],
    ],
    mode: "FULL",
  },
  {
    tableName: "KUNJUNGAN",
    pkColumns: ["Kunjungan_ID"],
    columns: [
      ["Kunjungan_ID", "Kunjungan_ID"],
      ["Tgl_Kunjungan", "Tgl_Kunjungan"],
      ["No_MR", "No_MR"],
      ["Unit_ID", "Unit_ID"],
      ["Dokter_ID", "Dokter_ID"],
      ["PenjaminKey", "PenjaminKey"],
      ["Perusahaan_ID", "Perusahaan_ID"],
      ["No_KPK", "No_KPK"],
      ["Tgl_Keluar", "Tgl_Keluar"],
      ["IsKeluar", "IsKeluar"],
      ["Tgl_Entry", "Tgl_Entry"],
      ["Tgl_Batal", "Tgl_Batal"],
      ["NoAntrian", "NoAntrian"],
      ["IsBaru", "IsBaru"],
      ["Catatan", "Catatan"],
      ["MR_S", "MR_S"],
      ["MR_O", "MR_O"],
      ["MR_A", "MR_A"],
      ["MR_P", "MR_P"],
      ["GcRecord", "gcrecord"],
    ],
    mode: "WINDOW",
    buildWhere: (cutoffIso) =>
      `COALESCE(Tgl_Batal, Tgl_Keluar, Tgl_Entry, Tgl_Kunjungan) >= '${cutoffIso}'`,
  },
  {
    tableName: "PASIEN",
    pkColumns: ["No_MR"],
    columns: [
      ["No_MR", "No_MR"],
      ["Nama_Pasien", "Nama_Pasien"],
      ["Tgl_Lahir", "Tgl_Lahir"],
      ["JK", "JK"],
      ["Alamat", "Alamat"],
      ["Kelurahan_ID", "Kelurahan_ID"],
      ["Kecamatan_ID", "Kecamatan_ID"],
      ["Kota_ID", "Kota_ID"],
      ["Propinsi_ID", "Propinsi_ID"],
      ["KodePos", "KodePos"],
      ["NoTelp", "NoTelp"],
      ["NoIdentitas", "NoIdentitas"],
      ["No_KPK", "No_KPK"],
      ["PenjaminKey", "PenjaminKey"],
      ["Perusahaan_ID", "Perusahaan_ID"],
      ["CreatedDate", "CreatedDate"],
      ["LastModifiedDate", "LastModifiedDate"],
      ["GcRecord", "gcrecord"],
    ],
    mode: "WINDOW",
    buildWhere: (cutoffIso) =>
      `COALESCE(LastModifiedDate, CreatedDate) >= '${cutoffIso}' OR No_MR IN (SELECT DISTINCT No_MR FROM KUNJUNGAN WHERE COALESCE(Tgl_Batal, Tgl_Keluar, Tgl_Entry, Tgl_Kunjungan) >= '${cutoffIso}')`,
  },
  {
    tableName: "TRANSAKSI",
    pkColumns: ["No_Transaksi"],
    columns: [
      ["No_Transaksi", "No_Transaksi"],
      ["Kunjungan_ID", "Kunjungan_ID"],
      ["Tgl_Transaksi", "Tgl_Transaksi"],
      ["No_MR", "No_MR"],
      ["EntryDate", "EntryDate"],
      ["IsClose", "IsClose"],
      ["Diagnosa", "Diagnosa"],
      ["Tgl_Keluar", "Tgl_Keluar"],
      ["Total", "Total"],
      ["TotalPenjamin", "TotalPenjamin"],
      ["TotalPasien", "TotalPasien"],
      ["Tgl_Entry", "Tgl_Entry"],
      ["GcRecord", "gcrecord"],
    ],
    mode: "WINDOW",
    buildWhere: (cutoffIso) =>
      `COALESCE(Tgl_Keluar, Tgl_Entry, EntryDate, Tgl_Transaksi) >= '${cutoffIso}'`,
  },
  {
    tableName: "FAR_RESEP",
    pkColumns: ["NoInvoice"],
    columns: [
      ["NoInvoice", "NoInvoice"],
      ["TgInvoice", "TgInvoice"],
      ["PasienDesc", "PasienDesc"],
      ["PenjaminID", "PenjaminID"],
      ["PenjaminDesc", "PenjaminDesc"],
      ["RpHNA", "RpHNA"],
      ["RpDiskon", "RpDiskon"],
      ["RpInvoice", "RpInvoice"],
      ["DokterID", "DokterID"],
      ["DokterDesc", "DokterDesc"],
      ["CreatedTime", "CreatedTime"],
      ["ModifiedTime", "ModifiedTime"],
      ["JumlahBayar", "JumlahBayar"],
      ["GCRecord", "gcrecord"],
      ["No_MR", "No_MR"],
      ["Kunjungan_ID", "Kunjungan_ID"],
    ],
    mode: "WINDOW",
    buildWhere: (cutoffIso) =>
      `COALESCE(ModifiedTime, CreatedTime, TgInvoice) >= '${cutoffIso}'`,
  },
  {
    tableName: "FAR_RESEP_DETAIL",
    pkColumns: ["NoInvoice", "NoUrut"],
    columns: [
      ["NoInvoice", "NoInvoice"],
      ["NoUrut", "NoUrut"],
      ["ItemID", "ItemID"],
      ["ItemDesc", "ItemDesc"],
      ["Satuan", "Satuan"],
      ["Qty", "Qty"],
      ["Harga", "Harga"],
      ["HNA", "HNA"],
      ["Diskon", "Diskon"],
      ["RpDiskon", "RpDiskon"],
      ["RpNetto", "RpNetto"],
      ["GCRecord", "gcrecord"],
    ],
    mode: "WINDOW",
    fromClause:
      "[FAR_RESEP_DETAIL] AS src INNER JOIN [FAR_RESEP] AS hdr ON src.NoInvoice = hdr.NoInvoice",
    buildWhere: (cutoffIso) =>
      `COALESCE(hdr.ModifiedTime, hdr.CreatedTime, hdr.TgInvoice) >= '${cutoffIso}'`,
  },
];

function formatMysqlDate(val: unknown): unknown {
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    return val.toISOString().slice(0, 19).replace("T", " ");
  }
  return val;
}

function normalizeValue(targetCol: string, val: unknown): unknown {
  if (targetCol === "gcrecord") {
    if (val === null || val === undefined) return 0;
    return Number(val) !== 0 ? 1 : 0;
  }
  if (val === undefined) return null;
  if (val instanceof Date) return formatMysqlDate(val);
  if (typeof val === "boolean") return val ? 1 : 0;
  return val;
}

async function batchUpsert(
  conn: PoolConnection,
  klinikId: string,
  spec: TableSyncConfig,
  records: Record<string, unknown>[],
  batchSize = 250
): Promise<number> {
  if (records.length === 0) return 0;

  const targetCols = ["klinik_id", ...spec.columns.map(([, dst]) => dst)];
  const pkSet = new Set(["klinik_id", ...spec.pkColumns]);
  const nonPkCols = targetCols.filter((c) => !pkSet.has(c));

  const colListSql = targetCols.map((c) => `\`${c}\``).join(", ");
  const updateSql = nonPkCols
    .map((c) => `\`${c}\` = VALUES(\`${c}\`)`)
    .join(", ");

  let totalWritten = 0;
  for (let i = 0; i < records.length; i += batchSize) {
    const chunk = records.slice(i, i + batchSize);
    const rowPlaceholder = `(${targetCols.map(() => "?").join(", ")})`;
    const valuesSql = chunk.map(() => rowPlaceholder).join(", ");
    const flatParams: unknown[] = [];

    for (const row of chunk) {
      flatParams.push(klinikId);
      for (const [srcCol, dstCol] of spec.columns) {
        flatParams.push(normalizeValue(dstCol, row[srcCol]));
      }
    }

    const sqlText = `INSERT INTO \`${spec.tableName}\` (${colListSql}) VALUES ${valuesSql} ON DUPLICATE KEY UPDATE ${updateSql}`;
    await conn.query(sqlText, flatParams);
    totalWritten += chunk.length;
  }
  return totalWritten;
}

export interface TableSyncResult {
  tableName: string;
  status: "SUCCESS" | "FAILED";
  rowsAffected: number;
  durationMs: number;
  error?: string;
}

export interface ClinicSyncResult {
  klinik_id: string;
  nama_klinik: string;
  status: "SUCCESS" | "FAILED";
  tables: TableSyncResult[];
  totalRows: number;
  error?: string;
}

export interface SyncProgressCallbacks {
  onInit?: (info: { cycleId: string; totalClinics: number; totalSteps: number }) => void;
  onStepStart?: (info: { klinikId: string; tableName: string }) => void;
  onStepComplete?: (info: {
    klinikId: string;
    tableName: string;
    rowsAffected: number;
    stepsIncrement?: number;
  }) => void;
}

export async function runDirectSync(
  options?: {
    klinikId?: string;
    daysBack?: number;
  },
  callbacks?: SyncProgressCallbacks
): Promise<{ cycleId: string; daysBack: number; results: ClinicSyncResult[] }> {
  const cycleId = crypto.randomUUID();
  const daysBack = Math.min(Math.max(Number(options?.daysBack ?? 90), 1), 3650);
  const cutoffDate = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000);
  const cutoffIso = cutoffDate.toISOString().slice(0, 19).replace("T", " ");

  const myPool = getPool();
  const myConn = await myPool.getConnection();

  try {
    const clinicSql =
      options?.klinikId && options.klinikId !== "ALL"
        ? "SELECT * FROM sync_clinics WHERE is_active = 1 AND klinik_id = ? ORDER BY klinik_id"
        : "SELECT * FROM sync_clinics WHERE is_active = 1 ORDER BY klinik_id";
    const clinicParams =
      options?.klinikId && options.klinikId !== "ALL" ? [options.klinikId] : [];

    const [clinics] = await myConn.execute<ClinicRow[]>(clinicSql, clinicParams);
    callbacks?.onInit?.({
      cycleId,
      totalClinics: clinics.length,
      totalSteps: clinics.length * SYNC_TABLES.length,
    });
    const results: ClinicSyncResult[] = [];

    for (const clinic of clinics) {
      const clinicResult: ClinicSyncResult = {
        klinik_id: clinic.klinik_id,
        nama_klinik: clinic.nama_klinik,
        status: "SUCCESS",
        tables: [],
        totalRows: 0,
      };

      const msPool = new sql.ConnectionPool({
        server: clinic.host,
        port: Number(clinic.port) || 1433,
        database: clinic.db_name,
        user: clinic.username,
        password: clinic.password,
        connectionTimeout: 15000,
        requestTimeout: 60000,
        options: {
          encrypt: Boolean(clinic.use_ssl),
          trustServerCertificate: true,
          cryptoCredentialsDetails: {
            minVersion: "TLSv1",
            ciphers: "DEFAULT:@SECLEVEL=0",
          },
        },
      });

      try {
        await msPool.connect();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Gagal konek ke SQL Server";
        clinicResult.status = "FAILED";
        clinicResult.error = msg;
        await myConn.execute(
          `INSERT INTO sync_watermarks
             (klinik_id, table_name, last_synced_at, last_status, rows_affected, error_message, updated_at)
           VALUES (?, '__CONNECTION__', NULL, 'FAILED', 0, ?, NOW())
           ON DUPLICATE KEY UPDATE
             last_status = 'FAILED', rows_affected = 0, error_message = VALUES(error_message), updated_at = NOW()`,
          [clinic.klinik_id, msg.slice(0, 2000)]
        );
        await myConn.execute(
          `INSERT INTO sync_logs
             (cycle_id, klinik_id, table_name, sync_mode, started_at, finished_at, duration_ms, status, rows_fetched, rows_affected, error_message)
           VALUES (?, ?, '__CONNECTION__', 'CONNECTION', NOW(), NOW(), 0, 'FAILED', 0, 0, ?)`,
          [cycleId, clinic.klinik_id, msg.slice(0, 2000)]
        );
        results.push(clinicResult);
        callbacks?.onStepComplete?.({
          klinikId: clinic.klinik_id,
          tableName: "__CONNECTION__",
          rowsAffected: 0,
          stepsIncrement: SYNC_TABLES.length,
        });
        continue;
      }

      try {
        // Hapus status error koneksi sebelumnya jika kini berhasil terhubung
        await myConn.execute(
          `DELETE FROM sync_watermarks WHERE klinik_id = ? AND table_name = '__CONNECTION__'`,
          [clinic.klinik_id]
        );

        for (const spec of SYNC_TABLES) {
          callbacks?.onStepStart?.({
            klinikId: clinic.klinik_id,
            tableName: spec.tableName,
          });
          const t0 = Date.now();
          const startedAt = new Date().toISOString().slice(0, 19).replace("T", " ");
          try {
            const aliasPrefix = spec.fromClause ? "src." : "";
            const selectCols = spec.columns
              .map(([src]) => `${aliasPrefix}[${src}]`)
              .join(", ");
            const fromPart = spec.fromClause ?? `[${spec.tableName}]`;
            const wherePart =
              spec.mode === "WINDOW" && spec.buildWhere
                ? ` WHERE ${spec.buildWhere(cutoffIso)}`
                : "";

            const queryStr = `SELECT ${selectCols} FROM ${fromPart}${wherePart}`;
            const msRes = await msPool.request().query(queryStr);
            const records = (msRes.recordset ?? []) as Record<string, unknown>[];

            const written = await batchUpsert(myConn, clinic.klinik_id, spec, records);
            const durationMs = Date.now() - t0;
            const finishedAt = new Date().toISOString().slice(0, 19).replace("T", " ");

            await myConn.execute(
              `INSERT INTO sync_watermarks
                 (klinik_id, table_name, last_synced_at, last_status, rows_affected, error_message, updated_at)
               VALUES (?, ?, NOW(), 'SUCCESS', ?, NULL, NOW())
               ON DUPLICATE KEY UPDATE
                 last_synced_at = NOW(), last_status = 'SUCCESS', rows_affected = VALUES(rows_affected),
                 error_message = NULL, updated_at = NOW()`,
              [clinic.klinik_id, spec.tableName, written]
            );

            await myConn.execute(
              `INSERT INTO sync_logs
                 (cycle_id, klinik_id, table_name, sync_mode, started_at, finished_at, duration_ms, status, rows_fetched, rows_affected, error_message)
               VALUES (?, ?, ?, ?, ?, ?, ?, 'SUCCESS', ?, ?, NULL)`,
              [
                cycleId,
                clinic.klinik_id,
                spec.tableName,
                spec.mode,
                startedAt,
                finishedAt,
                durationMs,
                records.length,
                written,
              ]
            );

            clinicResult.tables.push({
              tableName: spec.tableName,
              status: "SUCCESS",
              rowsAffected: written,
              durationMs,
            });
            clinicResult.totalRows += written;
            callbacks?.onStepComplete?.({
              klinikId: clinic.klinik_id,
              tableName: spec.tableName,
              rowsAffected: written,
              stepsIncrement: 1,
            });
          } catch (tblErr) {
            const durationMs = Date.now() - t0;
            const finishedAt = new Date().toISOString().slice(0, 19).replace("T", " ");
            const errMsg = tblErr instanceof Error ? tblErr.message : "Sync tabel gagal";

            await myConn.execute(
              `INSERT INTO sync_watermarks
                 (klinik_id, table_name, last_synced_at, last_status, rows_affected, error_message, updated_at)
               VALUES (?, ?, NULL, 'FAILED', 0, ?, NOW())
               ON DUPLICATE KEY UPDATE
                 last_status = 'FAILED', rows_affected = 0, error_message = VALUES(error_message), updated_at = NOW()`,
              [clinic.klinik_id, spec.tableName, errMsg.slice(0, 2000)]
            );
            await myConn.execute(
              `INSERT INTO sync_logs
                 (cycle_id, klinik_id, table_name, sync_mode, started_at, finished_at, duration_ms, status, rows_fetched, rows_affected, error_message)
               VALUES (?, ?, ?, ?, ?, ?, ?, 'FAILED', 0, 0, ?)`,
              [
                cycleId,
                clinic.klinik_id,
                spec.tableName,
                spec.mode,
                startedAt,
                finishedAt,
                durationMs,
                errMsg.slice(0, 2000),
              ]
            );

            clinicResult.tables.push({
              tableName: spec.tableName,
              status: "FAILED",
              rowsAffected: 0,
              durationMs,
              error: errMsg,
            });
            callbacks?.onStepComplete?.({
              klinikId: clinic.klinik_id,
              tableName: spec.tableName,
              rowsAffected: 0,
              stepsIncrement: 1,
            });
          }
        }
      } finally {
        await msPool.close().catch(() => {});
      }

      results.push(clinicResult);
    }

    return { cycleId, daysBack, results };
  } finally {
    myConn.release();
  }
}
