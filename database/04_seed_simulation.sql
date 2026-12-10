-- ============================================================================
-- 04_seed_simulation.sql
-- Seeder Simulasi 2 Klinik dengan ID Bentrok (KLN-JKT vs KLN-SBY)
-- Membuktikan:
--   1. ID identik antar-cabang (No_MR, Unit_ID, Dokter_ID, Kunjungan_ID,
--      No_Transaksi, NoInvoice) tersimpan aman berkat Composite PK (klinik_id, PK).
--   2. Baris dengan gcrecord = 1 tetap tersimpan di tabel fisik, tetapi
--      otomatis tidak ikut terhitung di seluruh SQL Views analitik.
-- ============================================================================

USE phc_central;

-- 1. Daftarkan 2 Cabang Klinik Simulasi
INSERT INTO sync_clinics (klinik_id, nama_klinik, host, port, db_name, username, password, use_ssl, is_active)
VALUES
  ('KLN-JKT', 'Klinik PHC Jakarta Pusat',   '10.10.1.11', 1433, 'DB_KLINIK_PHC', 'sync_reader', 'CHANGE_ME_JKT', 1, 1),
  ('KLN-SBY', 'Klinik PHC Surabaya Barat',  '10.10.2.11', 1433, 'DB_KLINIK_PHC', 'sync_reader', 'CHANGE_ME_SBY', 1, 1)
ON DUPLICATE KEY UPDATE
  nama_klinik = VALUES(nama_klinik),
  is_active   = VALUES(is_active);

-- 2. Master UNIT (Poli) — ID BENTROK: Unit_ID 1, 2, 3 ada di kedua klinik
INSERT INTO UNIT (klinik_id, Unit_ID, Unit_Name, Unit_Type_ID, Biaya_Daftar, Biaya_Dokter, CreatedDate, LastModifiedDate, gcrecord)
VALUES
  ('KLN-JKT', 1, 'Poli Umum',     1, 25000, 75000, DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0),
  ('KLN-JKT', 2, 'Poli Gigi',     1, 30000, 110000, DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0),
  ('KLN-JKT', 3, 'Poli Anak',     1, 30000, 120000, DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0),
  ('KLN-SBY', 1, 'Poli Umum',     1, 20000, 65000, DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0),
  ('KLN-SBY', 2, 'Poli Gigi',     1, 25000, 95000, DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0),
  ('KLN-SBY', 3, 'Poli Penyakit Dalam', 1, 30000, 130000, DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0)
ON DUPLICATE KEY UPDATE Unit_Name = VALUES(Unit_Name), gcrecord = VALUES(gcrecord);

-- 3. Master DOKTER — ID BENTROK: Dokter_ID 1, 2, 3 ada di kedua klinik
INSERT INTO DOKTER (klinik_id, Dokter_ID, Dokter_Name, FullName, Unit_ID, Dr_Aktif, CreatedDate, LastModifiedDate, gcrecord)
VALUES
  ('KLN-JKT', 1, 'dr. Andi Wijaya',    'dr. Andi Wijaya',         1, 1, DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0),
  ('KLN-JKT', 2, 'drg. Rina Sari',     'drg. Rina Sari',          2, 1, DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0),
  ('KLN-JKT', 3, 'dr. Maya Putri, SpA','dr. Maya Putri, Sp.A',    3, 1, DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0),
  ('KLN-SBY', 1, 'dr. Budi Santoso',   'dr. Budi Santoso',        1, 1, DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0),
  ('KLN-SBY', 2, 'drg. Dewi Lestari',  'drg. Dewi Lestari',       2, 1, DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0),
  ('KLN-SBY', 3, 'dr. Hendra, SpPD',   'dr. Hendra Gunawan, SpPD',3, 1, DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0)
ON DUPLICATE KEY UPDATE Dokter_Name = VALUES(Dokter_Name), gcrecord = VALUES(gcrecord);

