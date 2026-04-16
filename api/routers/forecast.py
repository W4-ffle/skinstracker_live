from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from typing import Literal, Any, Dict

from ..db import get_db
from ..config import COL_HISTORY
from ..cache import get_or_set
from ..analytics.predictors import get_predictor

router = APIRouter(prefix="/forecast", tags=["forecast"])

ModelName = Literal["rw-drift", "ridge-lags"]


@router.get("/{csfloat_id}")
def forecast(
    csfloat_id: str,
    horizon_hours: int = 168,
    lookback_hours: int = 720,
    model: ModelName = "rw-drift",
):
    horizon_hours = max(1, min(int(horizon_hours), 24 * 30))
    lookback_hours = max(48, min(int(lookback_hours), 24 * 90))

    try:
        pred = get_predictor(model)
    except ValueError:
        raise HTTPException(status_code=400, detail="unknown model")

    db = get_db()
    col = db[COL_HISTORY]

    cache_key = f"forecast:{model}:{csfloat_id}:{horizon_hours}:{lookback_hours}"

    def load() -> Dict[str, Any] | None:
        doc = col.find_one(
            {"csfloat_id": csfloat_id},
            {"_id": 0, "csfloat_id": 1, "hourly_prices": 1},
        )
        if not doc or not doc.get("hourly_prices"):
            return None

        hp = doc["hourly_prices"] or {}
        hours = sorted(hp.keys())
        hours = hours[-lookback_hours:]

        prices: list[int | None] = []
        for h in hours:
            v = hp.get(h)
            try:
                prices.append(int(float(v)))
            except Exception:
                prices.append(None)

        try:
            res = pred.predict(
                csfloat_id=csfloat_id,
                hours=hours,
                prices=prices, 
                horizon_hours=horizon_hours,
            )
        except ValueError as e:
            return {"__error__": {"status": 400, "detail": str(e)}}

        return {
            "csfloat_id": res.csfloat_id,
            "asof_hour": res.asof_hour,
            "horizon_hours": res.horizon_hours,
            "model": res.model,
            "history_points": res.history_points,
            "forecast": [fp.__dict__ for fp in res.forecast],
            "notes": res.notes,
            "metrics": res.metrics,
        }

    payload = get_or_set(cache_key, ttl_s=300, fn=load)
    if not payload:
        raise HTTPException(status_code=404, detail="no history found")

    if isinstance(payload, dict) and "__error__" in payload:
        err = payload["__error__"] or {}
        raise HTTPException(
            status_code=int(err.get("status", 400)),
            detail=str(err.get("detail", "bad request")),
        )

    return JSONResponse(payload, headers={"Cache-Control": "public, max-age=300"})