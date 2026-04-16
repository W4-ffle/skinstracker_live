import os
import sys
from datetime import datetime, timezone, timedelta
from typing import Optional

from pymongo import MongoClient


def _env(name: str, default: Optional[str] = None) -> str:
    v = os.getenv(name, default)
    if v is None or str(v).strip() == "":
        raise SystemExit(f"Missing required env var: {name}")
    return str(v)


MONGO_URI = _env("MONGO_URI")
MONGO_DB = os.getenv("MONGO_DB", "cs2_market")

COL_HISTORY = os.getenv("COL_HISTORY", "csfloat_hourly_price_history")
COL_OUT = os.getenv("COL_OUT", "market_agg_hourly")

HOUR = os.getenv("HOUR", "").strip() or None

POOL_SIZE = int(os.getenv("MONGO_POOL", "10"))
SELECT_MS = int(os.getenv("MONGO_SELECT_MS", "20000"))
CONNECT_MS = int(os.getenv("MONGO_CONNECT_MS", "20000"))
SOCKET_MS = int(os.getenv("MONGO_SOCKET_MS", "1800000"))


def parse_hour_key(s: str) -> datetime:
    return datetime.strptime(s, "%Y-%m-%dT%H:00").replace(tzinfo=timezone.utc)


def fmt_hour_key(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:00")


def last_complete_hour_utc() -> str:
    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    return fmt_hour_key(now - timedelta(hours=1))


def _mongo_client() -> MongoClient:
    client_kwargs = dict(
        serverSelectionTimeoutMS=SELECT_MS,
        connectTimeoutMS=CONNECT_MS,
        socketTimeoutMS=SOCKET_MS,
        maxPoolSize=POOL_SIZE,
        retryWrites=False,
    )

    compressors = []
    try:
        import zstandard
        compressors.append("zstd")
    except Exception:
        pass
    try:
        import snappy
        compressors.append("snappy")
    except Exception:
        pass
    compressors.append("zlib")

    if compressors:
        client_kwargs["compressors"] = ",".join(compressors)

    return MongoClient(MONGO_URI, **client_kwargs)


def ensure_indexes(db):
    db[COL_OUT].create_index("hour", unique=True)
    db[COL_OUT].create_index("updated_at")


def build_pipeline_for_hour(hour: str):
    now = datetime.now(timezone.utc)

    return [
        {
            "$project": {
                "_id": 0,
                "pricesArr": {"$objectToArray": {"$ifNull": ["$hourly_prices", {}]}},
                "qtyArr": {"$objectToArray": {"$ifNull": ["$hourly_quantity", {}]}},
            }
        },
        {"$unwind": "$pricesArr"},
        {
            "$project": {
                "hour": "$pricesArr.k",
                "price": "$pricesArr.v",
                "qtyArr": 1,
            }
        },
        {
            "$match": {
                "hour": hour,
                "price": {"$type": "number"},
            }
        },
        {
            "$set": {
                "qtyMatch": {
                    "$first": {
                        "$filter": {
                            "input": "$qtyArr",
                            "as": "q",
                            "cond": {"$eq": ["$$q.k", "$hour"]},
                        }
                    }
                }
            }
        },
        {"$set": {"quantity": "$qtyMatch.v"}},
        {"$match": {"quantity": {"$type": "number"}}},
        {
            "$group": {
                "_id": "$hour",
                "total_market_quantity": {"$sum": "$quantity"},
                "total_market_value_cents": {"$sum": {"$multiply": ["$price", "$quantity"]}},
                "items_count": {"$sum": 1},
            }
        },
        {
            "$project": {
                "_id": 0,
                "hour": "$_id",
                "total_market_quantity": 1,
                "total_market_value_cents": 1,
                "items_count": 1,
                "updated_at": now,
            }
        },
        {
            "$merge": {
                "into": COL_OUT,
                "on": "hour",
                "whenMatched": "replace",
                "whenNotMatched": "insert",
            }
        },
    ]


def main():
    hour = HOUR or last_complete_hour_utc()
    parse_hour_key(hour)

    print(
        f"Config: DB={MONGO_DB} HISTORY={COL_HISTORY} OUT={COL_OUT} "
        f"HOUR={hour} POOL={POOL_SIZE} selectMS={SELECT_MS} connectMS={CONNECT_MS} socketMS={SOCKET_MS}",
        flush=True,
    )

    client = _mongo_client()
    client.admin.command("ping")

    db = client[MONGO_DB]
    ensure_indexes(db)

    col = db[COL_HISTORY]
    pipeline = build_pipeline_for_hour(hour)

    print("Running hourly aggregation...", flush=True)

    for _ in col.aggregate(pipeline, allowDiskUse=True):
        pass

    print(f"Done. Upserted hour={hour} into {COL_OUT}.", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print("Fatal:", repr(e), file=sys.stderr, flush=True)
        raise