from fastapi import APIRouter
from fastapi.responses import JSONResponse

from ..db import get_db
from ..config import COL_HISTORY
from ..errors import bad_request
from ..schemas import TopMoversResponse
from ..utils import serialize_mongo
from ..cache import get_or_set

router = APIRouter(prefix="/market", tags=["market"])


@router.get("/top-movers", response_model=TopMoversResponse)
def top_movers(limit: int = 50, min_prev_price: float = 1.0):
    limit = max(1, min(limit, 500))
    min_prev_price_f = float(min_prev_price)

    key = f"top_movers:limit={limit}:min_prev={min_prev_price_f:.4f}"

    def compute():
        db = get_db()
        col = db[COL_HISTORY]

        sample = col.find_one(
            {"hourly_prices": {"$exists": True}},
            {"_id": 0, "hourly_prices": 1},
        )
        if not sample:
            raise bad_request("No hourly_prices found to compute movers")

        hp = sample.get("hourly_prices") or {}
        hours = sorted(hp.keys())
        if len(hours) < 2:
            raise bad_request("Need at least 2 hourly points to compute movers")

        cur_hour = hours[-1]
        prev_hour = hours[-2]

        movers = []

        cursor = col.find(
            {},
            {
                "_id": 0,
                "csfloat_id": 1,
                f"hourly_prices.{prev_hour}": 1,
                f"hourly_prices.{cur_hour}": 1,
                f"hourly_quantity.{prev_hour}": 1,
                f"hourly_quantity.{cur_hour}": 1,
            },
        )

        for d in cursor:
            cid = d.get("csfloat_id")
            if not cid:
                continue

            prices = d.get("hourly_prices") or {}
            prev_price = prices.get(prev_hour)
            cur_price = prices.get(cur_hour)
            if prev_price is None or cur_price is None:
                continue

            try:
                prev_f = float(prev_price)
                cur_f = float(cur_price)
            except Exception:
                continue

            if prev_f < min_prev_price_f:
                continue

            pct = (cur_f - prev_f) / prev_f if prev_f != 0 else 0.0

            qty_map = d.get("hourly_quantity") or {}
            prev_qty = qty_map.get(prev_hour)
            cur_qty = qty_map.get(cur_hour)

            def to_int_or_none(v):
                if v is None:
                    return None
                try:
                    n = int(v)
                    return n
                except Exception:
                    try:
                        n = int(float(v))
                        return n
                    except Exception:
                        return None

            movers.append(
                {
                    "csfloat_id": cid,
                    "prev_hour": prev_hour,
                    "cur_hour": cur_hour,
                    "prev_price": prev_price,
                    "cur_price": cur_price,
                    "pct_change": pct,
                    "prev_quantity": to_int_or_none(prev_qty),
                    "cur_quantity": to_int_or_none(cur_qty),
                }
            )

        movers.sort(key=lambda x: abs(x["pct_change"]), reverse=True)
        movers = movers[:limit]

        return {
            "prev_hour": prev_hour,
            "cur_hour": cur_hour,
            "count": len(movers),
            "movers": serialize_mongo(movers),
        }

    payload = get_or_set(key, ttl_s=15, fn=compute)

    return JSONResponse(
        payload,
        headers={"Cache-Control": "public, max-age=15"},
    )