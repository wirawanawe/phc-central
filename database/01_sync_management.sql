-- ============================================================================
-- 01_sync_management.sql
-- Tabel Manajemen Sinkronisasi Multi-Klinik (Database Pusat MySQL)
-- ============================================================================

CREATE DATABASE IF NOT EXISTS phc_central
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE phc_central;

-- 1. Daftar cabang klinik (sumber SQL Server)
CREATE TABLE IF NOT EXISTS sync_clinics (
  klinik_id     VARCHAR(20)  NOT NULL,
  nama_klinik   VARCHAR(100) NOT NULL,
  host          VARCHAR(255) NOT NULL,
  port          INT          NOT NULL DEFAULT 1433,
  db_name       VARCHAR(100) NOT NULL,
  username      VARCHAR(100) NOT NULL,
  password      VARCHAR(255) NOT NULL,
  use_ssl       TINYINT(1)   NOT NULL DEFAULT 1,
  is_active     TINYINT(1)   NOT NULL DEFAULT 1,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (klinik_id),
  KEY idx_sync_clinics_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Watermark incremental sync per (klinik_id, table_name)
CREATE TABLE IF NOT EXISTS sync_watermarks (
  klinik_id      VARCHAR(20)  NOT NULL,
  table_name     VARCHAR(64)  NOT NULL,
  last_synced_at DATETIME     NULL,
  last_status    ENUM('SUCCESS', 'FAILED', 'RUNNING') NOT NULL DEFAULT 'SUCCESS',
  rows_affected  INT          NOT NULL DEFAULT 0,
  error_message  TEXT         NULL,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (klinik_id, table_name),
  KEY idx_watermarks_status (last_status),
  KEY idx_watermarks_updated (updated_at),
  CONSTRAINT fk_watermarks_clinic
    FOREIGN KEY (klinik_id) REFERENCES sync_clinics (klinik_id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Riwayat eksekusi tiap siklus sinkronisasi untuk monitoring
CREATE TABLE IF NOT EXISTS sync_logs (
  id             BIGINT       NOT NULL AUTO_INCREMENT,
  cycle_id       VARCHAR(36)  NOT NULL,
  klinik_id      VARCHAR(20)  NOT NULL,
  table_name     VARCHAR(64)  NOT NULL,
  sync_mode      VARCHAR(32)  NOT NULL,
  started_at     DATETIME     NOT NULL,
  finished_at    DATETIME     NULL,
  duration_ms    INT          NOT NULL DEFAULT 0,
  status         ENUM('SUCCESS', 'FAILED') NOT NULL,
  rows_fetched   INT          NOT NULL DEFAULT 0,
  rows_affected  INT          NOT NULL DEFAULT 0,
  error_message  TEXT         NULL,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_sync_logs_clinic_time (klinik_id, started_at DESC),
  KEY idx_sync_logs_cycle (cycle_id),
  KEY idx_sync_logs_status (status, started_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