-- 4. Master Penjamin & PaymentType — ID BENTROK
INSERT INTO FAR_PENJAMIN (klinik_id, PenjaminKey, Description, IsBerlaku, gcrecord)
VALUES
  ('KLN-JKT', 1, 'Umum / Pribadi', 1, 0),
  ('KLN-JKT', 2, 'BPJS Kesehatan', 1, 0),
  ('KLN-JKT', 3, 'Asuransi Korporat', 1, 0),
  ('KLN-SBY', 1, 'Umum / Pribadi', 1, 0),
  ('KLN-SBY', 2, 'BPJS Kesehatan', 1, 0),
  ('KLN-SBY', 3, 'Asuransi Korporat', 1, 0)
ON DUPLICATE KEY UPDATE Description = VALUES(Description), gcrecord = VALUES(gcrecord);

INSERT INTO PaymentType (klinik_id, ID, Code, Name)
VALUES
  ('KLN-JKT', 1, 'CSH', 'Tunai'),
  ('KLN-JKT', 2, 'QRS', 'QRIS'),
  ('KLN-SBY', 1, 'CSH', 'Tunai'),
  ('KLN-SBY', 2, 'QRS', 'QRIS')
ON DUPLICATE KEY UPDATE Name = VALUES(Name);

-- 5. Master Tindakan & Obat — ID BENTROK
INSERT INTO ITEM_PRODUK (klinik_id, Item_Produk_ID, Item_Produk_Name, Item_Type_ID, IsBerlaku, gcrecord, CreatedDate)
VALUES
  ('KLN-JKT', 101, 'Konsultasi Dokter Umum', 1, 1, 0, DATE_SUB(NOW(), INTERVAL 30 DAY)),
  ('KLN-JKT', 102, 'Scaling Gigi',           2, 1, 0, DATE_SUB(NOW(), INTERVAL 30 DAY)),
  ('KLN-JKT', 103, 'Konsultasi Spesialis Anak', 1, 1, 0, DATE_SUB(NOW(), INTERVAL 30 DAY)),
  ('KLN-SBY', 101, 'Konsultasi Dokter Umum', 1, 1, 0, DATE_SUB(NOW(), INTERVAL 30 DAY)),
  ('KLN-SBY', 102, 'Tambal Gigi Komposit',   2, 1, 0, DATE_SUB(NOW(), INTERVAL 30 DAY)),
  ('KLN-SBY', 103, 'Cek EKG & Konsultasi',   1, 1, 0, DATE_SUB(NOW(), INTERVAL 30 DAY))
ON DUPLICATE KEY UPDATE Item_Produk_Name = VALUES(Item_Produk_Name);

INSERT INTO FAR_PRODUK (klinik_id, ElementDetailKey, Detail, HNA, HNAJual, SmallUnit, Berlaku, gcrecord)
VALUES
  ('KLN-JKT', 501, 'Paracetamol 500mg',  1500, 2500, 'Strip', 1, 0),
  ('KLN-JKT', 502, 'Amoxicillin 500mg',  4000, 6500, 'Strip', 1, 0),
  ('KLN-JKT', 503, 'Vitamin C 500mg',    3000, 5000, 'Strip', 1, 0),
  ('KLN-SBY', 501, 'Paracetamol 500mg',  1400, 2300, 'Strip', 1, 0),
  ('KLN-SBY', 502, 'Cefadroxil 500mg',   5500, 8500, 'Strip', 1, 0),
  ('KLN-SBY', 503, 'Omeprazole 20mg',    4500, 7500, 'Strip', 1, 0)
ON DUPLICATE KEY UPDATE Detail = VALUES(Detail);

INSERT INTO MR_ICD (klinik_id, ID, ICD, Disease, CreatedDate, LastModifiedDate, gcrecord)
VALUES
  ('KLN-JKT', 1, 'J06.9', 'Acute upper respiratory infection', DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0),
  ('KLN-JKT', 2, 'K02.9', 'Dental caries, unspecified',        DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0),
  ('KLN-SBY', 1, 'J06.9', 'Acute upper respiratory infection', DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0),
  ('KLN-SBY', 2, 'I10',   'Essential (primary) hypertension',  DATE_SUB(NOW(), INTERVAL 30 DAY), NULL, 0)
ON DUPLICATE KEY UPDATE Disease = VALUES(Disease);

