-- ============================================================================
-- 03_analytic_views.sql
-- SQL Views Analitik Multi-Klinik
-- Aturan Wajib:
--   1. Setiap JOIN antar-tabel WAJIB mencocokkan klinik_id sekaligus ID relasi.
--   2. Setiap View WAJIB memfilter data aktif saja: COALESCE(gcrecord, 0) = 0.
-- ============================================================================

USE phc_central;

-- 1. Ringkasan Kunjungan Harian per Klinik & Poli
CREATE OR REPLACE VIEW vw_kunjungan_harian AS
SELECT
  k.klinik_id,
  c.nama_klinik,
  DATE(k.Tgl_Kunjungan) AS tanggal,
  k.Unit_ID,
  COALESCE(u.Unit_Name, 'Poli Tidak Diketahui') AS nama_poli,
  k.Dokter_ID,
  COALESCE(d.Dokter_Name, 'Dokter Tidak Diketahui') AS nama_dokter,
  k.PenjaminKey,
  COALESCE(pj.Description, 'Umum') AS nama_penjamin,
  COUNT(*) AS total_kunjungan,
  SUM(CASE WHEN COALESCE(k.IsBaru, 0) = 1 THEN 1 ELSE 0 END) AS kunjungan_pasien_baru,
  SUM(CASE WHEN COALESCE(k.IsBaru, 0) = 0 THEN 1 ELSE 0 END) AS kunjungan_pasien_lama
FROM KUNJUNGAN k
INNER JOIN sync_clinics c
  ON k.klinik_id = c.klinik_id
LEFT JOIN UNIT u
  ON k.Unit_ID = u.Unit_ID
  AND k.klinik_id = u.klinik_id
  AND COALESCE(u.gcrecord, 0) = 0
LEFT JOIN DOKTER d
  ON k.Dokter_ID = d.Dokter_ID
  AND k.klinik_id = d.klinik_id
  AND COALESCE(d.gcrecord, 0) = 0
LEFT JOIN FAR_PENJAMIN pj
  ON k.PenjaminKey = pj.PenjaminKey
  AND k.klinik_id = pj.klinik_id
  AND COALESCE(pj.gcrecord, 0) = 0
WHERE COALESCE(k.gcrecord, 0) = 0
  AND k.Tgl_Batal IS NULL
GROUP BY
  k.klinik_id,
  c.nama_klinik,
  DATE(k.Tgl_Kunjungan),
  k.Unit_ID,
  u.Unit_Name,
  k.Dokter_ID,
  d.Dokter_Name,
  k.PenjaminKey,
  pj.Description;

-- 2. Pendapatan Tindakan per Poli & Cabang
CREATE OR REPLACE VIEW vw_pendapatan_poli AS
SELECT
  t.klinik_id,
  c.nama_klinik,
  DATE(t.Tgl_Transaksi) AS tanggal,
  COALESCE(k.Unit_ID, 0) AS Unit_ID,
  COALESCE(u.Unit_Name, 'Tanpa Poli') AS nama_poli,
  COUNT(DISTINCT t.No_Transaksi) AS jumlah_transaksi,
  COALESCE(SUM(t.Total), 0) AS total_pendapatan,
  COALESCE(SUM(t.TotalPenjamin), 0) AS total_penjamin,
  COALESCE(SUM(t.TotalPasien), 0) AS total_pasien
FROM TRANSAKSI t
INNER JOIN sync_clinics c
  ON t.klinik_id = c.klinik_id
LEFT JOIN KUNJUNGAN k
  ON t.Kunjungan_ID = k.Kunjungan_ID
  AND t.klinik_id = k.klinik_id
  AND COALESCE(k.gcrecord, 0) = 0
LEFT JOIN UNIT u
  ON k.Unit_ID = u.Unit_ID
  AND k.klinik_id = u.klinik_id
  AND COALESCE(u.gcrecord, 0) = 0
WHERE COALESCE(t.gcrecord, 0) = 0
GROUP BY
  t.klinik_id,
  c.nama_klinik,
  DATE(t.Tgl_Transaksi),
  COALESCE(k.Unit_ID, 0),
  COALESCE(u.Unit_Name, 'Tanpa Poli');

-- 3. Gabungan Pendapatan Harian per Klinik (Tindakan Klinik + Farmasi)
CREATE OR REPLACE VIEW vw_pendapatan_harian_klinik AS
SELECT
  s.klinik_id,
  c.nama_klinik,
  s.tanggal,
  SUM(s.pendapatan_tindakan) AS pendapatan_tindakan,
  SUM(s.pendapatan_farmasi) AS pendapatan_farmasi,
  SUM(s.pendapatan_tindakan + s.pendapatan_farmasi) AS total_pendapatan
