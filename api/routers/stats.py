from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Query, HTTPException

from ..db import get_db
from ..config import COL_HISTORY, COL_CURRENT, COL_ALERTS, COL_ITEMS, get_settings
from ..utils import serialize_mongo
from ..schemas import MissingHoursResponse, LatestHourWrittenResponse

router = APIRouter(prefix="/stats", tags=["stats"])


@router.get("/summary")
def summary():
    db = get_db()

    # Count ALL collections in the selected database
    counts = {name: db[name].count_documents({}) for name in db.list_collection_names()}

    latest = db[COL_HISTORY].find_one(
        {"last_fetched_at": {"$exists": True}},
        {"_id": 0, "last_fetched_at": 1, "hourly_prices": 1},
        sort=[("last_fetched_at", -1)],
    )

    latest_last_fetched_at = (
        serialize_mongo(latest.get("last_fetched_at")) if latest else None
    )
    sample_hours = len((latest.get("hourly_prices") or {}).keys()) if latest else None

    pipeline = [
        {
            "$group": {
                "_id": None,
                "total_market_quantity": {"$sum": {"$ifNull": ["$quantity", 0]}},
                "total_market_value_cents": {
                    "$sum": {
                        "$multiply": [
                            {"$ifNull": ["$price", 0]},
                            {"$ifNull": ["$quantity", 0]},
                        ]
                    }
                },
            }
        }
    ]

    agg = list(db[COL_CURRENT].aggregate(pipeline))
    totals = (
        agg[0] if agg else {"total_market_quantity": 0, "total_market_value_cents": 0}
    )

    settings = get_settings()
    return {
        "db": settings.mongo_db,
        "collections": sorted(db.list_collection_names()),
        "counts": counts,
        "latest_last_fetched_at": latest_last_fetched_at,
        "sample_hours_in_history": sample_hours,
        "total_market_quantity": totals["total_market_quantity"],
        "total_market_value_cents": totals["total_market_value_cents"],
    }


def _hour_key(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:00")


def _parse_hour_key(s: str) -> Optional[datetime]:
    try:
        return datetime.strptime(s, "%Y-%m-%dT%H:00").replace(tzinfo=timezone.utc)
    except Exception:
        return None


@router.get("/missing-hours", response_model=MissingHoursResponse)
def missing_hours(
    csfloat_id: str = Query(..., description="Exact csfloat_id (market_hash_name)"),
    lookback_hours: int = Query(
        720, ge=1, le=24 * 365 * 3, description="How far back to check"
    ),
):
    db = get_db()
    col = db[COL_HISTORY]

    doc = col.find_one(
        {"csfloat_id": csfloat_id},
        {"_id": 0, "csfloat_id": 1, "hourly_prices": 1, "hourly_quantity": 1},
    )
    if not doc:
        raise HTTPException(
            status_code=404, detail="csfloat_id not found in hourly history"
        )

    prices = doc.get("hourly_prices") or {}
    qty = doc.get("hourly_quantity") or {}

    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    start = now - timedelta(hours=lookback_hours - 1)

    expected = []
    cur = start
    while cur <= now:
        expected.append(_hour_key(cur))
        cur += timedelta(hours=1)

    missing_prices = []
    missing_quantity = []
    null_prices = []
    null_quantity = []

    for hk in expected:
        if hk not in prices:
            missing_prices.append(hk)
        else:
            if prices.get(hk) is None:
                null_prices.append(hk)

        if hk not in qty:
            missing_quantity.append(hk)
        else:
            if qty.get(hk) is None:
                null_quantity.append(hk)

    return {
        "csfloat_id": csfloat_id,
        "lookback_hours": lookback_hours,
        "expected_hours": len(expected),
        "present_hours_prices": len(prices.keys()),
        "present_hours_quantity": len(qty.keys()),
        "missing_prices": missing_prices,
        "missing_quantity": missing_quantity,
        "null_prices": null_prices,
        "null_quantity": null_quantity,
    }


@router.get("/latest-hour-written", response_model=LatestHourWrittenResponse)
def latest_hour_written(
    threshold_hours: int = Query(
        2, ge=0, le=72, description="Allowed lag in hours before ok=false"
    ),
):
    db = get_db()
    col = db[COL_HISTORY]

    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    now_key = _hour_key(now)

    doc = col.find_one(
        {"last_fetched_at": {"$exists": True}},
        {"_id": 0, "hourly_prices": 1},
        sort=[("last_fetched_at", -1)],
    )

    if not doc:
        return {
            "ok": False,
            "threshold_hours": threshold_hours,
            "now_hour_utc": now_key,
            "latest_hour_in_db": None,
            "lag_hours": None,
        }

    prices = doc.get("hourly_prices") or {}
    if not isinstance(prices, dict) or not prices:
        return {
            "ok": False,
            "threshold_hours": threshold_hours,
            "now_hour_utc": now_key,
            "latest_hour_in_db": None,
            "lag_hours": None,
        }

    latest_key = max(prices.keys())
    latest_dt = _parse_hour_key(latest_key)

    if not latest_dt:
        return {
            "ok": False,
            "threshold_hours": threshold_hours,
            "now_hour_utc": now_key,
            "latest_hour_in_db": latest_key,
            "lag_hours": None,
        }

    lag = int((now - latest_dt).total_seconds() // 3600)
    ok = lag <= threshold_hours

    return {
        "ok": ok,
        "threshold_hours": threshold_hours,
        "now_hour_utc": now_key,
        "latest_hour_in_db": latest_key,
        "lag_hours": lag,
    }