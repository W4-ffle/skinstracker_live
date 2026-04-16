import os
from datetime import datetime, timezone
from uuid import uuid4
import traceback
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from pymongo import MongoClient, UpdateOne, WriteConcern
from dotenv import load_dotenv

load_dotenv()

MONGO_URI = os.getenv("MONGO_URI")
CSFLOAT_URL = os.getenv("CSFLOAT_URL")

TIMEOUT = int(os.getenv("CSFLOAT_TIMEOUT", "10"))
BULK_CHUNK = int(os.getenv("BULK_CHUNK", "100"))
BULK_WORKERS = int(os.getenv("BULK_WORKERS", "1"))
SNAPSHOT_W0 = os.getenv("SNAPSHOT_W0", "0") == "1"
POOL_SIZE = int(os.getenv("MONGO_POOL", "5"))

if not MONGO_URI:
    raise SystemExit("Set MONGO_URI")
if not CSFLOAT_URL:
    raise SystemExit("Set CSFLOAT_URL")

print(
    f"Config: TIMEOUT={TIMEOUT} BULK_CHUNK={BULK_CHUNK} BULK_WORKERS={BULK_WORKERS} "
    f"POOL_SIZE={POOL_SIZE} SNAPSHOT_W0={int(SNAPSHOT_W0)}",
    flush=True,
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

client_kwargs = dict(
    serverSelectionTimeoutMS=5000,
    connectTimeoutMS=5000,
    socketTimeoutMS=60000,  
    maxPoolSize=POOL_SIZE,
    retryWrites=False,
)
if compressors:
    client_kwargs["compressors"] = ",".join(compressors)

client = MongoClient(MONGO_URI, **client_kwargs)
db = client["cs2_market"]

wc_snapshot = WriteConcern(w=0, j=False) if SNAPSHOT_W0 else WriteConcern(w=1, j=False)
wc_history = WriteConcern(w=1, j=False)
wc_runs = WriteConcern(w=1, j=False)

current_col = db.get_collection("current_prices", write_concern=wc_snapshot)
hourly_hist_col = db.get_collection(
    "csfloat_hourly_price_history", write_concern=wc_history
)
ingestion_runs_col = db.get_collection("ingestion_runs", write_concern=wc_runs)

_session = None


def session():
    global _session
    if _session is None:
        s = requests.Session()
        adapter = HTTPAdapter(
            pool_connections=8,
            pool_maxsize=8,
            max_retries=Retry(
                total=3,
                backoff_factor=0.25,
                status_forcelist=(429, 500, 502, 503, 504),
                allowed_methods=frozenset(["GET"]),
            ),
        )
        s.mount("https://", adapter)
        s.headers.update(
            {
                "Accept": "application/json",
                "Accept-Encoding": "gzip, deflate",
                "User-Agent": "csfloat-hourly-snapshot/1.2",
            }
        )
        _session = s
    return _session


def fetch_csfloat_price_list():
    r = session().get(CSFLOAT_URL, timeout=TIMEOUT)
    r.raise_for_status()
    data = r.json()
    if isinstance(data, dict):
        data = data.get("results") or data.get("data") or []
    return data


def chunk(lst, n):
    for i in range(0, len(lst), n):
        yield lst[i : i + n]


def bulk_write(col, ops, name):
    if not ops:
        return (name, 0, None)

    try:
        res = col.bulk_write(ops, ordered=False)

        if not getattr(res, "acknowledged", True):
            return (name, len(ops), None)

        count = (
            getattr(res, "upserted_count", 0)
            + getattr(res, "modified_count", 0)
        )

        return (name, count, None)

    except Exception as e:
        return (name, 0, e)
    
def _drain_futures(futures, errs):
    for f in as_completed(futures):
        name, count, err = f.result()
        if err:
            errs.append((name, err))


def get_qty(it: dict):
    qty = it.get("qty")
    if qty is not None:
        return qty

    for k in ("quantity", "count", "available", "total", "listings"):
        v = it.get(k)
        if v is not None:
            return v

    for path in (
        ("stats", "qty"),
        ("stats", "quantity"),
        ("market", "qty"),
        ("market", "quantity"),
        ("data", "qty"),
        ("data", "quantity"),
        ("listings", "qty"),
        ("listings", "count"),
    ):
        cur = it
        ok = True
        for p in path:
            if isinstance(cur, dict) and p in cur:
                cur = cur[p]
            else:
                ok = False
                break
        if ok and cur is not None:
            return cur

    return None


def start_ingestion_run(job: str, now: datetime) -> str:
    run_id = str(uuid4())
    doc = {
        "_id": run_id,
        "job": job,
        "started_at": now,
        "status": "running",
        "records_processed": 0,
        "errors_count": 0,
        "errors_sample": [],
        "meta": {
            "runner": "github-actions-ec2",
            "commit_sha": os.getenv("GITHUB_SHA"),
            "run_id": os.getenv("GITHUB_RUN_ID"),
            "run_attempt": os.getenv("GITHUB_RUN_ATTEMPT"),
        },
    }
    ingestion_runs_col.insert_one(doc)
    return run_id


def finish_ingestion_run(
    run_id: str,
    finished_at: datetime,
    status: str,
    records_processed: int,
    counters: dict,
    errs: list,
):
    sample = []
    for e in errs[:8]:
        try:
            if isinstance(e, tuple) and len(e) == 2:
                name, exc = e
                sample.append({"at": finished_at, "message": f"{name}: {repr(exc)}"})
            else:
                sample.append({"at": finished_at, "message": str(e)})
        except Exception:
            pass

    ingestion_runs_col.update_one(
        {"_id": run_id},
        {
            "$set": {
                "finished_at": finished_at,
                "status": status,
                "records_processed": int(records_processed),
                "counters": counters,
                "errors_count": int(len(errs)),
                "errors_sample": sample,
            }
        },
    )


def run_hourly_price_snapshot():
    job = "csfloat_current_prices_hourly"

    started = datetime.now(timezone.utc)
    run_id = start_ingestion_run(job, started)

    queued = 0
    skipped_no_id = 0
    skipped_missing_price = 0
    skipped_missing_qty = 0
    source_items = 0
    errs = []

    try:
        hour_key = started.strftime("%Y-%m-%dT%H:00")

        print(f"[{started.isoformat()}] Fetching CSFloat prices...", flush=True)
        items = fetch_csfloat_price_list()
        source_items = len(items)

        print(f"Fetched {source_items} items. Building ops...", flush=True)

        ops_current, ops_history = [], []
        hp_key = f"hourly_prices.{hour_key}"
        hq_key = f"hourly_quantity.{hour_key}"

        for it in items:
            csfloat_id = it.get("market_hash_name")
            if not csfloat_id:
                skipped_no_id += 1
                continue

            price = it.get("min_price")
            qty = get_qty(it)

            if price is None:
                skipped_missing_price += 1
                continue
            if qty is None:
                skipped_missing_qty += 1
                continue

            queued += 1

            ops_current.append(
                UpdateOne(
                    {"csfloat_id": csfloat_id},
                    {
                        "$set": {
                            "csfloat_id": csfloat_id,
                            "price": price,
                            "quantity": qty,
                            "source": "csfloat",
                            "fetched_at": started,
                        }
                    },
                    upsert=True,
                )
            )

            ops_history.append(
                UpdateOne(
                    {"csfloat_id": csfloat_id},
                    {
                        "$set": {
                            hp_key: price,
                            hq_key: qty,
                            "last_fetched_at": started,
                        }
                    },
                    upsert=True,
                )
            )

        print(
            f"Prepared writes: queued={queued}, skipped_no_id={skipped_no_id}, "
            f"skipped_missing_price={skipped_missing_price}, skipped_missing_qty={skipped_missing_qty}",
            flush=True,
        )

        print(
            f"Writing to Mongo in chunks of {BULK_CHUNK} with {BULK_WORKERS} workers...",
            flush=True,
        )

        print("Writing current_prices...", flush=True)
        with ThreadPoolExecutor(max_workers=BULK_WORKERS) as ex:
            futures = []
            for i, cur_chunk in enumerate(chunk(ops_current, BULK_CHUNK), start=1):
                futures.append(ex.submit(bulk_write, current_col, cur_chunk, "current"))

                if len(futures) >= BULK_WORKERS:
                    _drain_futures(futures, errs)
                    futures.clear()

                if i % 20 == 0:
                    print(
                        f"current_prices: completed submission up to chunk {i}",
                        flush=True,
                    )

            if futures:
                _drain_futures(futures, errs)

        print("Writing csfloat_hourly_price_history...", flush=True)
        with ThreadPoolExecutor(max_workers=BULK_WORKERS) as ex:
            futures = []
            for i, hist_chunk in enumerate(chunk(ops_history, BULK_CHUNK), start=1):
                futures.append(
                    ex.submit(bulk_write, hourly_hist_col, hist_chunk, "history")
                )

                if len(futures) >= BULK_WORKERS:
                    _drain_futures(futures, errs)
                    futures.clear()

                if i % 20 == 0:
                    print(f"History: completed submission up to chunk {i}", flush=True)

            if futures:
                _drain_futures(futures, errs)

        if errs:
            for name, e in errs[:10]:
                print(f"{name} bulk_write error: {e}", flush=True)

        finished = datetime.now(timezone.utc)
        counters = {
            "source_items": source_items,
            "queued": queued,
            "skipped_no_id": skipped_no_id,
            "skipped_missing_price": skipped_missing_price,
            "skipped_missing_qty": skipped_missing_qty,
        }
        status = "fail" if errs else "success"
        finish_ingestion_run(run_id, finished, status, queued, counters, errs)

        print(
            f"Hourly snapshot complete. Updated {queued} items. status={status}",
            flush=True,
        )

    except Exception as e:
        finished = datetime.now(timezone.utc)
        errs.append(("fatal", repr(e)))
        errs.append(("traceback", traceback.format_exc()))

        counters = {
            "source_items": source_items,
            "queued": queued,
            "skipped_no_id": skipped_no_id,
            "skipped_missing_price": skipped_missing_price,
            "skipped_missing_qty": skipped_missing_qty,
        }
        finish_ingestion_run(run_id, finished, "fail", queued, counters, errs)

        print("Fatal error:", e, flush=True)
        raise


if __name__ == "__main__":
    run_hourly_price_snapshot()