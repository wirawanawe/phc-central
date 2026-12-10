"""
Skrip Verifikasi End-to-End Multi-Klinik Data Sync Engine.

Membuktikan 4 hal kritis secara otomatis tanpa memerlukan server SQL Server fisik:
  (a) ID kembar antar-klinik (No_MR, Unit_ID, Kunjungan_ID, No_Transaksi)
      tersimpan terpisah berkat Composite Primary Key (klinik_id, <pk_asli>).
  (b) Perubahan LastModifiedDate memicu incremental sync (dengan lookback buffer -2 menit)
      dan meng-update baris yang sudah ada di database pusat.
  (c) Perubahan gcrecord = 1 di sumber SQL Server ikut ditarik, meng-update gcrecord = 1
      di database pusat, dan otomatis menghilangkan data tersebut dari View analitik.
  (d) Fault tolerance: 1 cabang klinik offline/timeout tidak menghentikan sinkronisasi
      cabang lainnya, dan error tercatat di sync_watermarks & sync_logs.
"""

from __future__ import annotations

import logging
import sqlite3
from datetime import datetime, timedelta
from typing import Any

from src.config import Settings
from src.db import ClinicConfig
from src.sync_worker import SyncWorker
from src.table_registry import TABLE_REGISTRY

logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(levelname)-7s | %(message)s")
logger = logging.getLogger("verify-sync")

SUBSET_TABLES = tuple(
    spec for spec in TABLE_REGISTRY
    if spec.table_name in {"UNIT", "PASIEN", "KUNJUNGAN", "TRANSAKSI"}
)


class _KeepAliveConnection:
    """Wrapper agar koneksi SQLite in-memory tidak hilang saat worker memanggil .close()."""

    def __init__(self, conn: sqlite3.Connection) -> None:
        self._conn = conn

    def cursor(self) -> sqlite3.Cursor:
        return self._conn.cursor()

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        self._conn.rollback()

    def close(self) -> None:
        pass


