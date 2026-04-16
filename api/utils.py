from __future__ import annotations
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from bson import ObjectId


APP_START = datetime.now(timezone.utc)


def uptime_seconds() -> int:
    return int((datetime.now(timezone.utc) - APP_START).total_seconds())


def serialize_mongo(obj: Any) -> Any:
    if isinstance(obj, ObjectId):
        return str(obj)
    if isinstance(obj, datetime):
        return obj.isoformat()
    if isinstance(obj, dict):
        return {k: serialize_mongo(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [serialize_mongo(x) for x in obj]
    return obj


def get_client_ip(headers: dict, fallback: str) -> str:
    xff = headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    return fallback

def serialize_mongo(obj: Any) -> Any:
    if isinstance(obj, ObjectId):
        return str(obj)
    if isinstance(obj, datetime):
        return obj.isoformat()
    if isinstance(obj, dict):
        return {k: serialize_mongo(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [serialize_mongo(x) for x in obj]
    return obj

def parse_hour_key(s: str) -> datetime:
    return datetime.strptime(s, "%Y-%m-%dT%H:00").replace(tzinfo=timezone.utc)

def fmt_hour_key(dt: datetime) -> str:
    dt = dt.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    return dt.strftime("%Y-%m-%dT%H:00")

def pick_latest_hour_from_doc(doc: Dict[str, Any]) -> Optional[str]:
    hp = doc.get("hourly_prices") or {}
    if not isinstance(hp, dict) or not hp:
        return None
    return max(hp.keys()) 