"""Helper koneksi MySQL (target pusat) dan SQL Server (sumber cabang) dengan dukungan SSL/TLS."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from src.config import Settings


@dataclass(frozen=True)
class ClinicConfig:
    klinik_id: str
    nama_klinik: str
    host: str
    port: int
    db_name: str
    username: str
    password: str
    use_ssl: bool = True


def connect_mysql(settings: Settings) -> Any:
    """Membuat koneksi ke database pusat MySQL menggunakan mysql-connector-python."""
    import mysql.connector

    kwargs: dict[str, Any] = {
        "host": settings.mysql_host,
        "port": settings.mysql_port,
        "database": settings.mysql_database,
        "user": settings.mysql_user,
        "password": settings.mysql_password,
        "autocommit": False,
        "use_pure": True,
        "connection_timeout": 30,
    }
    if settings.mysql_use_ssl:
        kwargs["ssl_disabled"] = False
        if settings.mysql_ssl_ca:
            kwargs["ssl_ca"] = settings.mysql_ssl_ca
            kwargs["ssl_verify_cert"] = True
    else:
        kwargs["ssl_disabled"] = True

    return mysql.connector.connect(**kwargs)


def connect_mssql(clinic: ClinicConfig, settings: Settings) -> Any:
    """Membuat koneksi ke SQL Server cabang menggunakan pyodbc dengan opsi SSL/TLS."""
    import pyodbc

    encrypt_flag = "yes" if clinic.use_ssl else "no"
    conn_str = (
        f"DRIVER={{{settings.mssql_driver}}};"
        f"SERVER={clinic.host},{clinic.port};"
        f"DATABASE={clinic.db_name};"
        f"UID={clinic.username};"
        f"PWD={clinic.password};"
        f"Encrypt={encrypt_flag};"
        f"TrustServerCertificate={settings.mssql_trust_server_cert};"
        f"Connection Timeout={settings.mssql_timeout_seconds};"
    )
    return pyodbc.connect(conn_str, timeout=settings.mssql_timeout_seconds)
