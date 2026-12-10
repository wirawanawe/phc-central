"""Entry point Multi-Klinik Data Sync Engine dengan APScheduler."""

from __future__ import annotations

import argparse
import logging
import signal
import sys

from apscheduler.schedulers.blocking import BlockingScheduler
from apscheduler.triggers.interval import IntervalTrigger

from src.config import load_settings
from src.sync_worker import SyncWorker


def setup_logging(level_name: str) -> None:
    logging.basicConfig(
        level=getattr(logging, level_name.upper(), logging.INFO),
        format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="PHC Multi-Klinik Data Sync Engine")
    parser.add_argument(
        "--once",
        action="store_true",
        help="Jalankan satu siklus sinkronisasi lalu keluar (cocok untuk cron/testing).",
    )
    args = parser.parse_args()

    settings = load_settings()
    setup_logging(settings.log_level)
    logger = logging.getLogger("sync-engine")

    worker = SyncWorker(settings=settings)

    if args.once:
        logger.info("Menjalankan mode --once...")
        worker.run_cycle()
        return

    scheduler = BlockingScheduler()
    scheduler.add_job(
        worker.run_cycle,
        trigger=IntervalTrigger(minutes=settings.sync_interval_minutes),
        id="multi_clinic_sync_job",
        name="Multi-Klinik Incremental Sync",
        max_instances=1,
        coalesce=True,
        next_run_time=None,  # Kita jalankan siklus perdana secara eksplisit di bawah
    )

    def _shutdown(signum: int, _frame: object) -> None:
        logger.info("Menerima sinyal %s, menghentikan scheduler...", signum)
        scheduler.shutdown(wait=False)
        sys.exit(0)

    signal.signal(signal.SIGINT, _shutdown)
    signal.signal(signal.SIGTERM, _shutdown)

    logger.info(
        "Sync Engine aktif (interval=%d menit, lookback=%d menit). Menjalankan siklus awal...",
        settings.sync_interval_minutes,
        settings.sync_lookback_minutes,
    )
    worker.run_cycle()
    scheduler.start()


if __name__ == "__main__":
    main()