-- 6. Data PASIEN — ID BENTROK: No_MR 'MR000001' s/d 'MR000004' ada di kedua klinik
INSERT INTO PASIEN (klinik_id, No_MR, Nama_Pasien, JK, PenjaminKey, CreatedDate, LastModifiedDate, gcrecord)
VALUES
  -- Jakarta
  ('KLN-JKT', 'MR000001', 'Ahmad Fauzi (JKT)',       1, 1, DATE_SUB(NOW(), INTERVAL 6 DAY), NULL, 0),
  ('KLN-JKT', 'MR000002', 'Siti Rahmawati (JKT)',    2, 2, DATE_SUB(NOW(), INTERVAL 5 DAY), NULL, 0),
  ('KLN-JKT', 'MR000003', 'Bambang Pratama (JKT)',   1, 3, DATE_SUB(NOW(), INTERVAL 3 DAY), NULL, 0),
  ('KLN-JKT', 'MR000004', 'Pasien Dihapus (JKT)',    2, 1, DATE_SUB(NOW(), INTERVAL 2 DAY), NOW(), 1),
  -- Surabaya (No_MR sama persis!)
  ('KLN-SBY', 'MR000001', 'Eko Prasetyo (SBY)',      1, 2, DATE_SUB(NOW(), INTERVAL 6 DAY), NULL, 0),
  ('KLN-SBY', 'MR000002', 'Nadia Kusuma (SBY)',      2, 1, DATE_SUB(NOW(), INTERVAL 4 DAY), NULL, 0),
  ('KLN-SBY', 'MR000003', 'Rizky Ramadhan (SBY)',    1, 3, DATE_SUB(NOW(), INTERVAL 1 DAY), NULL, 0),
  ('KLN-SBY', 'MR000004', 'Pasien Dihapus (SBY)',    1, 1, DATE_SUB(NOW(), INTERVAL 1 DAY), NOW(), 1)
ON DUPLICATE KEY UPDATE Nama_Pasien = VALUES(Nama_Pasien), gcrecord = VALUES(gcrecord);

-- 7. Data KUNJUNGAN — ID BENTROK: 'KJ000001' s/d 'KJ000006' di kedua klinik
INSERT INTO KUNJUNGAN (klinik_id, Kunjungan_ID, Tgl_Kunjungan, No_MR, Unit_ID, Dokter_ID, PenjaminKey, IsBaru, Tgl_Entry, gcrecord)
VALUES
  -- Jakarta (5 aktif, 1 soft-deleted)
  ('KLN-JKT', 'KJ000001', DATE_SUB(NOW(), INTERVAL 6 DAY), 'MR000001', 1, 1, 1, 1, DATE_SUB(NOW(), INTERVAL 6 DAY), 0),
  ('KLN-JKT', 'KJ000002', DATE_SUB(NOW(), INTERVAL 5 DAY), 'MR000002', 2, 2, 2, 1, DATE_SUB(NOW(), INTERVAL 5 DAY), 0),
  ('KLN-JKT', 'KJ000003', DATE_SUB(NOW(), INTERVAL 4 DAY), 'MR000001', 1, 1, 1, 0, DATE_SUB(NOW(), INTERVAL 4 DAY), 0),
  ('KLN-JKT', 'KJ000004', DATE_SUB(NOW(), INTERVAL 3 DAY), 'MR000003', 3, 3, 3, 1, DATE_SUB(NOW(), INTERVAL 3 DAY), 0),
  ('KLN-JKT', 'KJ000005', DATE_SUB(NOW(), INTERVAL 1 DAY), 'MR000002', 1, 1, 2, 0, DATE_SUB(NOW(), INTERVAL 1 DAY), 0),
  ('KLN-JKT', 'KJ000006', DATE_SUB(NOW(), INTERVAL 1 DAY), 'MR000004', 2, 2, 1, 1, DATE_SUB(NOW(), INTERVAL 1 DAY), 1),
  -- Surabaya (5 aktif, 1 soft-deleted — Kunjungan_ID bentrok!)
  ('KLN-SBY', 'KJ000001', DATE_SUB(NOW(), INTERVAL 6 DAY), 'MR000001', 1, 1, 2, 1, DATE_SUB(NOW(), INTERVAL 6 DAY), 0),
  ('KLN-SBY', 'KJ000002', DATE_SUB(NOW(), INTERVAL 4 DAY), 'MR000002', 2, 2, 1, 1, DATE_SUB(NOW(), INTERVAL 4 DAY), 0),
  ('KLN-SBY', 'KJ000003', DATE_SUB(NOW(), INTERVAL 3 DAY), 'MR000001', 3, 3, 2, 0, DATE_SUB(NOW(), INTERVAL 3 DAY), 0),
  ('KLN-SBY', 'KJ000004', DATE_SUB(NOW(), INTERVAL 2 DAY), 'MR000002', 1, 1, 1, 0, DATE_SUB(NOW(), INTERVAL 2 DAY), 0),
  ('KLN-SBY', 'KJ000005', DATE_SUB(NOW(), INTERVAL 1 DAY), 'MR000003', 3, 3, 3, 1, DATE_SUB(NOW(), INTERVAL 1 DAY), 0),
  ('KLN-SBY', 'KJ000006', DATE_SUB(NOW(), INTERVAL 1 DAY), 'MR000004', 1, 1, 1, 1, DATE_SUB(NOW(), INTERVAL 1 DAY), 1)
