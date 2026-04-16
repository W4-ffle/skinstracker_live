from fastapi import APIRouter
from ..db import get_db
from ..config import COL_HISTORY
from ..errors import not_found, bad_request
from ..utils import serialize_mongo, parse_hour_key
from ..schemas import FullHistoryResponse, LatestHistoryResponse, RangeHistoryResponse

router = APIRouter(prefix="/history", tags=["history"])

@router.get("/by-id/{csfloat_id}", response_model=FullHistoryResponse)
def by_id(csfloat_id: str):
    db = get_db()
    col = db[COL_HISTORY]
    doc = col.find_one({"csfloat_id": csfloat_id})

    if not doc:
        raise not_found("csfloat_id not found in hourly history")

    hourly_prices = doc.get("hourly_prices", {}) or {}
    hourly_qty = doc.get("hourly_quantity", {}) or {}

    hours = sorted(hourly_prices.keys())
    history = [{"hour": h, "price": hourly_prices.get(h), "quantity": hourly_qty.get(h)} for h in hours]

    return {
        "csfloat_id": doc.get("csfloat_id"),
        "last_fetched_at": serialize_mongo(doc.get("last_fetched_at")),
        "total_hours": len(history),
        "history": history,
    }

@router.get("/latest/{csfloat_id}", response_model=LatestHistoryResponse)
def latest(csfloat_id: str):
    db = get_db()
    col = db[COL_HISTORY]
    doc = col.find_one({"csfloat_id": csfloat_id})

    if not doc:
        raise not_found("csfloat_id not found in hourly history")

    hourly_prices = doc.get("hourly_prices", {}) or {}
    hourly_qty = doc.get("hourly_quantity", {}) or {}

    if not hourly_prices:
        raise not_found("no hourly_prices stored for this csfloat_id")

    last_hour = max(hourly_prices.keys())
    return {
        "csfloat_id": doc.get("csfloat_id"),
        "hour": last_hour,
        "price": hourly_prices.get(last_hour),
        "quantity": hourly_qty.get(last_hour),
        "last_fetched_at": serialize_mongo(doc.get("last_fetched_at")),
    }

@router.get("/range/{csfloat_id}", response_model=RangeHistoryResponse)
def range_history(csfloat_id: str, from_hour: str, to_hour: str):
    try:
        _ = parse_hour_key(from_hour)
        _ = parse_hour_key(to_hour)
    except Exception:
        raise bad_request("from_hour/to_hour must be like YYYY-MM-DDTHH:00 (e.g. 2026-02-26T15:00)")

    if from_hour > to_hour:
        raise bad_request("from_hour must be <= to_hour")

    db = get_db()
    col = db[COL_HISTORY]
    doc = col.find_one({"csfloat_id": csfloat_id})

    if not doc:
        raise not_found("csfloat_id not found in hourly history")

    hourly_prices = doc.get("hourly_prices", {}) or {}
    hourly_qty = doc.get("hourly_quantity", {}) or {}

    hours = [h for h in sorted(hourly_prices.keys()) if from_hour <= h <= to_hour]
    history = [{"hour": h, "price": hourly_prices.get(h), "quantity": hourly_qty.get(h)} for h in hours]

    return {
        "csfloat_id": doc.get("csfloat_id"),
        "from_hour": from_hour,
        "to_hour": to_hour,
        "total_hours": len(history),
        "history": history,
    }