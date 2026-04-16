from fastapi import APIRouter
from ..db import get_db
from ..config import COL_ALERTS
from ..utils import serialize_mongo
from ..schemas import AlertsResponse

router = APIRouter(prefix="/alerts", tags=["alerts"])

@router.get("/latest", response_model=AlertsResponse)
def latest(limit: int = 50):
    db = get_db()
    col = db[COL_ALERTS]
    limit = max(1, min(limit, 500))

    cursor = col.find({}, {"_id": 0}).sort("hour", -1).limit(limit)
    alerts = [serialize_mongo(d) for d in cursor]
    return {"count": len(alerts), "alerts": alerts}

@router.get("/by-id/{csfloat_id}", response_model=AlertsResponse)
def by_id(csfloat_id: str, limit: int = 50):
    db = get_db()
    col = db[COL_ALERTS]
    limit = max(1, min(limit, 500))

    cursor = col.find({"csfloat_id": csfloat_id}, {"_id": 0}).sort("hour", -1).limit(limit)
    alerts = [serialize_mongo(d) for d in cursor]
    return {"count": len(alerts), "alerts": alerts}