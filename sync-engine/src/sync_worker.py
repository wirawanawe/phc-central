"""Worker sinkronisasi incremental multi-klinik (SQL Server -> MySQL)."""

from __future__ import annotations

import logging
import time
import uuid
from datetime import datetime, timedelta
from typing import Any, Callable, Sequence

from src.config import Settings
from src.db import ClinicConfig, connect_mssql, connect_mysql
from src.table_registry import TABLE_REGISTRY, TableSpec

logger = logging.getLogger(__name__)


def build_mssql_select_sql(
    spec: TableSpec,
    last_synced_at: datetime | None,
    lookback_minutes: int,
    dialect: str = "mssql",
) -> tuple[str, list[Any]]:
    """
    Membangun query SELECT ke sumber SQL Server.
    PENTING: Tidak pernah memfilter gcrecord = 0 agar soft-delete ikut tertarik
    dan meng-update gcrecord = 1 di MySQL melalui Upsert.
    """
    if spec.sync_mode == "INCREMENTAL_VIA_HEADER" and spec.header_join is not None:
        select_cols = ", ".join(f"src.[{col}]" for col in spec.source_columns)
        base = (
            f"SELECT {select_cols} "
            f"FROM [{spec.table_name}] AS src "
            f"INNER JOIN [{spec.header_join.header_table}] AS hdr "
            f"ON {spec.header_join.join_on}"
        )
        if last_synced_at is None:
            return base, []
        if dialect == "mssql":
            sql = (
                f"{base} "
                f"WHERE {spec.header_join.header_watermark_expr} "
                f">= DATEADD(MINUTE, -{lookback_minutes}, ?)"
            )
            return sql, [last_synced_at]
        cutoff = last_synced_at - timedelta(minutes=lookback_minutes)
        sql = f"{base} WHERE {spec.header_join.header_watermark_expr} >= ?"
        return sql, [cutoff.strftime("%Y-%m-%d %H:%M:%S")]

    select_cols = ", ".join(f"[{col}]" for col in spec.source_columns)
    base = f"SELECT {select_cols} FROM [{spec.table_name}]"

    if spec.sync_mode == "FULL_UPSERT" or last_synced_at is None or not spec.watermark_expr:
        return base, []

    if dialect == "mssql":
        sql = (
            f"{base} "
            f"WHERE {spec.watermark_expr} >= DATEADD(MINUTE, -{lookback_minutes}, ?)"
        )
        return sql, [last_synced_at]

    cutoff = last_synced_at - timedelta(minutes=lookback_minutes)
    sql = f"{base} WHERE {spec.watermark_expr} >= ?"
    return sql, [cutoff.strftime("%Y-%m-%d %H:%M:%S")]


def build_mysql_upsert_sql(spec: TableSpec, dialect: str = "mysql") -> str:
    """
    Membangun query Upsert idempoten dengan Composite PK (klinik_id, <pk_asli>).
    """
    all_cols = ["klinik_id", *spec.target_columns]
    pk_set = {"klinik_id", *spec.pk_columns}
    non_pk_cols = [c for c in all_cols if c not in pk_set]

    if dialect == "mysql":
        col_list = ", ".join(f"`{c}`" for c in all_cols)
        placeholders = ", ".join(["%s"] * len(all_cols))
        if non_pk_cols:
            updates = ", ".join(f"`{c}` = VALUES(`{c}`)" for c in non_pk_cols)
        else:
            updates = "`klinik_id` = VALUES(`klinik_id`)"
        return (
            f"INSERT INTO `{spec.table_name}` ({col_list}) "
            f"VALUES ({placeholders}) "
            f"ON DUPLICATE KEY UPDATE {updates}"
        )

    # SQLite fallback untuk pengujian lokal tanpa MySQL/Docker
    col_list = ", ".join(f'"{c}"' for c in all_cols)
    placeholders = ", ".join(["?"] * len(all_cols))
    conflict_cols = ", ".join(f'"{c}"' for c in ("klinik_id", *spec.pk_columns))
    if non_pk_cols:
        updates = ", ".join(f'"{c}" = excluded."{c}"' for c in non_pk_cols)
        return (
            f'INSERT INTO "{spec.table_name}" ({col_list}) '
            f"VALUES ({placeholders}) "
            f"ON CONFLICT ({conflict_cols}) DO UPDATE SET {updates}"
        )
    return (
        f'INSERT INTO "{spec.table_name}" ({col_list}) '
        f"VALUES ({placeholders}) "
        f"ON CONFLICT ({conflict_cols}) DO NOTHING"
    )


