import time
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from .routers import all_routers
from .config import get_settings
from .observability.logging import setup_logging, get_logger
from .utils import get_client_ip

setup_logging()
log = get_logger("app")

app = FastAPI(title="CS2 Market Tracker API")

settings = get_settings()

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_logging_middleware(request: Request, call_next):
    start = time.perf_counter()
    client_host = request.client.host if request.client else "unknown"
    client_ip = get_client_ip(dict(request.headers), client_host)

    try:
        response = await call_next(request)
        duration_ms = int((time.perf_counter() - start) * 1000)

        log.info(
            "request",
            extra={"props": {
                "method": request.method,
                "path": request.url.path,
                "query": str(request.url.query) if request.url.query else "",
                "status_code": response.status_code,
                "duration_ms": duration_ms,
                "client_ip": client_ip,
            }},
        )
        return response

    except Exception as exc:
        duration_ms = int((time.perf_counter() - start) * 1000)
        log.exception(
            "request_error",
            extra={"props": {
                "method": request.method,
                "path": request.url.path,
                "query": str(request.url.query) if request.url.query else "",
                "status_code": 500,
                "duration_ms": duration_ms,
                "client_ip": client_ip,
                "error": str(exc),
            }},
        )
        raise


for r in all_routers:
    app.include_router(r)