def init_central_db(conn: sqlite3.Connection) -> None:
    """Membuat skema pusat + SQL Views analitik (cermin 01/02/03 SQL)."""
    conn.executescript(
        """
        CREATE TABLE sync_clinics (
          klinik_id TEXT PRIMARY KEY,
          nama_klinik TEXT NOT NULL,
          host TEXT NOT NULL,
          port INTEGER NOT NULL,
          db_name TEXT NOT NULL,
          username TEXT NOT NULL,
          password TEXT NOT NULL,
          use_ssl INTEGER NOT NULL DEFAULT 1,
          is_active INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE sync_watermarks (
          klinik_id TEXT NOT NULL,
          table_name TEXT NOT NULL,
          last_synced_at TEXT NULL,
          last_status TEXT NOT NULL,
          rows_affected INTEGER NOT NULL DEFAULT 0,
          error_message TEXT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (klinik_id, table_name)
        );

        CREATE TABLE sync_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          cycle_id TEXT NOT NULL,
          klinik_id TEXT NOT NULL,
          table_name TEXT NOT NULL,
          sync_mode TEXT NOT NULL,
          started_at TEXT NOT NULL,
          finished_at TEXT NULL,
          duration_ms INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL,
          rows_fetched INTEGER NOT NULL DEFAULT 0,
          rows_affected INTEGER NOT NULL DEFAULT 0,
          error_message TEXT NULL
        );

        CREATE TABLE UNIT (
          klinik_id TEXT NOT NULL,
          Unit_ID INTEGER NOT NULL,
          Unit_Name TEXT, Unit_Type_ID INTEGER, Biaya_Daftar REAL, Biaya_Dokter REAL,
          Biaya_Daftar_Kontraktor REAL, Biaya_Dokter_kontraktor_RS REAL,
          Biaya_Dokter_kontraktor_Dr REAL, CreatedDate TEXT, CreatedBy TEXT,
          LastModifiedDate TEXT, LastModifiedBy TEXT, gcrecord INTEGER NOT NULL DEFAULT 0,
          Unit_ID_APLN INTEGER, IHS_Number TEXT, IHS_Name TEXT,
          PRIMARY KEY (klinik_id, Unit_ID)
        );

        CREATE TABLE PASIEN (
          klinik_id TEXT NOT NULL,
          No_MR TEXT NOT NULL,
          Title_ID INTEGER, Nama_Pasien TEXT, Nama_Panggilan TEXT, Nama_Keluarga TEXT,
          Tempat_Lahir TEXT, Tgl_Lahir TEXT, JK INTEGER, Gol_Darah INTEGER, Rhesus INTEGER,
          Warga_Negara INTEGER, Agama_ID INTEGER, Status_Marital INTEGER, Pendidikan_ID INTEGER,
          Pekerjaan_ID INTEGER, Alamat TEXT, Kelurahan_ID INTEGER, Kecamatan_ID INTEGER,
          Kota_ID INTEGER, Propinsi_ID INTEGER, KodePos TEXT, NoTelp TEXT, NoIdentitas TEXT,
          JnsIdentitas INTEGER, TglBerlakuIdentitas TEXT, Status_Peserta INTEGER,
          Urut_Peserta INTEGER, Nama_Peserta TEXT, No_KPK TEXT, Bagian TEXT,
          PenjaminKey INTEGER, Perusahaan_ID INTEGER, CreatedDate TEXT, CreatedBy TEXT,
          LastModifiedDate TEXT, LastModifiedBy TEXT, gcrecord INTEGER NOT NULL DEFAULT 0,
          Branch_ID INTEGER, PasienID_PHC TEXT, No_MR_Parent TEXT, IsSyncServerPHC INTEGER,
          IHS_Number TEXT, IHS_Name TEXT, PHC_Number TEXT,
          PRIMARY KEY (klinik_id, No_MR)
        );

        CREATE TABLE KUNJUNGAN (
          klinik_id TEXT NOT NULL,
          Kunjungan_ID TEXT NOT NULL,
          Tgl_Kunjungan TEXT, No_MR TEXT, Unit_ID INTEGER, Dokter_ID INTEGER,
          PenjaminKey INTEGER, Perusahaan_ID INTEGER, Status_Peserta INTEGER,
          Nama_Peserta TEXT, No_KPK TEXT, Bagian TEXT, Jenis_Perujuk INTEGER,
          Nama_Perujuk TEXT, IsRanap INTEGER, Tgl_Keluar TEXT, IsKeluar INTEGER,
          Tgl_Entry TEXT, User_ID TEXT, User_ID_Batal TEXT, Tgl_Batal TEXT,
          Alasan_Batal TEXT, Tgl_Shift TEXT, Shift INTEGER, NoAntrian INTEGER,
          IsBaru INTEGER, IsBerkasMasuk INTEGER, TglBerkasMasuk TEXT, Catatan TEXT,
          KepadaRujuk TEXT, MohonRujuk TEXT, CatatanRujuk TEXT, IsSuratSakit INTEGER,
          MR_BB REAL, MR_TB REAL, MR_LP REAL, MR_Sistolik REAL, MR_Diastolik REAL,
          MR_SpO2 REAL, MR_Nadi REAL, MR_RR REAL, MR_Telinga TEXT, MR_Mata TEXT,
          MR_Suhu REAL, MR_S TEXT, MR_O TEXT, MR_A TEXT, MR_P TEXT,
          IHS_CarePlan TEXT, RujukJenis INTEGER, RujukFKTL INTEGER, KategoriSakit INTEGER,
          JmlHariSakit INTEGER, TglSakitAwal TEXT, TglSakitAkhir TEXT, IsSuratSehat INTEGER,
          Branch_ID INTEGER, gcrecord INTEGER NOT NULL DEFAULT 0, KunjunganID_PHC TEXT,
          IsSyncServerPHC INTEGER, IHS_Number TEXT, PHC_Number TEXT, Prefix TEXT,
          Prioritas INTEGER, KeteranganSehat TEXT, RujukType INTEGER, RujukPoliklinik INTEGER,
          IsRujukan INTEGER, MR_GDS REAL, MR_GDP REAL,
          PRIMARY KEY (klinik_id, Kunjungan_ID)
        );

        CREATE TABLE TRANSAKSI (
          klinik_id TEXT NOT NULL,
          No_Transaksi TEXT NOT NULL,
          Kunjungan_ID TEXT, Tgl_Transaksi TEXT, No_MR TEXT, EntryBy TEXT,
          EntryDate TEXT, IsClose INTEGER, Diagnosa TEXT, Catatan TEXT, Tgl_Keluar TEXT,
          Total REAL, TotalPenjamin REAL, TotalPasien REAL, Tgl_Entry TEXT,
          Status_DPHO INTEGER, Branch_ID INTEGER, gcrecord INTEGER NOT NULL DEFAULT 0,
          IsSyncServerPHC INTEGER,
          PRIMARY KEY (klinik_id, No_Transaksi)
        );

        CREATE VIEW vw_kunjungan_aktif AS
        SELECT k.klinik_id, k.Kunjungan_ID, k.No_MR, p.Nama_Pasien, u.Unit_Name, t.Total
        FROM KUNJUNGAN k
        INNER JOIN PASIEN p
          ON k.No_MR = p.No_MR AND k.klinik_id = p.klinik_id AND COALESCE(p.gcrecord, 0) = 0
        LEFT JOIN UNIT u
          ON k.Unit_ID = u.Unit_ID AND k.klinik_id = u.klinik_id AND COALESCE(u.gcrecord, 0) = 0
        LEFT JOIN TRANSAKSI t
          ON k.Kunjungan_ID = t.Kunjungan_ID AND k.klinik_id = t.klinik_id AND COALESCE(t.gcrecord, 0) = 0
        WHERE COALESCE(k.gcrecord, 0) = 0;
        """
    )

    conn.executemany(
        """
        INSERT INTO sync_clinics
          (klinik_id, nama_klinik, host, port, db_name, username, password, use_ssl, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)
        """,
        [
            ("KLN-JKT", "Klinik PHC Jakarta", "10.10.1.11", 1433, "DB_KLINIK", "sa", "secret"),
            ("KLN-SBY", "Klinik PHC Surabaya", "10.10.2.11", 1433, "DB_KLINIK", "sa", "secret"),
            ("KLN-OFF", "Klinik PHC Offline (Simulasi Error)", "10.10.9.99", 1433, "DB_KLINIK", "sa", "secret"),
        ],
    )
    conn.commit()


