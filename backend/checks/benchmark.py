from pathlib import Path

Path("var/quality").mkdir(exist_ok=True, parents=True)
from backend.api import app
from fastapi.testclient import TestClient
from time import perf_counter
from statistics import median
from backend.analytics import NATIONAL as HISTORY, params
from backend.db import connect

c = TestClient(app)
paths = [
    "data-status",
    "crops",
    "states",
    "districts?state=kerala",
    "varieties?crop=Tomato",
    "map?crop=Tomato",
    "map?crop=Tomato&state=kerala",
    "history?crop=Tomato&start=2026-12-13&end=2026-12-26",
    "history?crop=Tomato&start=2025-12-26&end=2026-12-26",
    "mandis/latest?crop=Tomato",
    "rankings?crop=Wheat",
    "compare?crop=Rice&left=kerala&right=karnataka",
]
for p in paths:
    times = []
    for i in range(4):
        t = perf_counter()
        r = c.get("/api/v1/" + p)
        times.append(round((perf_counter() - t) * 1000, 1))
        assert r.status_code == 200, r.text[:120]
    print(p, median(times[1:]), r.text[:80], flush=True)
with connect() as db:
    db.execute("SET LOCAL work_mem='32MB'")
    ids = [r[0] for r in db.execute("select id from product where crop='Tomato'")]
    for name, sql in [("history", HISTORY)]:
        plan = db.execute(
            "explain (analyze,buffers) " + sql,
            params({"products": ids}, ("", ""), "2025-12-26", "2026-12-26"),
        ).fetchall()
        open("var/" + name + ".plan", "w").write("\n".join(x[0] for x in plan))
