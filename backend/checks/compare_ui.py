from pathlib import Path

Path("var/quality").mkdir(exist_ok=True, parents=True)
from backend.analytics import BASE, AGG, params, norm
from backend.api import app
from backend.db import connect
import csv, json, collections, datetime
from fastapi.testclient import TestClient

c = TestClient(app)
ui = json.load(open("public/data.json"))
states = {int(k): norm(v) for k, v in ui["names"].items() if int(k) <= 40}
keys = {0: ("", "")}
keys.update({i: (k, "") for i, k in states.items()})
for f in json.load(open("public/dist.json"))["features"]:
    keys[f["id"]] = (states[f["properties"]["parent"]], norm(f["properties"]["name"]))
counts = collections.Counter()
with open("var/quality/ui-comparison.csv", "w") as out, connect() as db:
    w = csv.writer(out)
    w.writerow(
        [
            "crop",
            "day",
            "level",
            "state",
            "district",
            "ui",
            "api",
            "ui_count",
            "api_count",
            "partial_mandis",
        ]
    )
    for crop, days in ui["data"].items():
        ids = [
            r[0] for r in db.execute("select id from product where crop=%s", (crop,))
        ]
        sql = (
            BASE
            + " SELECT day,state_key,district_key,"
            + AGG
            + " FROM per_mandi GROUP BY GROUPING SETS ((day),(day,state_key),(day,state_key,district_key))"
        )
        api = {
            (str(day), s or "", d or ""): (v, n, partial)
            for day, s, d, v, n, partial in db.execute(
                sql, params({"products": ids}, ("", ""), "2026-12-13", "2026-12-26")
            )
        }
        history = c.get(
            "/api/v1/history",
            params=dict(crop=crop, start="2026-12-13", end="2026-12-26"),
        ).json()["items"]
        for j, data in enumerate(days):
            day = "2026-12-" + str(j + 13)
            assert abs(history[j]["median"] - api[day, "", ""][0]) < 1e-6
            for k, (s, d) in keys.items():
                v, n = data.get(str(k), (None, 0))
                a, b, part = api.get((day, s, d), (None, 0, 0))
                if not n and not b:
                    continue
                layer = "district" if d else "state" if s else "national"
                counts[layer] += 1
                if not n or not b or abs(v - a) > 1e-6:
                    counts[layer + " price"] += 1
                if n != b:
                    counts[layer + " count"] += 1
                if not n or not b or abs(v - a) > 1e-6 or n != b:
                    w.writerow([crop, day, layer, s, d, v, a, n, b, part])
print(counts)
