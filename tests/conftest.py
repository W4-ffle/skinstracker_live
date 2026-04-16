import os
import urllib.parse
import httpx
import pytest

API_BASE_URL = os.getenv("API_BASE_URL", "https://api.skinstracker.live").rstrip("/")

HOURS_DEFAULT = int(os.getenv("API_TEST_HOURS", "168"))
LIMIT_DEFAULT = int(os.getenv("API_TEST_LIMIT", "25"))
SEARCH_Q_DEFAULT = os.getenv("API_TEST_SEARCH_Q", "case")
TEST_CSFLOAT_ID = os.getenv("API_TEST_CSFLOAT_ID", "").strip()
TEST_JOB = os.getenv("API_TEST_JOB", "csfloat_hourly") 

TIMEOUT = httpx.Timeout(
    connect=float(os.getenv("API_TEST_TIMEOUT_CONNECT", "10")),
    read=float(os.getenv("API_TEST_TIMEOUT_READ", "30")),
    write=float(os.getenv("API_TEST_TIMEOUT_WRITE", "10")),
    pool=float(os.getenv("API_TEST_TIMEOUT_POOL", "10")),
)


def make_url(path: str) -> str:
    if not path.startswith("/"):
        path = "/" + path
    return API_BASE_URL + path


def enc_path(s: str) -> str:
    return urllib.parse.quote(s, safe="")


def assert_json(r: httpx.Response):
    ct = (r.headers.get("content-type") or "").lower()
    assert ct.startswith("application/json"), f"Expected JSON, got content-type={ct}"
    return r.json()


@pytest.fixture(scope="session")
def client():
    with httpx.Client(timeout=TIMEOUT, follow_redirects=True) as c:
        yield c


def _pick_any_csfloat_id_from_search(client: httpx.Client) -> str:
    r = client.get(make_url("/items/search"), params={"q": SEARCH_Q_DEFAULT, "limit": 5})
    if r.status_code != 200:
        raise AssertionError(f"Unable to find csfloat_id via /items/search. status={r.status_code} body={r.text[:300]}")
    data = assert_json(r)

    candidates = None
    if isinstance(data, dict):
        candidates = data.get("items") or data.get("results")
    if candidates is None:
        candidates = data

    if not isinstance(candidates, list) or not candidates:
        raise AssertionError(f"/items/search returned no candidates. shape={type(candidates)}")

    item = candidates[0]
    if not isinstance(item, dict):
        raise AssertionError(f"Expected dict item, got {type(item)}")

    for k in ("csfloat_id", "id", "name"):
        v = item.get(k)
        if isinstance(v, str) and v.strip():
            return v.strip()

    raise AssertionError(f"Couldn't extract csfloat_id from item keys={list(item.keys())}")


@pytest.fixture(scope="session")
def test_csfloat_id(client) -> str:
    if TEST_CSFLOAT_ID:
        return TEST_CSFLOAT_ID
    return _pick_any_csfloat_id_from_search(client)


@pytest.fixture(scope="session")
def test_job() -> str:
    return TEST_JOB


@pytest.fixture(scope="session")
def hours_default() -> int:
    return HOURS_DEFAULT


@pytest.fixture(scope="session")
def limit_default() -> int:
    return LIMIT_DEFAULT