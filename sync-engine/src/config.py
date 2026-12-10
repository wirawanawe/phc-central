"""Konfigurasi lingkungan untuk Multi-Klinik Data Sync Engine."""

from __future__ import annotations

import os
from dataclasses import dataclass
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass


def _as_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "y", "on"}


@dataclass(frozen=True)
class Settings:
    mysql_host: str = os.getenv("MYSQL_HOST", "127.0.0.1")
    mysql_port: int = int(os.getenv("MYSQL_PORT", "3306"))
    mysql_database: str = os.getenv("MYSQL_DATABASE", "phc_central")
    mysql_user: str = os.getenv("MYSQL_USER", "phc_app")
    mysql_password: str = os.getenv("MYSQL_PASSWORD", "phc_app_secret")
    mysql_use_ssl: bool = _as_bool(os.getenv("MYSQL_USE_SSL"), default=False)
    mysql_ssl_ca: str = os.getenv("MYSQL_SSL_CA", "")

    sync_interval_minutes: int = int(os.getenv("SYNC_INTERVAL_MINUTES", "5"))
    sync_lookback_minutes: int = int(os.getenv("SYNC_LOOKBACK_MINUTES", "2"))
    sync_batch_size: int = int(os.getenv("SYNC_BATCH_SIZE", "500"))

    mssql_driver: str = os.getenv("MSSQL_DRIVER", "ODBC Driver 18 for SQL Server")
    mssql_trust_server_cert: str = os.getenv("MSSQL_TRUST_SERVER_CERT", "yes")
    mssql_timeout_seconds: int = int(os.getenv("MSSQL_TIMEOUT_SECONDS", "30"))

    log_level: str = os.getenv("LOG_LEVEL", "INFO")


def load_settings() -> Settings:
    return Settings()
