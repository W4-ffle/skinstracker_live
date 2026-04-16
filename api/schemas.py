from typing import Any, Dict, List, Optional
from pydantic import BaseModel


class ErrorDetail(BaseModel):
    code: str
    message: str
    meta: Dict[str, Any] = {}

class ErrorResponse(BaseModel):
    detail: ErrorDetail

class HealthResponse(BaseModel):
    ok: bool

class ItemExistsResponse(BaseModel):
    csfloat_id: str
    exists: bool

class ItemSearchResult(BaseModel):
    csfloat_id: str

class ItemSearchResponse(BaseModel):
    query: str
    count: int
    results: List[ItemSearchResult]

class HistoryPoint(BaseModel):
    hour: str
    price: Any = None
    quantity: Any = None

class FullHistoryResponse(BaseModel):
    csfloat_id: str
    last_fetched_at: Optional[str] = None
    total_hours: int
    history: List[HistoryPoint]

class LatestHistoryResponse(BaseModel):
    csfloat_id: str
    hour: str
    price: Any = None
    quantity: Any = None
    last_fetched_at: Optional[str] = None

class RangeHistoryResponse(BaseModel):
    csfloat_id: str
    from_hour: str
    to_hour: str
    total_hours: int
    history: List[HistoryPoint]

class AlertDoc(BaseModel):
    csfloat_id: str
    hour: str
    changes: List[Dict[str, Any]] = []

class AlertsResponse(BaseModel):
    count: int
    alerts: List[Dict[str, Any]]

class TopMover(BaseModel):
    csfloat_id: str
    prev_hour: str
    cur_hour: str
    prev_price: Any
    cur_price: Any
    pct_change: float
    prev_quantity: Optional[int] = None
    cur_quantity: Optional[int] = None
    
class DeepHealthResponse(BaseModel):
    ok: bool
    mongo_ok: bool
    history_ok: bool
    history_has_docs: bool
    db: str
    uptime_seconds: int
    server_time_utc: str

class LatestHourWrittenResponse(BaseModel):
    ok: bool
    threshold_hours: int
    now_hour_utc: str
    latest_hour_in_db: Optional[str] = None
    lag_hours: Optional[int] = None
    
class MissingHoursResponse(BaseModel):
    csfloat_id: str
    lookback_hours: int
    expected_hours: int
    present_hours_prices: int
    present_hours_quantity: int
    missing_prices: List[str]
    missing_quantity: List[str]
    null_prices: List[str]
    null_quantity: List[str]

class TopMoversResponse(BaseModel):
    prev_hour: str
    cur_hour: str
    count: int
    movers: List[TopMover]

class StatsSummaryResponse(BaseModel):
    db: str
    counts: Dict[str, int]
    latest_last_fetched_at: Optional[str] = None
    sample_hours_in_history: Optional[int] = None