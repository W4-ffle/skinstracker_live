import os
from dataclasses import dataclass
from functools import lru_cache

COL_HISTORY = "csfloat_hourly_price_history"
COL_ITEMS   = "current_prices" 
COL_ALERTS  = "alerts"
COL_CURRENT = "current_prices"
COL_ITEM_ICONS = "item_icons"

@dataclass(frozen=True)
class Settings:
    mongo_uri: str
    mongo_db: str
    cors_origins: list[str]


@lru_cache
def get_settings() -> Settings:
    mongo_uri = os.getenv("MONGO_URI")
    if not mongo_uri:
        raise RuntimeError("Set MONGO_URI")

    mongo_db = os.getenv("MONGO_DB", "cs2_market")

    cors_raw = os.getenv("CORS_ORIGINS", "")
    cors_origins = [x.strip() for x in cors_raw.split(",") if x.strip()]

    return Settings(
        mongo_uri=mongo_uri,
        mongo_db=mongo_db,
        cors_origins=cors_origins,
    )