ON DUPLICATE KEY UPDATE gcrecord = VALUES(gcrecord);

-- 8. Diagnosa
INSERT INTO MR_Diagnosis (klinik_id, ID, Kunjungan_ID, ICD_ID, Description, CreatedDate, LastModifiedDate, gcrecord)
VALUES
  ('KLN-JKT', 1, 'KJ000001', 1, 'ISPA Ringan',     DATE_SUB(NOW(), INTERVAL 6 DAY), NULL, 0),
  ('KLN-JKT', 2, 'KJ000002', 2, 'Karies Gigi',     DATE_SUB(NOW(), INTERVAL 5 DAY), NULL, 0),
  ('KLN-SBY', 1, 'KJ000001', 1, 'Batuk Pilek',     DATE_SUB(NOW(), INTERVAL 6 DAY), NULL, 0),
  ('KLN-SBY', 2, 'KJ000003', 2, 'Hipertensi',      DATE_SUB(NOW(), INTERVAL 3 DAY), NULL, 0)
ON DUPLICATE KEY UPDATE gcrecord = VALUES(gcrecord);

-- 9. TRANSAKSI & DETAIL — ID BENTROK: 'TRX00001' s/d 'TRX00006'
INSERT INTO TRANSAKSI (klinik_id, No_Transaksi, Kunjungan_ID, Tgl_Transaksi, No_MR, EntryDate, Tgl_Entry, IsClose, Total, TotalPenjamin, TotalPasien, gcrecord)
VALUES
  -- Jakarta
  ('KLN-JKT', 'TRX00001', 'KJ000001', DATE_SUB(NOW(), INTERVAL 6 DAY), 'MR000001', DATE_SUB(NOW(), INTERVAL 6 DAY), DATE_SUB(NOW(), INTERVAL 6 DAY), 1, 150000, 0,      150000, 0),
  ('KLN-JKT', 'TRX00002', 'KJ000002', DATE_SUB(NOW(), INTERVAL 5 DAY), 'MR000002', DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 5 DAY), 1, 350000, 250000, 100000, 0),
  ('KLN-JKT', 'TRX00003', 'KJ000003', DATE_SUB(NOW(), INTERVAL 4 DAY), 'MR000001', DATE_SUB(NOW(), INTERVAL 4 DAY), DATE_SUB(NOW(), INTERVAL 4 DAY), 1, 125000, 0,      125000, 0),
  ('KLN-JKT', 'TRX00004', 'KJ000004', DATE_SUB(NOW(), INTERVAL 3 DAY), 'MR000003', DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY), 1, 275000, 275000, 0,      0),
  ('KLN-JKT', 'TRX00005', 'KJ000005', DATE_SUB(NOW(), INTERVAL 1 DAY), 'MR000002', DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY), 1, 180000, 180000, 0,      0),
  ('KLN-JKT', 'TRX00006', 'KJ000006', DATE_SUB(NOW(), INTERVAL 1 DAY), 'MR000004', DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY), 1, 999000, 0,      999000, 1),
  -- Surabaya (No_Transaksi sama persis!)
  ('KLN-SBY', 'TRX00001', 'KJ000001', DATE_SUB(NOW(), INTERVAL 6 DAY), 'MR000001', DATE_SUB(NOW(), INTERVAL 6 DAY), DATE_SUB(NOW(), INTERVAL 6 DAY), 1, 110000, 110000, 0,      0),
  ('KLN-SBY', 'TRX00002', 'KJ000002', DATE_SUB(NOW(), INTERVAL 4 DAY), 'MR000002', DATE_SUB(NOW(), INTERVAL 4 DAY), DATE_SUB(NOW(), INTERVAL 4 DAY), 1, 290000, 0,      290000, 0),
  ('KLN-SBY', 'TRX00003', 'KJ000003', DATE_SUB(NOW(), INTERVAL 3 DAY), 'MR000001', DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY), 1, 220000, 220000, 0,      0),
  ('KLN-SBY', 'TRX00004', 'KJ000004', DATE_SUB(NOW(), INTERVAL 2 DAY), 'MR000002', DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY), 1, 130000, 0,      130000, 0),
  ('KLN-SBY', 'TRX00005', 'KJ000005', DATE_SUB(NOW(), INTERVAL 1 DAY), 'MR000003', DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY), 1, 310000, 310000, 0,      0),
  ('KLN-SBY', 'TRX00006', 'KJ000006', DATE_SUB(NOW(), INTERVAL 1 DAY), 'MR000004', DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY), 1, 888000, 0,      888000, 1)
