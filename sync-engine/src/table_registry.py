"""Registrasi 17 tabel inti operasional klinik dan strategi sinkronisasinya."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

SyncMode = Literal["INCREMENTAL", "FULL_UPSERT", "INCREMENTAL_VIA_HEADER"]


@dataclass(frozen=True)
class HeaderJoinSpec:
    header_table: str
    join_on: str
    header_watermark_expr: str


@dataclass(frozen=True)
class TableSpec:
    table_name: str
    pk_columns: tuple[str, ...]
    # Daftar tuple (source_col_mssql, target_col_mysql)
    columns: tuple[tuple[str, str], ...]
    sync_mode: SyncMode
    watermark_expr: str | None = None
    header_join: HeaderJoinSpec | None = None
    has_gcrecord: bool = True

    @property
    def target_columns(self) -> list[str]:
        return [dst for _, dst in self.columns]

    @property
    def source_columns(self) -> list[str]:
        return [src for src, _ in self.columns]


def _cols(*names: str, gc_source: str | None = "gcrecord") -> tuple[tuple[str, str], ...]:
    """Helper membangun pemetaan kolom identik dengan normalisasi gcrecord."""
    pairs: list[tuple[str, str]] = []
    for name in names:
        if gc_source is not None and name == gc_source:
            pairs.append((gc_source, "gcrecord"))
        else:
            pairs.append((name, name))
    return tuple(pairs)


TABLE_REGISTRY: tuple[TableSpec, ...] = (
    # --- 1. MASTER DATA ---
    TableSpec(
        table_name="UNIT",
        pk_columns=("Unit_ID",),
        columns=_cols(
            "Unit_ID", "Unit_Name", "Unit_Type_ID", "Biaya_Daftar", "Biaya_Dokter",
            "Biaya_Daftar_Kontraktor", "Biaya_Dokter_kontraktor_RS",
            "Biaya_Dokter_kontraktor_Dr", "CreatedDate", "CreatedBy",
            "LastModifiedDate", "LastModifiedBy", "gcrecord", "Unit_ID_APLN",
            "IHS_Number", "IHS_Name",
            gc_source="gcrecord",
        ),
        sync_mode="INCREMENTAL",
        watermark_expr="COALESCE(LastModifiedDate, CreatedDate)",
    ),
    TableSpec(
        table_name="DOKTER",
        pk_columns=("Dokter_ID",),
        columns=_cols(
            "Dokter_ID", "Dokter_Name", "Alamat", "NoTelp", "FullName", "Title",
            "SubTitle", "NoSIP", "Dr_Aktif", "UserID", "Unit_ID", "isSenin",
            "isSelasa", "isRabu", "isKamis", "isJumat", "isSabtu", "Description",
            "CreatedBy", "CreatedDate", "LastModifiedBy", "LastModifiedDate",
            "gcrecord", "IsSyncServerPHC", "IHS_Number", "IHS_Name", "NoKTP",
            gc_source="gcrecord",
        ),
        sync_mode="INCREMENTAL",
        watermark_expr="COALESCE(LastModifiedDate, CreatedDate)",
    ),
    TableSpec(
        table_name="FAR_PENJAMIN",
        pk_columns=("PenjaminKey",),
        columns=_cols(
            "PenjaminKey", "Description", "PenjaminAddress", "PenjaminPhone",
            "PenjaminFax", "PenjaminContactPerson", "Tarif_Group_ID", "IsBerlaku",
            "gcrecord", "GuarantorMemberID", "IsSyncServerPHC",
            gc_source="gcrecord",
        ),
        sync_mode="FULL_UPSERT",
    ),
    TableSpec(
        table_name="PERUSAHAAN",
        pk_columns=("Perusahaan_ID",),
        columns=_cols(
            "Perusahaan_ID", "PenjaminKey", "Perusahaan_Name", "Alamat",
            "Keterangan", "IsAktif", "CreatedDate", "CreatedBy",
            "LastModifiedDate", "LastModifiedBy", "gcrecord",
            gc_source="gcrecord",
        ),
        sync_mode="INCREMENTAL",
        watermark_expr="COALESCE(LastModifiedDate, CreatedDate)",
    ),
    TableSpec(
        table_name="ITEM_PRODUK",
        pk_columns=("Item_Produk_ID",),
        columns=_cols(
            "Item_Produk_ID", "Item_Produk_Name", "Item_Produk_Desc",
            "Item_Type_ID", "IsViewKomponen", "IsBerlaku", "GcRecord",
            "CreatedBy", "CreatedDate",
            gc_source="GcRecord",
        ),
        sync_mode="FULL_UPSERT",
    ),
    TableSpec(
        table_name="FAR_PRODUK",
        pk_columns=("ElementDetailKey",),
        columns=_cols(
            "ElementDetailKey", "Detail", "DetailDescription", "HNA", "HNAJual",
            "SmallUnit", "MediumUnit", "LargeUnit", "factor_3", "QtyMin",
            "UserIDInput", "UserIDModify", "Berlaku", "GCRecord", "ReffID",
            "KFA_Code", "IsSyncServerPHC", "APLN_Code", "IHS_Number",
            gc_source="GCRecord",
        ),
        sync_mode="FULL_UPSERT",
    ),
    TableSpec(
        table_name="PaymentType",
        pk_columns=("ID",),
        columns=_cols("ID", "Code", "Name", gc_source=None),
        sync_mode="FULL_UPSERT",
        has_gcrecord=False,
    ),
    TableSpec(
        table_name="MR_ICD",
        pk_columns=("ID",),
        columns=_cols(
            "ID", "ICD", "DTD", "DTD_ID", "Parent", "Disease", "APLN_ICD",
            "isClaim_APLN", "Description", "CreatedBy", "CreatedDate",
            "LastModifiedBy", "LastModifiedDate", "gcrecord",
            gc_source="gcrecord",
        ),
        sync_mode="INCREMENTAL",
        watermark_expr="COALESCE(LastModifiedDate, CreatedDate)",
    ),
    # --- 2. PASIEN, KUNJUNGAN & DIAGNOSA ---
    TableSpec(
        table_name="PASIEN",
        pk_columns=("No_MR",),
        columns=_cols(
            "No_MR", "Title_ID", "Nama_Pasien", "Nama_Panggilan", "Nama_Keluarga",
            "Tempat_Lahir", "Tgl_Lahir", "JK", "Gol_Darah", "Rhesus",
            "Warga_Negara", "Agama_ID", "Status_Marital", "Pendidikan_ID",
            "Pekerjaan_ID", "Alamat", "Kelurahan_ID", "Kecamatan_ID", "Kota_ID",
            "Propinsi_ID", "KodePos", "NoTelp", "NoIdentitas", "JnsIdentitas",
            "TglBerlakuIdentitas", "Status_Peserta", "Urut_Peserta",
            "Nama_Peserta", "No_KPK", "Bagian", "PenjaminKey", "Perusahaan_ID",
            "CreatedDate", "CreatedBy", "LastModifiedDate", "LastModifiedBy",
            "GcRecord", "Branch_ID", "PasienID_PHC", "No_MR_Parent",
            "IsSyncServerPHC", "IHS_Number", "IHS_Name", "PHC_Number",
            gc_source="GcRecord",
        ),
        sync_mode="INCREMENTAL",
        watermark_expr="COALESCE(LastModifiedDate, CreatedDate)",
    ),
    TableSpec(
        table_name="KUNJUNGAN",
        pk_columns=("Kunjungan_ID",),
        columns=_cols(
            "Kunjungan_ID", "Tgl_Kunjungan", "No_MR", "Unit_ID", "Dokter_ID",
            "PenjaminKey", "Perusahaan_ID", "Status_Peserta", "Nama_Peserta",
            "No_KPK", "Bagian", "Jenis_Perujuk", "Nama_Perujuk", "IsRanap",
            "Tgl_Keluar", "IsKeluar", "Tgl_Entry", "User_ID", "User_ID_Batal",
            "Tgl_Batal", "Alasan_Batal", "Tgl_Shift", "Shift", "NoAntrian",
            "IsBaru", "IsBerkasMasuk", "TglBerkasMasuk", "Catatan", "KepadaRujuk",
            "MohonRujuk", "CatatanRujuk", "IsSuratSakit", "MR_BB", "MR_TB",
            "MR_LP", "MR_Sistolik", "MR_Diastolik", "MR_SpO2", "MR_Nadi", "MR_RR",
            "MR_Telinga", "MR_Mata", "MR_Suhu", "MR_S", "MR_O", "MR_A", "MR_P",
            "IHS_CarePlan", "RujukJenis", "RujukFKTL", "KategoriSakit",
            "JmlHariSakit", "TglSakitAwal", "TglSakitAkhir", "IsSuratSehat",
            "Branch_ID", "GcRecord", "KunjunganID_PHC", "IsSyncServerPHC",
            "IHS_Number", "PHC_Number", "Prefix", "Prioritas", "KeteranganSehat",
            "RujukType", "RujukPoliklinik", "IsRujukan", "MR_GDS", "MR_GDP",
            gc_source="GcRecord",
        ),
        sync_mode="INCREMENTAL",
        watermark_expr="COALESCE(Tgl_Batal, Tgl_Keluar, Tgl_Entry, Tgl_Kunjungan)",
    ),
    TableSpec(
        table_name="MR_Diagnosis",
        pk_columns=("ID",),
        columns=_cols(
            "ID", "Kunjungan_ID", "Type_ID", "Case_ID", "ICD_ID", "FinalState_ID",
            "Description", "CreatedBy", "CreatedDate", "LastModifiedBy",
            "LastModifiedDate", "gcrecord", "DiagID_PHC", "IsSyncServerPHC",
            "IHS_Number",
            gc_source="gcrecord",
        ),
        sync_mode="INCREMENTAL",
        watermark_expr="COALESCE(LastModifiedDate, CreatedDate)",
    ),
    # --- 3. TINDAKAN, TAGIHAN & PEMBAYARAN KLINIK ---
    TableSpec(
        table_name="TRANSAKSI",
        pk_columns=("No_Transaksi",),
        columns=_cols(
            "No_Transaksi", "Kunjungan_ID", "Tgl_Transaksi", "No_MR", "EntryBy",
            "EntryDate", "IsClose", "Diagnosa", "Catatan", "Tgl_Keluar", "Total",
            "TotalPenjamin", "TotalPasien", "Tgl_Entry", "Status_DPHO",
            "Branch_ID", "GcRecord", "IsSyncServerPHC",
            gc_source="GcRecord",
        ),
        sync_mode="INCREMENTAL",
        watermark_expr="COALESCE(Tgl_Keluar, Tgl_Entry, EntryDate, Tgl_Transaksi)",
    ),
    TableSpec(
        table_name="TRANSAKSI_DETAIL",
        pk_columns=("No_Transaksi", "No_Urut"),
        columns=_cols(
            "No_Transaksi", "No_Urut", "Tgl_Tindakan", "Item_Produk_ID",
            "ClassID", "Harga", "Qty", "Disc", "Jumlah", "No_Reff", "Tag",
            "GcRecord", "IsSyncServerPHC",
            gc_source="GcRecord",
        ),
        sync_mode="INCREMENTAL_VIA_HEADER",
        header_join=HeaderJoinSpec(
            header_table="TRANSAKSI",
            join_on="src.No_Transaksi = hdr.No_Transaksi",
            header_watermark_expr="COALESCE(hdr.Tgl_Keluar, hdr.Tgl_Entry, hdr.EntryDate, hdr.Tgl_Transaksi)",
        ),
    ),
    TableSpec(
        table_name="Payment",
        pk_columns=("No_Tagihan",),
        columns=_cols(
            "No_Tagihan", "Tgl_Tagihan", "No_Transaksi", "PaymentTypeID",
            "No_TransaksiTujuan", "PayerName", "Amount", "CreatedBy",
            "CreatedDate", "ModifiedBy", "ModifiedDate", "gcrecord",
            gc_source="gcrecord",
        ),
        sync_mode="INCREMENTAL",
        watermark_expr="COALESCE(ModifiedDate, CreatedDate)",
    ),
    # --- 4. FARMASI / PEMAKAIAN OBAT ---
    TableSpec(
        table_name="FAR_RESEP",
        pk_columns=("NoInvoice",),
        columns=_cols(
            "NoInvoice", "Alamat", "TgInvoice", "PasienDesc", "NIK", "No_Peserta",
            "Nama_Peserta", "PenjaminID", "PenjaminDesc", "Perusahaan_ID",
            "RpHNA", "RpDiskon", "RpExtDiskon", "RpInvoice", "RpTuslah",
            "RpAdmin", "IsBebas", "DokterID", "DokterDesc", "JnsInvoice",
            "GudangID", "Printed", "CreatedTime", "CreatedBy", "ModifiedTime",
            "ModifiedBy", "CancelBy", "VerifSTS", "VerifBy", "VerifDate", "Shift",
            "TglShift", "IsTunai", "JumlahBayar", "JumlahKembalian", "Branch_ID",
            "GCRecord", "No_MR", "Kunjungan_ID", "IsSyncServerPHC",
            gc_source="GCRecord",
        ),
        sync_mode="INCREMENTAL",
        watermark_expr="COALESCE(ModifiedTime, CreatedTime, TgInvoice)",
    ),
    TableSpec(
        table_name="FAR_RESEP_DETAIL",
        pk_columns=("NoInvoice", "NoUrut"),
        columns=_cols(
            "NoInvoice", "NoUrut", "ItemID", "ItemDesc", "Satuan", "Qty", "Harga",
            "HNA", "Diskon", "RpDiskon", "RpNetto", "NoRacik", "SIGNA1", "SIGNA2",
            "SIGNA3", "SEDIAAN", "Ket_Etiket", "IsObatLuar", "Markup1", "Markup2",
            "GCRecord", "IsSyncServerPHC", "IHS_Number",
            gc_source="GCRecord",
        ),
        sync_mode="INCREMENTAL_VIA_HEADER",
        header_join=HeaderJoinSpec(
            header_table="FAR_RESEP",
            join_on="src.NoInvoice = hdr.NoInvoice",
            header_watermark_expr="COALESCE(hdr.ModifiedTime, hdr.CreatedTime, hdr.TgInvoice)",
        ),
    ),
    TableSpec(
        table_name="Far_Payment",
        pk_columns=("No_Tagihan",),
        columns=_cols(
            "No_Tagihan", "Tgl_Tagihan", "No_Transaksi", "PaymentTypeID",
            "No_TransaksiTujuan", "PayerName", "Amount", "CreatedBy",
            "CreatedDate", "ModifiedBy", "ModifiedDate", "gcrecord",
            gc_source="gcrecord",
        ),
        sync_mode="INCREMENTAL",
        watermark_expr="COALESCE(ModifiedDate, CreatedDate)",
    ),
)
