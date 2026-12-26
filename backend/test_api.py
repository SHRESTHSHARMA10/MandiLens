import statistics
import pytest
from fastapi.testclient import TestClient
from .api import app
from .analytics import coverage

client = TestClient(app)


def get(route, **params):
    r = client.get("/api/v1/" + route, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def test_catalog_and_status():
    assert len(get("crops")["items"]) == 4
    assert {"state_key": "kerala"} in get("states")
    assert any(
        x["district_key"] == "alappuzha" for x in get("districts", state="Kerala")
    )
    assert get("varieties", crop="Tomato", limit=1)["items"]
    assert get("data-status")["updated_at"]
    assert len(get("data-status")["sources"]) == 2


def test_coverage():
    assert [coverage(i) for i in range(6)] == [
        "none",
        "limited",
        "limited",
        "moderate",
        "moderate",
        "normal",
    ]


@pytest.mark.parametrize(
    "path",
    [
        "map?crop=unknown",
        "history?crop=Onion&start=2025-01-01&end=2026-12-26",
        "history?crop=Rice&start=2026-12-24&end=2026-12-23",
        "rankings?crop=Tomato&limit=201",
        "mandis/latest?crop=Rice&offset=-1",
        "map?crop=Tomato&grade=notavailable",
        "compare?crop=Wheat&left=Kerala&right=kerala",
        "map?crop=Rice&date=2026-02-30",
        "districts?state=unknown",
    ],
)
def test_validation(path):
    assert client.get("/api/v1/" + path).status_code == 422


def test_median_equal_weight_and_pagination():
    args = dict(crop="Tomato", date="2026-12-26")
    pages = [get("mandis/latest", **args, offset=n, limit=200) for n in (0, 200, 400)]
    rows = [i for p in pages for i in p["items"]]
    assert len(rows) == len(set(r["market_id"] for r in rows)) == 458
    quotes = [statistics.median(r["modal"] for r in m["reports"]) for m in rows]
    assert pages[0]["median"] == statistics.median(quotes) == 1800
    assert pages[0]["pooled"] == ["variety", "grade"]
    r = rows[0]["reports"][0]
    filtered = get("mandis/latest", **args, variety=r["variety"], grade=r["grade"])
    assert filtered["items"] and filtered["pooled"] == []
    assert all(
        (q["grade"], q["variety"]) == (r["grade"], r["variety"])
        for m in filtered["items"]
        for q in m["reports"]
    )


def test_history_and_range():
    data = get(
        "mandis/latest",
        crop="Rice",
        state="Karnataka",
        district="Belagavi",
        date="2026-11-17",
    )
    assert data["median"] == 5597.5 and data["coverage"] == "limited"
    assert any(
        r["quality"] == "modal_only" and None in [r["low"], r["high"]]
        for m in data["items"]
        for r in m["reports"]
    )
    h = get(
        "history",
        crop="Tomato",
        state="Uttar Pradesh",
        district="Fatehpur",
        start="2026-12-18",
        end="2026-12-18",
    )["items"][0]
    assert h["median"] is None and h["coverage"] == "none" and h["market_count"] == 0


def test_map_rank_and_comparison():
    args = dict(crop="Tomato", date="2026-12-26")
    r = get("rankings", **args, limit=2)["items"]
    m = get("map", **args)["items"]
    assert (
        r == sorted([x for x in m if x["market_count"]], key=lambda x: -x["median"])[:2]
    )
    assert get("map", **args, state="Kerala")["level"] == "district_key"
    comp = get("compare", **args, left=r[0]["region"], right=r[1]["region"])
    assert [x["median"] for x in comp["items"]] == [x["median"] for x in r]


def test_national_comparison_matches_history():
    comparison = get(
        "compare", crop="Tomato", date="2026-12-26", left="india", right="Kerala"
    )
    national, state = comparison["items"]
    assert national["median"] == 1800 and national["market_count"] == 458
    assert national["change_pct"] == 0
    assert state["median"] == 3400
    assert (
        client.get(
            "/api/v1/compare?crop=Rice&left=india&left_district=Delhi&right=kerala"
        ).status_code
        == 422
    )


def test_burst_limit():
    from .api import buckets
    from time import monotonic

    buckets["testclient"] = (0, monotonic())
    try:
        result = client.get("/api/v1/crops")
        assert result.status_code == 429 and result.headers["retry-after"] == "1"
        assert client.get("/health/live").status_code == 200
    finally:
        buckets.clear()