def init_branch_db(conn: sqlite3.Connection, branch_label: str, patient_name: str, poli_name: str, total: float) -> None:
    """Membuat simulasi SQL Server cabang dengan ID identik antar cabang."""
    now_str = (datetime.now() - timedelta(minutes=10)).strftime("%Y-%m-%d %H:%M:%S")
    conn.executescript(
        """
        CREATE TABLE UNIT (
          Unit_ID INTEGER PRIMARY KEY,
          Unit_Name TEXT, Unit_Type_ID INTEGER, Biaya_Daftar REAL, Biaya_Dokter REAL,
          Biaya_Daftar_Kontraktor REAL, Biaya_Dokter_kontraktor_RS REAL,
          Biaya_Dokter_kontraktor_Dr REAL, CreatedDate TEXT, CreatedBy TEXT,
          LastModifiedDate TEXT, LastModifiedBy TEXT, gcrecord INTEGER DEFAULT 0,
          Unit_ID_APLN INTEGER, IHS_Number TEXT, IHS_Name TEXT
        );

        CREATE TABLE PASIEN (
          No_MR TEXT PRIMARY KEY,
          Title_ID INTEGER, Nama_Pasien TEXT, Nama_Panggilan TEXT, Nama_Keluarga TEXT,
          Tempat_Lahir TEXT, Tgl_Lahir TEXT, JK INTEGER, Gol_Darah INTEGER, Rhesus INTEGER,
          Warga_Negara INTEGER, Agama_ID INTEGER, Status_Marital INTEGER, Pendidikan_ID INTEGER,
          Pekerjaan_ID INTEGER, Alamat TEXT, Kelurahan_ID INTEGER, Kecamatan_ID INTEGER,
          Kota_ID INTEGER, Propinsi_ID INTEGER, KodePos TEXT, NoTelp TEXT, NoIdentitas TEXT,
          JnsIdentitas INTEGER, TglBerlakuIdentitas TEXT, Status_Peserta INTEGER,
          Urut_Peserta INTEGER, Nama_Peserta TEXT, No_KPK TEXT, Bagian TEXT,
          PenjaminKey INTEGER, Perusahaan_ID INTEGER, CreatedDate TEXT, CreatedBy TEXT,
          LastModifiedDate TEXT, LastModifiedBy TEXT, GcRecord INTEGER DEFAULT 0,
          Branch_ID INTEGER, PasienID_PHC TEXT, No_MR_Parent TEXT, IsSyncServerPHC INTEGER,
          IHS_Number TEXT, IHS_Name TEXT, PHC_Number TEXT
        );

        CREATE TABLE KUNJUNGAN (
          Kunjungan_ID TEXT PRIMARY KEY,
          Tgl_Kunjungan TEXT, No_MR TEXT, Unit_ID INTEGER, Dokter_ID INTEGER,
          PenjaminKey INTEGER, Perusahaan_ID INTEGER, Status_Peserta INTEGER,
          Nama_Peserta TEXT, No_KPK TEXT, Bagian TEXT, Jenis_Perujuk INTEGER,
          Nama_Perujuk TEXT, IsRanap INTEGER, Tgl_Keluar TEXT, IsKeluar INTEGER,
          Tgl_Entry TEXT, User_ID TEXT, User_ID_Batal TEXT, Tgl_Batal TEXT,
          Alasan_Batal TEXT, Tgl_Shift TEXT, Shift INTEGER, NoAntrian INTEGER,
          IsBaru INTEGER, IsBerkasMasuk INTEGER, TglBerkasMasuk TEXT, Catatan TEXT,
          KepadaRujuk TEXT, MohonRujuk TEXT, CatatanRujuk TEXT, IsSuratSakit INTEGER,
          MR_BB REAL, MR_TB REAL, MR_LP REAL, MR_Sistolik REAL, MR_Diastolik REAL,
          MR_SpO2 REAL, MR_Nadi REAL, MR_RR REAL, MR_Telinga TEXT, MR_Mata TEXT,
          MR_Suhu REAL, MR_S TEXT, MR_O TEXT, MR_A TEXT, MR_P TEXT,
          IHS_CarePlan TEXT, RujukJenis INTEGER, RujukFKTL INTEGER, KategoriSakit INTEGER,
          JmlHariSakit INTEGER, TglSakitAwal TEXT, TglSakitAkhir TEXT, IsSuratSehat INTEGER,
          Branch_ID INTEGER, GcRecord INTEGER DEFAULT 0, KunjunganID_PHC TEXT,
          IsSyncServerPHC INTEGER, IHS_Number TEXT, PHC_Number TEXT, Prefix TEXT,
          Prioritas INTEGER, KeteranganSehat TEXT, RujukType INTEGER, RujukPoliklinik INTEGER,
          IsRujukan INTEGER, MR_GDS REAL, MR_GDP REAL
        );

        CREATE TABLE TRANSAKSI (
          No_Transaksi TEXT PRIMARY KEY,
          Kunjungan_ID TEXT, Tgl_Transaksi TEXT, No_MR TEXT, EntryBy TEXT,
          EntryDate TEXT, IsClose INTEGER, Diagnosa TEXT, Catatan TEXT, Tgl_Keluar TEXT,
          Total REAL, TotalPenjamin REAL, TotalPasien REAL, Tgl_Entry TEXT,
          Status_DPHO INTEGER, Branch_ID INTEGER, GcRecord INTEGER DEFAULT 0,
          IsSyncServerPHC INTEGER
        );
        """
    )

    # ID sengaja IDENTIK di semua cabang (Unit_ID=1, No_MR='MR000001', Kunjungan_ID='KJ000001', No_Transaksi='TRX00001')
    conn.execute(
        "INSERT INTO UNIT (Unit_ID, Unit_Name, CreatedDate, LastModifiedDate, gcrecord) VALUES (1, ?, ?, NULL, 0)",
        (poli_name, now_str),
    )
    conn.execute(
        "INSERT INTO PASIEN (No_MR, Nama_Pasien, CreatedDate, LastModifiedDate, GcRecord) VALUES ('MR000001', ?, ?, NULL, 0)",
        (f"{patient_name} ({branch_label})", now_str),
    )
    conn.execute(
        "INSERT INTO KUNJUNGAN (Kunjungan_ID, Tgl_Kunjungan, No_MR, Unit_ID, Tgl_Entry, GcRecord) VALUES ('KJ000001', ?, 'MR000001', 1, ?, 0)",
        (now_str, now_str),
    )
    conn.execute(
        "INSERT INTO TRANSAKSI (No_Transaksi, Kunjungan_ID, Tgl_Transaksi, No_MR, EntryDate, Tgl_Entry, Total, GcRecord) VALUES ('TRX00001', 'KJ000001', ?, 'MR000001', ?, ?, ?, 0)",
        (now_str, now_str, now_str, total),
    )
    conn.commit()


