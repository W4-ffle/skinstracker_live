from fastapi import APIRouter
from pymongo import DESCENDING

from api.db import get_db

router = APIRouter(prefix="/ingestion", tags=["ingestion"])

@router.get("/status")
def latest_ingestion_run(job: str | None = None):
    db = get_db() 
    col = db["ingestion_runs"]

    q = {}
    if job:
        q["job"] = job

    doc = col.find_one(q, sort=[("started_at", DESCENDING)])

    if not doc:
        return {"ok": False, "message": "No ingestion runs found"}

    doc["_id"] = str(doc["_id"])
    return {"ok": True, "run": doc}


@router.get("/status/{job}")
def latest_ingestion_run_for_job(job: str):
    db = get_db()
    col = db["ingestion_runs"]

    doc = col.find_one({"job": job}, sort=[("started_at", DESCENDING)])

    if not doc:
        return {"ok": False, "message": f"No ingestion runs found for job={job}"}

    doc["_id"] = str(doc["_id"])
    return {"ok": True, "run": doc}