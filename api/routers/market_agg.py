from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Query

from ..db import get_db

router = APIRouter(prefix="/market", tags=["market"])


@router.get("/agg-hourly")
def agg_hourly(
    lookback_hours: int = Query(720, ge=1, le=24 * 365 * 3),
):
    db = get_db()
    col = db["market_agg_hourly"]

    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    start = now - timedelta(hours=lookback_hours - 1)

    start_key = start.strftime("%Y-%m-%dT%H:00")
    end_key = now.strftime("%Y-%m-%dT%H:00")

    rows = list(
        col.find(
            {"hour": {"$gte": start_key, "$lte": end_key}},
            {"_id": 0},
        ).sort("hour", 1)
    )

    return {
        "lookback_hours": lookback_hours,
        "from_hour": start_key,
        "to_hour": end_key,
        "series": rows,
    }