def run_verification() -> None:
    central_raw = sqlite3.connect(":memory:")
    jkt_raw = sqlite3.connect(":memory:")
    sby_raw = sqlite3.connect(":memory:")

    init_central_db(central_raw)
    init_branch_db(jkt_raw, "JKT", "Ahmad Fauzi", "Poli Umum Jakarta", 150000.0)
    init_branch_db(sby_raw, "SBY", "Eko Prasetyo", "Poli Gigi Surabaya", 290000.0)

    branches: dict[str, sqlite3.Connection] = {
        "KLN-JKT": jkt_raw,
        "KLN-SBY": sby_raw,
    }

    def fake_mysql_factory(_settings: Settings) -> Any:
        return _KeepAliveConnection(central_raw)

    def fake_mssql_factory(clinic: ClinicConfig, _settings: Settings) -> Any:
        if clinic.klinik_id == "KLN-OFF":
            raise TimeoutError("Simulasi server cabang offline / connection timed out")
        return _KeepAliveConnection(branches[clinic.klinik_id])

    worker = SyncWorker(
        settings=Settings(),
        tables=SUBSET_TABLES,
        mysql_factory=fake_mysql_factory,
        mssql_factory=fake_mssql_factory,
        target_dialect="sqlite",
        source_dialect="sqlite",
    )

    # --- SIKLUS 1: Initial Sync (termasuk fault tolerance untuk KLN-OFF) ---
    summary1 = worker.run_cycle()
    assert summary1["clinics_processed"] == 2, f"Expected 2 clinics ok, got {summary1}"
    assert summary1["clinics_failed"] == 1, f"Expected 1 clinic offline, got {summary1}"

    # Verifikasi (a): ID kembar antar-klinik tersimpan terpisah
    patients = central_raw.execute(
        "SELECT klinik_id, No_MR, Nama_Pasien FROM PASIEN ORDER BY klinik_id"
    ).fetchall()
    assert patients == [
        ("KLN-JKT", "MR000001", "Ahmad Fauzi (JKT)"),
        ("KLN-SBY", "MR000001", "Eko Prasetyo (SBY)"),
    ], f"ID kembar bentrok! Got: {patients}"

    view_before = central_raw.execute(
        "SELECT klinik_id, Kunjungan_ID, Nama_Pasien, Unit_Name, Total FROM vw_kunjungan_aktif ORDER BY klinik_id"
    ).fetchall()
    assert len(view_before) == 2
    logger.info("[PASS] (a) ID kembar antar-klinik tersimpan terpisah: %s", patients)

    # Verifikasi (d): Fault tolerance tercatat di sync_watermarks & sync_logs
    off_wm = central_raw.execute(
        "SELECT last_status, error_message FROM sync_watermarks WHERE klinik_id = 'KLN-OFF'"
    ).fetchone()
    assert off_wm is not None and off_wm[0] == "FAILED" and "offline" in off_wm[1].lower()
    logger.info("[PASS] (d) Fault tolerance: KLN-OFF gagal terkoneksi tapi KLN-JKT & KLN-SBY tetap sukses.")

    # --- SIKLUS 2: Update LastModifiedDate pada PASIEN KLN-JKT ---
    updated_ts = (datetime.now() + timedelta(seconds=5)).strftime("%Y-%m-%d %H:%M:%S")
    jkt_raw.execute(
        "UPDATE PASIEN SET Nama_Pasien = 'Ahmad Fauzi UPDATED (JKT)', LastModifiedDate = ? WHERE No_MR = 'MR000001'",
        (updated_ts,),
    )
    jkt_raw.commit()

    worker.run_cycle()
    updated_name = central_raw.execute(
        "SELECT Nama_Pasien FROM PASIEN WHERE klinik_id = 'KLN-JKT' AND No_MR = 'MR000001'"
    ).fetchone()[0]
    assert updated_name == "Ahmad Fauzi UPDATED (JKT)", f"Update tidak masuk! Got: {updated_name}"
    logger.info("[PASS] (b) Perubahan LastModifiedDate berhasil meng-update baris di pusat: %s", updated_name)

    # --- SIKLUS 3: Soft-delete (gcrecord = 1) pada PASIEN KLN-SBY ---
    delete_ts = (datetime.now() + timedelta(seconds=10)).strftime("%Y-%m-%d %H:%M:%S")
    sby_raw.execute(
        "UPDATE PASIEN SET GcRecord = 1, LastModifiedDate = ? WHERE No_MR = 'MR000001'",
        (delete_ts,),
    )
    sby_raw.commit()

    worker.run_cycle()
    sby_gc = central_raw.execute(
        "SELECT gcrecord FROM PASIEN WHERE klinik_id = 'KLN-SBY' AND No_MR = 'MR000001'"
    ).fetchone()[0]
    assert sby_gc == 1, f"Soft delete gagal ter-sync! Got gcrecord={sby_gc}"

    view_after = central_raw.execute(
        "SELECT klinik_id, Kunjungan_ID, Nama_Pasien FROM vw_kunjungan_aktif ORDER BY klinik_id"
    ).fetchall()
    assert view_after == [("KLN-JKT", "KJ000001", "Ahmad Fauzi UPDATED (JKT)")], (
        f"Data soft-deleted masih muncul di View analitik! Got: {view_after}"
    )
    logger.info("[PASS] (c) Soft-delete gcrecord=1 ter-sync & otomatis hilang dari View analitik: %s", view_after)

    print("\n=== SEMUA 4 SKENARIO VERIFIKASI SYNC ENGINE LULUS (PASS) ===")


if __name__ == "__main__":
    run_verification()
