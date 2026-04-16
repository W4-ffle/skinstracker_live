from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import List, Dict

from ..db import get_db
from ..config import COL_ITEMS, COL_ITEM_ICONS
from ..schemas import ItemExistsResponse, ItemSearchResponse
from ..cache import get_or_set

router = APIRouter(prefix="/items", tags=["items"])


class ItemIconsRequest(BaseModel):
    ids: List[str]


class ItemIconsResponse(BaseModel):
    icons: Dict[str, str | None]


@router.get("/exists", response_model=ItemExistsResponse)
def exists(csfloat_id: str):
    db = get_db()
    col = db[COL_ITEMS]
    doc = col.find_one({"csfloat_id": csfloat_id}, {"_id": 0, "csfloat_id": 1})
    return {"csfloat_id": csfloat_id, "exists": bool(doc)}


@router.get("/search", response_model=ItemSearchResponse)
def search(q: str, limit: int = 20):
    db = get_db()
    col = db[COL_ITEMS]
    limit = max(1, min(limit, 200))

    cursor = col.find(
        {"csfloat_id": {"$regex": q, "$options": "i"}},
        {"_id": 0, "csfloat_id": 1},
    ).limit(limit)

    results = [{"csfloat_id": d["csfloat_id"]} for d in cursor]
    return {"query": q, "count": len(results), "results": results}


@router.get("/{csfloat_id}/icon")
def get_icon(csfloat_id: str):
    db = get_db()
    col = db[COL_ITEM_ICONS] if COL_ITEM_ICONS else db["item_icons"]

    key = f"item_icon:{csfloat_id}"

    def load():
        doc = col.find_one(
            {"_id": csfloat_id},
            {"_id": 0, "csfloat_id": 1, "steam_image_360": 1},
        )
        if not doc:
            return None

        return {
            "csfloat_id": doc.get("csfloat_id", csfloat_id),
            "steam_image_360": doc.get("steam_image_360"),
        }

    data = get_or_set(key, ttl_s=24 * 3600, fn=load)
    if not data:
        raise HTTPException(status_code=404, detail="icon not found")

    return JSONResponse(
        data,
        headers={"Cache-Control": "public, max-age=86400"},
    )


@router.post("/icons", response_model=ItemIconsResponse)
def icons(req: ItemIconsRequest):
    db = get_db()
    col = db[COL_ITEM_ICONS] if COL_ITEM_ICONS else db["item_icons"]

    ids = [i.strip() for i in req.ids if i and i.strip()]
    ids = ids[:200]

    if not ids:
        return JSONResponse(
            {"icons": {}},
            headers={"Cache-Control": "public, max-age=60"},
        )

    ids_sorted = sorted(set(ids))
    key = "item_icons_batch:" + "|".join(ids_sorted)

    def load():
        cur = col.find(
            {"_id": {"$in": ids_sorted}},
            {"_id": 1, "steam_image_360": 1},
        )

        out: Dict[str, str | None] = {i: None for i in ids_sorted}
        for d in cur:
            out[str(d["_id"])] = d.get("steam_image_360")

        return {"icons": out}

    payload = get_or_set(key, ttl_s=3600, fn=load)

    return JSONResponse(
        payload,
        headers={"Cache-Control": "public, max-age=3600"},
    )