FROM (
  SELECT
    t.klinik_id,
    DATE(t.Tgl_Transaksi) AS tanggal,
    COALESCE(SUM(t.Total), 0) AS pendapatan_tindakan,
    0 AS pendapatan_farmasi
  FROM TRANSAKSI t
  WHERE COALESCE(t.gcrecord, 0) = 0
  GROUP BY t.klinik_id, DATE(t.Tgl_Transaksi)

  UNION ALL

  SELECT
    r.klinik_id,
    DATE(r.TgInvoice) AS tanggal,
    0 AS pendapatan_tindakan,
    COALESCE(SUM(r.RpInvoice), 0) AS pendapatan_farmasi
  FROM FAR_RESEP r
  WHERE COALESCE(r.gcrecord, 0) = 0
  GROUP BY r.klinik_id, DATE(r.TgInvoice)
) s
INNER JOIN sync_clinics c
  ON s.klinik_id = c.klinik_id
GROUP BY s.klinik_id, c.nama_klinik, s.tanggal;

-- 4. Pertumbuhan Pasien Baru per Klinik per Hari
CREATE OR REPLACE VIEW vw_pertumbuhan_pasien_baru AS
SELECT
  p.klinik_id,
  c.nama_klinik,
  DATE(p.CreatedDate) AS tanggal,
  COUNT(*) AS pasien_baru
FROM PASIEN p
INNER JOIN sync_clinics c
  ON p.klinik_id = c.klinik_id
WHERE COALESCE(p.gcrecord, 0) = 0
  AND p.CreatedDate IS NOT NULL
GROUP BY p.klinik_id, c.nama_klinik, DATE(p.CreatedDate);

-- 5. Pemakaian Obat per Klinik & Item
CREATE OR REPLACE VIEW vw_pemakaian_obat AS
SELECT
  d.klinik_id,
  c.nama_klinik,
  DATE(r.TgInvoice) AS tanggal,
  d.ItemID,
  COALESCE(fp.Detail, TRIM(d.ItemDesc), 'Obat Tidak Diketahui') AS nama_obat,
  COALESCE(fp.SmallUnit, TRIM(d.Satuan), '-') AS satuan,
  COALESCE(SUM(d.Qty), 0) AS total_qty,
  COALESCE(SUM(d.RpNetto), 0) AS total_nilai
FROM FAR_RESEP_DETAIL d
INNER JOIN FAR_RESEP r
  ON d.NoInvoice = r.NoInvoice
  AND d.klinik_id = r.klinik_id
  AND COALESCE(r.gcrecord, 0) = 0
INNER JOIN sync_clinics c
  ON d.klinik_id = c.klinik_id
LEFT JOIN FAR_PRODUK fp
  ON d.ItemID = fp.ElementDetailKey
  AND d.klinik_id = fp.klinik_id
  AND COALESCE(fp.gcrecord, 0) = 0
WHERE COALESCE(d.gcrecord, 0) = 0
GROUP BY
  d.klinik_id,
  c.nama_klinik,
  DATE(r.TgInvoice),
  d.ItemID,
  COALESCE(fp.Detail, TRIM(d.ItemDesc), 'Obat Tidak Diketahui'),
  COALESCE(fp.SmallUnit, TRIM(d.Satuan), '-');

-- 6. Top Diagnosa (ICD-10) Aktif per Klinik
CREATE OR REPLACE VIEW vw_top_diagnosa AS
SELECT
  md.klinik_id,
  c.nama_klinik,
  DATE(k.Tgl_Kunjungan) AS tanggal,
  icd.ICD AS kode_icd,
  COALESCE(icd.Disease, md.Description, 'Tidak Diketahui') AS nama_diagnosa,
  COUNT(*) AS jumlah_kasus
FROM MR_Diagnosis md
INNER JOIN KUNJUNGAN k
  ON md.Kunjungan_ID = k.Kunjungan_ID
  AND md.klinik_id = k.klinik_id
  AND COALESCE(k.gcrecord, 0) = 0
INNER JOIN sync_clinics c
  ON md.klinik_id = c.klinik_id
LEFT JOIN MR_ICD icd
  ON md.ICD_ID = icd.ID
  AND md.klinik_id = icd.klinik_id
  AND COALESCE(icd.gcrecord, 0) = 0
WHERE COALESCE(md.gcrecord, 0) = 0
GROUP BY
  md.klinik_id,
  c.nama_klinik,
  DATE(k.Tgl_Kunjungan),
  icd.ICD,
  COALESCE(icd.Disease, md.Description, 'Tidak Diketahui');

-- 7. Monitor Status Sinkronisasi per Klinik & Tabel
CREATE OR REPLACE VIEW vw_sync_monitor AS
SELECT
  c.klinik_id,
  c.nama_klinik,
  c.host,
  c.port,
  c.db_name,
  c.is_active,
  w.table_name,
  w.last_synced_at,
  w.last_status,
  w.rows_affected,
  w.error_message,
  w.updated_at
FROM sync_clinics c
LEFT JOIN sync_watermarks w
  ON c.klinik_id = w.klinik_id;
