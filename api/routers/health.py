from datetime import datetime, timezone

from fastapi import APIRouter
from ..config import get_settings, COL_HISTORY
from ..db import get_db
from ..schemas import HealthResponse, DeepHealthResponse
from ..utils import uptime_seconds
from ..observability.logging import get_logger

router = APIRouter(tags=["health"])
log = get_logger("health")


@router.get("/health", response_model=HealthResponse)
def health():
    db = get_db()
    db.command({"ping": 1})
    return {"ok": True}


@router.get("/health/deep", response_model=DeepHealthResponse)
def health_deep():
    settings = get_settings()
    db = get_db()

    db.command({"ping": 1})

    history_count = db[COL_HISTORY].count_documents({}, limit=1)
    history_ok = history_count > 0

    payload = {
        "ok": bool(history_ok),
        "mongo_ok": True,
        "history_ok": history_ok,
        "history_has_docs": history_ok,
        "db": settings.mongo_db,
        "uptime_seconds": uptime_seconds(),
        "server_time_utc": datetime.now(timezone.utc).isoformat(),
    }

    log.info("deep_health", extra={"props": payload})

    return payload