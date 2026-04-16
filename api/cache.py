import time
from typing import Any, Callable

_cache: dict[str, tuple[float, Any]] = {}

def get_or_set(key: str, ttl_s: int, fn: Callable[[], Any]) -> Any:
    now = time.time()
    hit = _cache.get(key)
    if hit:
        exp, val = hit
        if now < exp:
            return val

    val = fn()
    _cache[key] = (now + ttl_s, val)
    return val