class SyncWorker:
    """Mesin sinkronisasi multi-server SQL Server -> MySQL pusat."""

    def __init__(
        self,
        settings: Settings,
        tables: Sequence[TableSpec] = TABLE_REGISTRY,
        mysql_factory: Callable[[Settings], Any] = connect_mysql,
        mssql_factory: Callable[[ClinicConfig, Settings], Any] = connect_mssql,
        target_dialect: str = "mysql",
        source_dialect: str = "mssql",
    ) -> None:
        self.settings = settings
        self.tables = tuple(tables)
        self.mysql_factory = mysql_factory
        self.mssql_factory = mssql_factory
        self.target_dialect = target_dialect
        self.source_dialect = source_dialect

    def _p(self) -> str:
        return "%s" if self.target_dialect == "mysql" else "?"

    def get_active_clinics(self, mysql_conn: Any) -> list[ClinicConfig]:
        cur = mysql_conn.cursor()
        try:
            cur.execute(
                """
                SELECT klinik_id, nama_klinik, host, port, db_name, username, password, use_ssl
                FROM sync_clinics
                WHERE is_active = 1
                ORDER BY klinik_id
                """
            )
            rows = cur.fetchall()
            return [
                ClinicConfig(
                    klinik_id=r[0],
                    nama_klinik=r[1],
                    host=r[2],
                    port=int(r[3]),
                    db_name=r[4],
                    username=r[5],
                    password=r[6],
                    use_ssl=bool(r[7]),
                )
                for r in rows
            ]
        finally:
            cur.close()

    def get_watermark(self, mysql_conn: Any, klinik_id: str, table_name: str) -> datetime | None:
        p = self._p()
        cur = mysql_conn.cursor()
        try:
            cur.execute(
                f"SELECT last_synced_at FROM sync_watermarks WHERE klinik_id = {p} AND table_name = {p}",
                (klinik_id, table_name),
            )
            row = cur.fetchone()
            if not row or row[0] is None:
                return None
            val = row[0]
            if isinstance(val, str):
                return datetime.fromisoformat(val)
            return val
        finally:
            cur.close()

    def upsert_watermark(
        self,
        mysql_conn: Any,
        klinik_id: str,
        table_name: str,
        last_synced_at: datetime | None,
        status: str,
        rows_affected: int,
        error_message: str | None,
    ) -> None:
        p = self._p()
        ts_val = (
            last_synced_at.strftime("%Y-%m-%d %H:%M:%S")
            if isinstance(last_synced_at, datetime)
            else last_synced_at
        )
        cur = mysql_conn.cursor()
        try:
            if self.target_dialect == "mysql":
                cur.execute(
                    f"""
                    INSERT INTO sync_watermarks
                      (klinik_id, table_name, last_synced_at, last_status, rows_affected, error_message, updated_at)
                    VALUES ({p}, {p}, {p}, {p}, {p}, {p}, NOW())
                    ON DUPLICATE KEY UPDATE
                      last_synced_at = COALESCE(VALUES(last_synced_at), last_synced_at),
                      last_status    = VALUES(last_status),
                      rows_affected  = VALUES(rows_affected),
                      error_message  = VALUES(error_message),
                      updated_at     = NOW()
                    """,
                    (klinik_id, table_name, ts_val, status, rows_affected, error_message),
                )
            else:
                now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                cur.execute(
                    f"""
                    INSERT INTO sync_watermarks
                      (klinik_id, table_name, last_synced_at, last_status, rows_affected, error_message, updated_at)
                    VALUES ({p}, {p}, {p}, {p}, {p}, {p}, {p})
                    ON CONFLICT (klinik_id, table_name) DO UPDATE SET
                      last_synced_at = COALESCE(excluded.last_synced_at, sync_watermarks.last_synced_at),
                      last_status    = excluded.last_status,
                      rows_affected  = excluded.rows_affected,
                      error_message  = excluded.error_message,
                      updated_at     = excluded.updated_at
                    """,
                    (klinik_id, table_name, ts_val, status, rows_affected, error_message, now_str),
                )
            mysql_conn.commit()
        finally:
            cur.close()

    def insert_sync_log(
        self,
        mysql_conn: Any,
        cycle_id: str,
        klinik_id: str,
        table_name: str,
        sync_mode: str,
        started_at: datetime,
        finished_at: datetime,
        status: str,
        rows_fetched: int,
        rows_affected: int,
        error_message: str | None,
    ) -> None:
        p = self._p()
        duration_ms = int((finished_at - started_at).total_seconds() * 1000)
        cur = mysql_conn.cursor()
        try:
            cur.execute(
                f"""
                INSERT INTO sync_logs
                  (cycle_id, klinik_id, table_name, sync_mode, started_at, finished_at,
                   duration_ms, status, rows_fetched, rows_affected, error_message)
                VALUES ({p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p})
                """,
                (
                    cycle_id,
                    klinik_id,
                    table_name,
                    sync_mode,
                    started_at.strftime("%Y-%m-%d %H:%M:%S"),
                    finished_at.strftime("%Y-%m-%d %H:%M:%S"),
                    duration_ms,
                    status,
                    rows_fetched,
                    rows_affected,
                    error_message,
                ),
            )
            mysql_conn.commit()
        finally:
            cur.close()

    def _normalize_row(self, klinik_id: str, spec: TableSpec, row: Sequence[Any]) -> tuple[Any, ...]:
        values: list[Any] = [klinik_id]
        for idx, (_, dst_col) in enumerate(spec.columns):
            val = row[idx]
            if dst_col == "gcrecord":
                val = 0 if val is None else (1 if int(val) != 0 else 0)
            values.append(val)
        return tuple(values)

    def sync_table(
        self,
        mysql_conn: Any,
        mssql_conn: Any,
        clinic: ClinicConfig,
        spec: TableSpec,
        cycle_id: str,
    ) -> int:
        started_at = datetime.now()
        last_synced_at = self.get_watermark(mysql_conn, clinic.klinik_id, spec.table_name)
        select_sql, select_params = build_mssql_select_sql(
            spec=spec,
            last_synced_at=last_synced_at,
            lookback_minutes=self.settings.sync_lookback_minutes,
            dialect=self.source_dialect,
        )
        upsert_sql = build_mysql_upsert_sql(spec=spec, dialect=self.target_dialect)

        src_cur = mssql_conn.cursor()
        dst_cur = mysql_conn.cursor()
        rows_fetched = 0
        rows_written = 0
        try:
            src_cur.execute(select_sql, select_params)
            batch_size = self.settings.sync_batch_size
            while True:
                batch = src_cur.fetchmany(batch_size)
                if not batch:
                    break
                rows_fetched += len(batch)
                payload = [self._normalize_row(clinic.klinik_id, spec, r) for r in batch]
                dst_cur.executemany(upsert_sql, payload)
                mysql_conn.commit()
                rows_written += len(payload)

            finished_at = datetime.now()
            self.upsert_watermark(
                mysql_conn=mysql_conn,
                klinik_id=clinic.klinik_id,
                table_name=spec.table_name,
                last_synced_at=started_at,
                status="SUCCESS",
                rows_affected=rows_written,
                error_message=None,
            )
            self.insert_sync_log(
                mysql_conn=mysql_conn,
                cycle_id=cycle_id,
                klinik_id=clinic.klinik_id,
                table_name=spec.table_name,
                sync_mode=spec.sync_mode,
                started_at=started_at,
                finished_at=finished_at,
                status="SUCCESS",
                rows_fetched=rows_fetched,
                rows_affected=rows_written,
                error_message=None,
            )
            logger.info(
                "[%s] %s (%s) selesai: %d baris di-upsert.",
                clinic.klinik_id,
                spec.table_name,
                spec.sync_mode,
                rows_written,
            )
            return rows_written
        except Exception as exc:
            mysql_conn.rollback()
            finished_at = datetime.now()
            err_msg = f"{type(exc).__name__}: {exc}"
            logger.exception("[%s] Gagal sync tabel %s: %s", clinic.klinik_id, spec.table_name, err_msg)
            self.upsert_watermark(
                mysql_conn=mysql_conn,
                klinik_id=clinic.klinik_id,
                table_name=spec.table_name,
                last_synced_at=None,
                status="FAILED",
                rows_affected=0,
                error_message=err_msg[:2000],
            )
            self.insert_sync_log(
                mysql_conn=mysql_conn,
                cycle_id=cycle_id,
                klinik_id=clinic.klinik_id,
                table_name=spec.table_name,
                sync_mode=spec.sync_mode,
                started_at=started_at,
                finished_at=finished_at,
                status="FAILED",
                rows_fetched=rows_fetched,
                rows_affected=0,
                error_message=err_msg[:2000],
            )
            return 0
        finally:
            src_cur.close()
            dst_cur.close()

    def run_cycle(self) -> dict[str, Any]:
        """Menjalankan 1 siklus sinkronisasi penuh ke seluruh cabang klinik aktif."""
        cycle_id = str(uuid.uuid4())
        t0 = time.monotonic()
        summary: dict[str, Any] = {
            "cycle_id": cycle_id,
            "clinics_processed": 0,
            "clinics_failed": 0,
            "tables_succeeded": 0,
            "tables_failed": 0,
            "total_rows": 0,
        }

        mysql_conn = self.mysql_factory(self.settings)
        try:
            clinics = self.get_active_clinics(mysql_conn)
            logger.info("Memulai siklus sync %s untuk %d klinik aktif.", cycle_id, len(clinics))

            for clinic in clinics:
                mssql_conn = None
                try:
                    mssql_conn = self.mssql_factory(clinic, self.settings)
                    summary["clinics_processed"] += 1
                except Exception as conn_err:
                    # Fault tolerance: catat error koneksi cabang lalu lanjut ke cabang berikutnya
                    summary["clinics_failed"] += 1
                    err_msg = f"Koneksi SQL Server gagal ({clinic.host}:{clinic.port}): {conn_err}"
                    logger.error("[%s] %s", clinic.klinik_id, err_msg)
                    now = datetime.now()
                    self.upsert_watermark(
                        mysql_conn=mysql_conn,
                        klinik_id=clinic.klinik_id,
                        table_name="__CONNECTION__",
                        last_synced_at=None,
                        status="FAILED",
                        rows_affected=0,
                        error_message=err_msg[:2000],
                    )
                    self.insert_sync_log(
                        mysql_conn=mysql_conn,
                        cycle_id=cycle_id,
                        klinik_id=clinic.klinik_id,
                        table_name="__CONNECTION__",
                        sync_mode="CONNECTION",
                        started_at=now,
                        finished_at=now,
                        status="FAILED",
                        rows_fetched=0,
                        rows_affected=0,
                        error_message=err_msg[:2000],
                    )
                    continue

                try:
                    for spec in self.tables:
                        before_err = self._sync_table_safe(mysql_conn, mssql_conn, clinic, spec, cycle_id)
                        if before_err is None:
                            summary["tables_failed"] += 1
                        else:
                            summary["tables_succeeded"] += 1
                            summary["total_rows"] += before_err
                finally:
                    if mssql_conn is not None:
                        mssql_conn.close()

            elapsed = round(time.monotonic() - t0, 2)
            logger.info("Siklus %s selesai dalam %.2fs: %s", cycle_id, elapsed, summary)
            return summary
        finally:
            mysql_conn.close()

    def _sync_table_safe(
        self,
        mysql_conn: Any,
        mssql_conn: Any,
        clinic: ClinicConfig,
        spec: TableSpec,
        cycle_id: str,
    ) -> int | None:
        # Cek apakah tabel berhasil lewat status watermark setelah sync_table
        rows = self.sync_table(mysql_conn, mssql_conn, clinic, spec, cycle_id)
        p = self._p()
        cur = mysql_conn.cursor()
        try:
            cur.execute(
                f"SELECT last_status FROM sync_watermarks WHERE klinik_id = {p} AND table_name = {p}",
                (clinic.klinik_id, spec.table_name),
            )
            status_row = cur.fetchone()
            if status_row and status_row[0] == "FAILED":
                return None
            return rows
        finally:
            cur.close()