ON DUPLICATE KEY UPDATE Total = VALUES(Total), gcrecord = VALUES(gcrecord);

INSERT INTO TRANSAKSI_DETAIL (klinik_id, No_Transaksi, No_Urut, Tgl_Tindakan, Item_Produk_ID, Harga, Qty, Disc, Jumlah, gcrecord)
VALUES
  ('KLN-JKT', 'TRX00001', 1, DATE_SUB(NOW(), INTERVAL 6 DAY), 101, 150000, 1, 0, 150000, 0),
  ('KLN-JKT', 'TRX00002', 1, DATE_SUB(NOW(), INTERVAL 5 DAY), 102, 350000, 1, 0, 350000, 0),
  ('KLN-SBY', 'TRX00001', 1, DATE_SUB(NOW(), INTERVAL 6 DAY), 101, 110000, 1, 0, 110000, 0),
  ('KLN-SBY', 'TRX00002', 1, DATE_SUB(NOW(), INTERVAL 4 DAY), 102, 290000, 1, 0, 290000, 0)
ON DUPLICATE KEY UPDATE Jumlah = VALUES(Jumlah), gcrecord = VALUES(gcrecord);

-- 10. FAR_RESEP & FAR_RESEP_DETAIL — ID BENTROK: 'RSP00001' s/d 'RSP00003'
INSERT INTO FAR_RESEP (klinik_id, NoInvoice, TgInvoice, PasienDesc, PenjaminID, DokterID, RpInvoice, JumlahBayar, CreatedTime, ModifiedTime, gcrecord, No_MR, Kunjungan_ID)
VALUES
  ('KLN-JKT', 'RSP00001', DATE_SUB(NOW(), INTERVAL 6 DAY), 'Ahmad Fauzi (JKT)',    1, 1, 45000,  45000,  DATE_SUB(NOW(), INTERVAL 6 DAY), NULL, 0, 'MR000001', 'KJ000001'),
  ('KLN-JKT', 'RSP00002', DATE_SUB(NOW(), INTERVAL 3 DAY), 'Bambang Pratama (JKT)',3, 3, 85000,  85000,  DATE_SUB(NOW(), INTERVAL 3 DAY), NULL, 0, 'MR000003', 'KJ000004'),
  ('KLN-JKT', 'RSP00003', DATE_SUB(NOW(), INTERVAL 1 DAY), 'Pasien Dihapus (JKT)', 1, 2, 500000, 500000, DATE_SUB(NOW(), INTERVAL 1 DAY), NOW(), 1, 'MR000004', 'KJ000006'),
  ('KLN-SBY', 'RSP00001', DATE_SUB(NOW(), INTERVAL 6 DAY), 'Eko Prasetyo (SBY)',   2, 1, 52000,  52000,  DATE_SUB(NOW(), INTERVAL 6 DAY), NULL, 0, 'MR000001', 'KJ000001'),
  ('KLN-SBY', 'RSP00002', DATE_SUB(NOW(), INTERVAL 2 DAY), 'Nadia Kusuma (SBY)',   1, 1, 68000,  68000,  DATE_SUB(NOW(), INTERVAL 2 DAY), NULL, 0, 'MR000002', 'KJ000004'),
  ('KLN-SBY', 'RSP00003', DATE_SUB(NOW(), INTERVAL 1 DAY), 'Pasien Dihapus (SBY)', 1, 1, 400000, 400000, DATE_SUB(NOW(), INTERVAL 1 DAY), NOW(), 1, 'MR000004', 'KJ000006')
