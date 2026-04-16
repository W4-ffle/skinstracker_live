import os
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional, Tuple, List

from pymongo import MongoClient, UpdateOne
from pymongo.errors import PyMongoError
from dotenv import load_dotenv

load_dotenv()

MONGO_URI = os.getenv("MONGO_URI")
DB_NAME = os.getenv("MONGO_DB", "cs2_market")
HIST_COLL = os.getenv("HISTORY_COLLECTION", "csfloat_hourly_price_history")
ALERTS_COLL = os.getenv("ALERTS_COLLECTION", "alerts")

PRICE_PCT = float(os.getenv("PRICE_PCT", "0.15"))
LOW_LIQ_PRICE_PCT = float(os.getenv("LOW_LIQ_PRICE_PCT", "0.35"))
QTY_PCT = float(os.getenv("QTY_PCT", "0.25"))
MIN_QTY_DELTA = int(os.getenv("MIN_QTY_DELTA", "3"))

MIN_QTY_LEVEL = int(os.getenv("MIN_QTY_LEVEL", "10"))

MIN_ABS_PRICE_EUR = float(os.getenv("MIN_ABS_PRICE_EUR", "5"))
MIN_ABS_PRICE = int(round(MIN_ABS_PRICE_EUR * 100))

MIN_QTY_FOR_QTY_ALERT = int(os.getenv("MIN_QTY_FOR_QTY_ALERT", "3"))

MONGO_TIMEOUT_MS = int(os.getenv("MONGO_TIMEOUT_MS", "10000"))
BATCH_SIZE = int(os.getenv("BATCH_SIZE", "500"))
FLUSH_OPS = int(os.getenv("FLUSH_OPS", "1000"))

LOOKBACK_HOURS = int(os.getenv("LOOKBACK_HOURS", "0"))

if not MONGO_URI:
  raise SystemExit("Set MONGO_URI")

def hour_key(dt: datetime) -> str:
  return dt.strftime("%Y-%m-%dT%H:00")

def pct_change(prev: Optional[float], cur: Optional[float]) -> Optional[float]:
  if prev is None or cur is None:
    return None
  if prev == 0:
    return None
  return (cur - prev) / prev

def is_number(x: Any) -> bool:
  return isinstance(x, (int, float)) and not isinstance(x, bool)

def liquidity_bucket(q_prev: Optional[int], q_now: Optional[int]) -> str:
  mx = max(q_prev or 0, q_now or 0)
  return "thin" if mx < MIN_QTY_LEVEL else "ok"

def compute_price_signal(
  p_prev: Optional[int],
  p_now: Optional[int],
  q_prev: Optional[int],
  q_now: Optional[int],
) -> Tuple[bool, Dict[str, Any]]:
  if not is_number(p_prev) or not is_number(p_now):
    return (False, {})

  p_prev_i = int(p_prev)
  p_now_i = int(p_now)
  p_abs = p_now_i - p_prev_i
  p_pct = pct_change(p_prev_i, p_now_i)

  mx_q = max(int(q_prev) if is_number(q_prev) else 0, int(q_now) if is_number(q_now) else 0)
  thin = mx_q < MIN_QTY_LEVEL

  reasons: List[str] = []
  trigger = False

  if p_pct is not None:
    if (not thin) and abs(p_pct) >= PRICE_PCT:
      trigger = True
      reasons.append("pct_move_liquid")
    elif thin and abs(p_pct) >= LOW_LIQ_PRICE_PCT:
      trigger = True
      reasons.append("pct_move_thin_extreme")

  if abs(p_abs) >= MIN_ABS_PRICE:
    trigger = True
    reasons.append("abs_move")

  bucket = "thin" if thin else "ok"
  confidence = "high" if bucket == "ok" else ("med" if "abs_move" in reasons else "low")

  severity = "low"
  if "pct_move_liquid" in reasons or "abs_move" in reasons:
    severity = "med"
  if (p_pct is not None and abs(p_pct) >= max(PRICE_PCT * 2, 0.30)) or abs(p_abs) >= (MIN_ABS_PRICE * 3):
    severity = "high"

  payload = {
    "field": "price",
    "prev": p_prev_i,
    "cur": p_now_i,
    "abs_change": p_abs,
    "pct_change": p_pct,
    "q_prev": int(q_prev) if is_number(q_prev) else None,
    "q_cur": int(q_now) if is_number(q_now) else None,
    "liquidity": bucket,
    "confidence": confidence,
    "severity": severity,
    "reasons": reasons,
  }
  return (trigger, payload)

