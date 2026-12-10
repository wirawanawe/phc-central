# PHC Multi-Klinik Data Sync Engine & Dashboard Analitik

Sistem konsolidasi data operasional multi-klinik yang menarik data secara incremental dari beberapa server **SQL Server** cabang ke satu database pusat **MySQL**, lengkap dengan **SQL Views Analitik** dan **Dashboard Web (Next.js + Tailwind CSS + Recharts)**.

---

## Arsitektur & Solusi Masalah Utama

1. **Anti-Bentrok ID Antar-Cabang (Composite Primary Key)**
   - Setiap tabel target di MySQL ditambahkan kolom `klinik_id VARCHAR(20) NOT NULL`, lalu dijadikan Composite Primary Key: `(klinik_id, <primary_key_asli>)`.
   - Seluruh `JOIN` pada SQL Views analitik mencocokkan `klinik_id` sekaligus ID relasinya (`ON k.No_MR = p.No_MR AND k.klinik_id = p.klinik_id`).
2. **Incremental Sync dengan Lookback Buffer (-2 Menit)**
   - Menarik perubahan data menggunakan `WHERE COALESCE(LastModifiedDate, CreatedDate) >= DATEADD(MINUTE, -2, ?)` (dan ekspresi timestamp yang sesuai untuk tabel seperti `Payment`, `FAR_RESEP`, `KUNJUNGAN`, `TRANSAKSI`).
   - Tabel detail (`TRANSAKSI_DETAIL`, `FAR_RESEP_DETAIL`) ditarik secara incremental via `JOIN` ke tabel headernya.
   - Tabel master kecil tanpa kolom audit (`FAR_PENJAMIN`, `ITEM_PRODUK`, `FAR_PRODUK`, `PaymentType`) menggunakan mode `FULL_UPSERT`.
3. **Penanganan Soft-Delete (`gcrecord`)**
   - Sync engine **tidak memfilter** `WHERE gcrecord = 0` saat membaca SQL Server. Baris yang baru dihapus (`gcrecord = 1`) tetap ditarik dan di-upsert ke MySQL (`ON DUPLICATE KEY UPDATE`).
   - Seluruh SQL Views analitik memfilter `WHERE COALESCE(gcrecord, 0) = 0`, sehingga data yang dihapus di cabang otomatis tidak ikut terhitung di dashboard.
4. **Fault Tolerance per Klinik & per Tabel**
   - Setiap cabang dan tabel dibungkus `try/except`. Jika satu server cabang offline atau timeout, error dicatat ke `sync_watermarks` dan `sync_logs`, lalu worker lanjut ke cabang berikutnya tanpa berhenti.

---

## Struktur Monorepo

```text
.
├── database/
│   ├── 01_sync_management.sql   # Tabel sync_clinics, sync_watermarks, sync_logs
│   ├── 02_clinic_tables.sql     # 17 tabel inti operasional klinik (Composite PK)
│   ├── 03_analytic_views.sql    # 7 SQL Views analitik & monitoring
│   └── 04_seed_simulation.sql   # Seeder simulasi 2 klinik (KLN-JKT & KLN-SBY) dengan ID bentrok
├── sync-engine/
│   ├── Dockerfile               # Python 3.12 + Microsoft ODBC Driver 18 for SQL Server
│   ├── requirements.txt
│   ├── verify_sync.py           # Skrip verifikasi 4 skenario (ID kembar, update, soft-delete, fault tolerance)
│   └── src/
│       ├── config.py            # Loader .env & konfigurasi SSL/TLS
│       ├── table_registry.py    # Definisi 17 tabel inti & strategi sync
│       ├── db.py                # Koneksi pyodbc (SQL Server) & mysql-connector-python (MySQL)
│       ├── sync_worker.py       # Mesin incremental sync & batch upsert
│       └── main.py              # Scheduler APScheduler (default tiap 5 menit) + mode --once
├── dashboard/
│   ├── Dockerfile
│   └── src/
│       ├── lib/db.ts            # Pool mysql2/promise (parameterized query)
│       ├── app/api/
│       │   ├── analytics/route.ts
│       │   └── sync-monitor/route.ts
│       └── components/DashboardClient.tsx
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## Panduan Setup & Menjalankan Sistem

### Opsi A: Menggunakan Docker Compose (Direkomendasikan)

1. Salin konfigurasi environment:
   ```bash
   cp .env.example .env
   ```
   Sesuaikan password dan pengaturan SSL di `.env`.

2. Jalankan seluruh layanan (MySQL + Sync Engine + Dashboard):
   ```bash
   docker compose up -d --build
   ```
   Saat pertama kali menyala, MySQL otomatis mengeksekusi seluruh skrip di `/database/01_*.sql` sampai `04_seed_simulation.sql`.

3. Buka Dashboard Analitik di browser:
   - `http://localhost:3000`