ON DUPLICATE KEY UPDATE RpInvoice = VALUES(RpInvoice), gcrecord = VALUES(gcrecord);

INSERT INTO FAR_RESEP_DETAIL (klinik_id, NoInvoice, NoUrut, ItemID, ItemDesc, Satuan, Qty, Harga, RpNetto, gcrecord)
VALUES
  ('KLN-JKT', 'RSP00001', 1, 501, 'Paracetamol 500mg', 'Strip', 6, 2500, 15000, 0),
  ('KLN-JKT', 'RSP00001', 2, 503, 'Vitamin C 500mg',   'Strip', 6, 5000, 30000, 0),
  ('KLN-JKT', 'RSP00002', 1, 502, 'Amoxicillin 500mg', 'Strip', 10, 6500, 65000, 0),
  ('KLN-JKT', 'RSP00002', 2, 503, 'Vitamin C 500mg',   'Strip', 4, 5000, 20000, 0),
  ('KLN-SBY', 'RSP00001', 1, 501, 'Paracetamol 500mg', 'Strip', 8, 2300, 18400, 0),
  ('KLN-SBY', 'RSP00001', 2, 502, 'Cefadroxil 500mg',  'Strip', 4, 8400, 33600, 0),
  ('KLN-SBY', 'RSP00002', 1, 503, 'Omeprazole 20mg',   'Strip', 9, 7500, 67500, 0)
ON DUPLICATE KEY UPDATE Qty = VALUES(Qty), gcrecord = VALUES(gcrecord);

-- 11. Watermark & Log Awal untuk Monitoring Dashboard
INSERT INTO sync_watermarks (klinik_id, table_name, last_synced_at, last_status, rows_affected, error_message)
VALUES
  ('KLN-JKT', 'PASIEN',           NOW(), 'SUCCESS', 4, NULL),
  ('KLN-JKT', 'KUNJUNGAN',        NOW(), 'SUCCESS', 6, NULL),
  ('KLN-JKT', 'TRANSAKSI',        NOW(), 'SUCCESS', 6, NULL),
  ('KLN-JKT', 'FAR_RESEP',        NOW(), 'SUCCESS', 3, NULL),
  ('KLN-SBY', 'PASIEN',           NOW(), 'SUCCESS', 4, NULL),
  ('KLN-SBY', 'KUNJUNGAN',        NOW(), 'SUCCESS', 6, NULL),
  ('KLN-SBY', 'TRANSAKSI',        NOW(), 'SUCCESS', 6, NULL),
  ('KLN-SBY', 'FAR_RESEP',        NOW(), 'SUCCESS', 3, NULL)
ON DUPLICATE KEY UPDATE
  last_synced_at = VALUES(last_synced_at),
  last_status    = VALUES(last_status),
  rows_affected  = VALUES(rows_affected);