def compute_qty_signal(
  q_prev: Optional[int],
  q_now: Optional[int],
) -> Tuple[bool, Dict[str, Any]]:
  if not is_number(q_prev) or not is_number(q_now):
    return (False, {})

  q_prev_i = int(q_prev)
  q_now_i = int(q_now)

  if max(q_prev_i, q_now_i) < MIN_QTY_FOR_QTY_ALERT:
    return (False, {})

  q_abs = q_now_i - q_prev_i
  q_pct = pct_change(q_prev_i, q_now_i)

  trigger = False
  reasons: List[str] = []

  if q_pct is not None and abs(q_abs) >= MIN_QTY_DELTA and abs(q_pct) >= QTY_PCT:
    trigger = True
    reasons.append("qty_abs_and_pct")

  severity = "low"
  if q_pct is not None and abs(q_pct) >= max(QTY_PCT * 2, 0.50):
    severity = "med"
  if abs(q_abs) >= max(MIN_QTY_DELTA * 3, 15):
    severity = "high"

  bucket = "thin" if max(q_prev_i, q_now_i) < MIN_QTY_LEVEL else "ok"
  confidence = "high" if bucket == "ok" else "med"

  payload = {
    "field": "quantity",
    "prev": q_prev_i,
    "cur": q_now_i,
    "abs_change": q_abs,
    "pct_change": q_pct,
    "liquidity": bucket,
    "confidence": confidence,
    "severity": severity,
    "reasons": reasons,
  }

  return (trigger, payload)

def main():
  now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
  prev = now - timedelta(hours=1)

  hk_now = hour_key(now)
  hk_prev = hour_key(prev)

  print(f"[{datetime.now(timezone.utc).isoformat()}] Detecting spikes {hk_prev} -> {hk_now}", flush=True)
  print(
    f"Config: MIN_QTY_LEVEL={MIN_QTY_LEVEL} PRICE_PCT={PRICE_PCT} LOW_LIQ_PRICE_PCT={LOW_LIQ_PRICE_PCT} "
    f"MIN_ABS_PRICE_EUR={MIN_ABS_PRICE_EUR} QTY_PCT={QTY_PCT} MIN_QTY_DELTA={MIN_QTY_DELTA}",
    flush=True,
  )

  client = MongoClient(
    MONGO_URI,
    serverSelectionTimeoutMS=5000,
    socketTimeoutMS=MONGO_TIMEOUT_MS,
    connectTimeoutMS=5000,
    maxPoolSize=50,
    retryWrites=False,
  )

  try:
    client.admin.command("ping")
  except Exception as e:
    print("Mongo ping failed:", e, flush=True)
    return

  db = client[DB_NAME]
  hist = db[HIST_COLL]
  alerts = db[ALERTS_COLL]

  base_query: Dict[str, Any] = {}
  if LOOKBACK_HOURS > 0:
    since = now - timedelta(hours=LOOKBACK_HOURS)
    base_query = {"last_fetched_at": {"$gte": since}}

  projection = {
    "_id": 0,
    "csfloat_id": 1,
    f"hourly_prices.{hk_prev}": 1,
    f"hourly_prices.{hk_now}": 1,
    f"hourly_quantity.{hk_prev}": 1,
    f"hourly_quantity.{hk_now}": 1,
  }

  ops: List[UpdateOne] = []
  scanned = 0
  price_alerts = 0
  qty_alerts = 0

  cursor = hist.find(base_query, projection, batch_size=BATCH_SIZE, no_cursor_timeout=False)
  try:
    for doc in cursor:
      scanned += 1
      cid = doc.get("csfloat_id")
      if not cid:
        continue

      hp = doc.get("hourly_prices", {}) or {}
      hq = doc.get("hourly_quantity", {}) or {}

      p_prev = hp.get(hk_prev)
      p_now = hp.get(hk_now)
      q_prev = hq.get(hk_prev)
      q_now = hq.get(hk_now)

      price_trigger, price_payload = compute_price_signal(p_prev, p_now, q_prev, q_now)
      if price_trigger:
        _id = f"{cid}:{hk_now}:price"
        price_alerts += 1
        ops.append(
          UpdateOne(
            {"_id": _id},
            {
              "$set": {
                "_id": _id,
                "csfloat_id": cid,
                "hour": hk_now,
                "hour_dt": now,
                "detected_at": datetime.now(timezone.utc),
                **price_payload,
              }
            },
            upsert=True,
          )
        )

      qty_trigger, qty_payload = compute_qty_signal(q_prev, q_now)
      if qty_trigger:
        _id = f"{cid}:{hk_now}:quantity"
        qty_alerts += 1
        ops.append(
          UpdateOne(
            {"_id": _id},
            {
              "$set": {
                "_id": _id,
                "csfloat_id": cid,
                "hour": hk_now,
                "hour_dt": now,
                "detected_at": datetime.now(timezone.utc),
                **qty_payload,
              }
            },
            upsert=True,
          )
        )

      if len(ops) >= FLUSH_OPS:
        try:
          alerts.bulk_write(ops, ordered=False)
        except PyMongoError as e:
          print("bulk_write error:", e, flush=True)
        ops.clear()

    if ops:
      try:
        alerts.bulk_write(ops, ordered=False)
      except PyMongoError as e:
        print("bulk_write error:", e, flush=True)

  finally:
    cursor.close()
    client.close()

  print(
    f"scanned={scanned}, price_alerts={price_alerts}, qty_alerts={qty_alerts}, hour={hk_now}",
    flush=True,
  )

if __name__ == "__main__":
  main()