---

### Opsi B: Menjalankan Secara Lokal (Tanpa Docker)

#### 1. Database MySQL
Pastikan server MySQL 8.0+ berjalan, lalu jalankan skrip DDL secara berurutan:
```bash
mysql -u root -p < database/01_sync_management.sql
mysql -u root -p < database/02_clinic_tables.sql
mysql -u root -p < database/03_analytic_views.sql
mysql -u root -p < database/04_seed_simulation.sql
```

#### 2. Verifikasi Sync Engine (Tanpa Perlu SQL Server Fisik)
```bash
cd sync-engine
python3 verify_sync.py
```
Skrip ini memverifikasi 4 skenario utama:
- **(a)** ID kembar antar-klinik tersimpan terpisah.
- **(b)** Perubahan `LastModifiedDate` meng-update baris yang sudah ada di pusat.
- **(c)** Perubahan `gcrecord = 1` ter-sync ke pusat dan otomatis hilang dari View analitik.
- **(d)** Server klinik offline tercatat error-nya tanpa menghentikan sinkronisasi klinik lain.

#### 3. Menjalankan Sync Engine ke SQL Server Nyata
```bash
cd sync-engine
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Jalankan sekali jalan:
python -m src.main --once

# Atau jalankan scheduler berkala (tiap SYNC_INTERVAL_MINUTES menit):
python -m src.main
```

#### 4. Menjalankan Dashboard Next.js
```bash
cd dashboard
npm install
MYSQL_HOST=127.0.0.1 MYSQL_USER=phc_app MYSQL_PASSWORD=phc_app_secret MYSQL_DATABASE=phc_central npm run dev
```

---

## Cara Menambah Cabang Klinik Baru

Tidak perlu mengubah kode maupun me-restart `sync-engine`. Cukup tambahkan 1 baris di tabel `sync_clinics` pada database pusat MySQL:

```sql
USE phc_central;

INSERT INTO sync_clinics (
  klinik_id, nama_klinik, host, port, db_name, username, password, use_ssl, is_active
) VALUES (
  'KLN-BDG',
  'Klinik PHC Bandung',
  '10.10.3.11',
  1433,
  'DB_KLINIK_PHC',
  'sync_reader',
  'PASSWORD_AMAN_CABANG_BDG',
  1,
  1
);
```

Pada siklus sinkronisasi berikutnya (maksimal 5 menit kemudian), `sync-engine` akan:
1. Mendeteksi `KLN-BDG` sebagai cabang aktif baru.
2. Melakukan **Initial Sync** untuk seluruh 17 tabel inti (karena watermark masih kosong).
3. Menyimpan watermark awal ke `sync_watermarks` dan beralih ke mode **Incremental Sync** pada siklus-siklus berikutnya.
4. Cabang `KLN-BDG` otomatis muncul di dropdown filter **Cabang Klinik** dan panel **Sync Monitor** pada Dashboard.

> **Tips Keamanan Produksi:** Buat login SQL Server khusus *read-only* (`db_datareader`) di setiap server cabang, aktifkan `use_ssl = 1`, dan batasi akses port `1433` hanya dari IP server `sync-engine` melalui VPN/firewall internal.
