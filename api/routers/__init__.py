from .health import router as health_router
from .items import router as items_router
from .history import router as history_router
from .alerts import router as alerts_router
from .market import router as market_router
from .stats import router as stats_router
from .ingestion import router as ingestion_router
from .forecast import router as forecase_router
from .market_agg import router as market_agg_router

all_routers = [
    health_router,
    items_router,
    history_router,
    alerts_router,
    market_router,
    stats_router,
    ingestion_router,
    forecase_router,
    market_agg_router,
]