import time
import pytest

from .conftest import make_url, enc_path, assert_json


# ---------- Health / docs ----------

def test_health(client):
    r = client.get(make_url("/health"))
    assert r.status_code == 200
    assert_json(r)


def test_health_deep(client):
    r = client.get(make_url("/health/deep"))
    assert r.status_code == 200
    assert_json(r)


def test_docs_served(client):
    r = client.get(make_url("/docs"))
    assert r.status_code == 200
    assert "text/html" in (r.headers.get("content-type") or "").lower()


def test_openapi_served(client):
    r = client.get(make_url("/openapi.json"))
    assert r.status_code == 200
    data = assert_json(r)
    assert "paths" in data
    assert isinstance(data["paths"], dict)


# ---------- Items ----------

def test_items_exists_validation(client):
    r = client.get(make_url("/items/exists"))
    assert r.status_code in (400, 404, 422)


def test_items_search_requires_q(client):
    r = client.get(make_url("/items/search"))
    assert r.status_code in (400, 422)


def test_items_search_ok(client, limit_default):
    r = client.get(make_url("/items/search"), params={"q": "AK-47", "limit": limit_default})
    assert r.status_code == 200
    data = assert_json(r)
    assert isinstance(data, dict) or isinstance(data, list)


def test_items_icon_by_id(client, test_csfloat_id):
    path = f"/items/{enc_path(test_csfloat_id)}/icon"
    r = client.get(make_url(path))
    assert r.status_code in (200, 404)
    if r.status_code == 200:
        ct = (r.headers.get("content-type") or "").lower()
        assert ("image/" in ct) or ("octet-stream" in ct) or ("application/json" in ct)


def test_items_icons_post_validation(client):
    r = client.post(make_url("/items/icons"), json=None)
    assert r.status_code in (400, 415, 422)


# ---------- History ----------

def test_history_by_id(client, test_csfloat_id):
    path = f"/history/by-id/{enc_path(test_csfloat_id)}"
    r = client.get(make_url(path))
    assert r.status_code in (200, 404)
    if r.status_code == 200:
        data = assert_json(r)
        assert isinstance(data, dict)


def test_history_latest(client, test_csfloat_id):
    path = f"/history/latest/{enc_path(test_csfloat_id)}"
    r = client.get(make_url(path))
    assert r.status_code in (200, 404)
    if r.status_code == 200:
        data = assert_json(r)
        assert isinstance(data, dict)


def test_history_range_requires_params(client, test_csfloat_id):
    path = f"/history/range/{enc_path(test_csfloat_id)}"
    r = client.get(make_url(path))
    assert r.status_code in (400, 422)


def test_history_range_ok(client, test_csfloat_id, hours_default):
    path = f"/history/range/{enc_path(test_csfloat_id)}"
    r = client.get(make_url(path), params={"hours": hours_default})
    assert r.status_code in (200, 404, 422)
    if r.status_code == 200:
        data = assert_json(r)
        assert isinstance(data, dict)


# ---------- Alerts ----------

def test_alerts_latest(client, limit_default):
    r = client.get(make_url("/alerts/latest"), params={"limit": limit_default})
    assert r.status_code in (200, 422)
    if r.status_code == 200:
        data = assert_json(r)
        assert isinstance(data, dict) or isinstance(data, list)


def test_alerts_by_id(client, test_csfloat_id, limit_default):
    path = f"/alerts/by-id/{enc_path(test_csfloat_id)}"
    r = client.get(make_url(path), params={"limit": limit_default})
    assert r.status_code in (200, 404, 422)
    if r.status_code == 200:
        data = assert_json(r)
        assert isinstance(data, dict) or isinstance(data, list)


# ---------- Market ----------

def test_market_agg_hourly_default(client):
    r = client.get(make_url("/market/agg-hourly"))
    assert r.status_code in (200, 422)
    if r.status_code == 200:
        data = assert_json(r)
        assert "series" in data
        assert isinstance(data["series"], list)


def test_market_agg_hourly_shape(client, hours_default):
    r = client.get(make_url("/market/agg-hourly"), params={"hours": hours_default})
    assert r.status_code == 200
    data = assert_json(r)

    assert "series" in data
    assert isinstance(data["series"], list)
    if data["series"]:
        row = data["series"][0]
        assert "hour" in row
        assert "total_market_value_cents" in row
        assert "total_market_quantity" in row
        assert "items_count" in row


def test_market_top_movers(client, hours_default, limit_default):
    r = client.get(make_url("/market/top-movers"), params={"hours": hours_default, "limit": limit_default})
    assert r.status_code in (200, 422)
    if r.status_code == 200:
        data = assert_json(r)
        assert isinstance(data, dict) or isinstance(data, list)


# ---------- Stats ----------

def test_stats_summary(client):
    r = client.get(make_url("/stats/summary"))
    assert r.status_code == 200
    assert_json(r)


def test_stats_missing_hours_requires_csfloat_id(client):
    r = client.get(make_url("/stats/missing-hours"))
    assert r.status_code == 422
    data = assert_json(r)
    assert any(d.get("loc") == ["query", "csfloat_id"] for d in data.get("detail", []))


def test_stats_missing_hours_ok(client, test_csfloat_id):
    r = client.get(make_url("/stats/missing-hours"), params={"csfloat_id": test_csfloat_id})
    assert r.status_code in (200, 404)
    if r.status_code == 200:
        assert_json(r)


def test_stats_latest_hour_written(client):
    r = client.get(make_url("/stats/latest-hour-written"))
    assert r.status_code == 200
    assert_json(r)


# ---------- Ingestion ----------

def test_ingestion_status(client):
    r = client.get(make_url("/ingestion/status"))
    assert r.status_code == 200
    assert_json(r)


def test_ingestion_status_job(client, test_job):
    r = client.get(make_url(f"/ingestion/status/{enc_path(test_job)}"))
    assert r.status_code in (200, 404)
    if r.status_code == 200:
        assert_json(r)


# ---------- Forecast ----------

def test_forecast_by_id(client, test_csfloat_id):
    r = client.get(make_url(f"/forecast/{enc_path(test_csfloat_id)}"))
    assert r.status_code in (200, 404)
    if r.status_code == 200:
        data = assert_json(r)
        assert isinstance(data, dict)


# ---------- Basic responsiveness ----------

@pytest.mark.flaky(reruns=2)
def test_api_responsive_under_basic_load(client):
    start = time.time()
    for _ in range(5):
        r = client.get(make_url("/health"))
        assert r.status_code == 200
    assert (time.time() - start) < 10