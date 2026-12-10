-- ============================================================================
-- 06_patient_accounts.sql
-- Tabel Akun Pasien Mobile PWA & Verifikasi OTP Email
-- ============================================================================

USE phc_central;

CREATE TABLE IF NOT EXISTS patient_accounts (
  id                  INT          NOT NULL AUTO_INCREMENT,
  email               VARCHAR(150) NOT NULL,
  password_hash       VARCHAR(255) NOT NULL,
  full_name           VARCHAR(100) NOT NULL,
  phone               VARCHAR(30)  NULL,
  identifier          VARCHAR(60)  NOT NULL COMMENT 'No. Peserta (No_KPK) atau No. Identitas (NIK)',
  is_verified         TINYINT(1)   NOT NULL DEFAULT 0,
  linked_records_json JSON         NULL,
  last_login_at       DATETIME     NULL,
  created_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_patient_accounts_email (email),
  KEY idx_patient_accounts_identifier (identifier)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS patient_otps (
  id          BIGINT       NOT NULL AUTO_INCREMENT,
  email       VARCHAR(150) NOT NULL,
  otp_code    VARCHAR(6)   NOT NULL,
  expires_at  DATETIME     NOT NULL,
  used_at     DATETIME     NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_patient_otps_email (email, created_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
