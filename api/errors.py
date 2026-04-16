from fastapi import Request
from fastapi.responses import JSONResponse
from fastapi.exceptions import HTTPException
from fastapi import HTTPException
from .schemas import ErrorResponse, ErrorDetail

class AppError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 400, meta: dict | None = None):
        self.code = code
        self.message = message
        self.status_code = status_code
        self.meta = meta or {}

async def app_error_handler(_: Request, exc: AppError):
    payload = ErrorResponse(detail=ErrorDetail(code=exc.code, message=exc.message, meta=exc.meta))
    return JSONResponse(status_code=exc.status_code, content=payload.model_dump())

async def http_exception_handler(_: Request, exc: HTTPException):
    msg = exc.detail if isinstance(exc.detail, str) else "Request failed"
    payload = ErrorResponse(detail=ErrorDetail(code="http_error", message=msg, meta={}))
    return JSONResponse(status_code=exc.status_code, content=payload.model_dump())

def not_found(detail: str = "not found") -> HTTPException:
    return HTTPException(status_code=404, detail=detail)

def bad_request(detail: str = "bad request") -> HTTPException:
    return HTTPException(status_code=400, detail=detail)