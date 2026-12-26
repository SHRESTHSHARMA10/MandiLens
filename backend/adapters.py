"""Read captured JSON responses without network requests or archive writes."""

from pathlib import Path
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from functools import lru_cache
import os, csv, gzip, json

ARCHIVE = Path(os.getenv("MANDILENS_ARCHIVE", Path.home() / "mandilens-archive"))
HISTORY = ARCHIVE / "research"
CROPS = ("Wheat", "Rice", "Tomato", "Onion")
START, END = date(2025, 12, 26), date(2026, 12, 25)


@lru_cache(None)
def parse(value):
    return datetime.strptime(value, "%d/%m/%Y").date()


def read(path):
    with gzip.open(path) as f:
        return json.load(f)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def expected_counts():
    with (HISTORY / "docs/days.csv").open() as f:
        return {
            (r["crop"], date.fromisoformat(r["date"])): int(r["records"])
            for r in csv.DictReader(f)
        }


class Variety:
    source = 2

    def days(self, crop):
        # Replace each shared page-end date entirely, including its portion on the next page.
        prev = None
        for offset in range(0, 1000000, 10000):
            path = HISTORY / f"{crop}{offset}.gz"
            rows = read(path)["records"]
            dates = [parse(x["Arrival_Date"]) for x in rows]
            require(
                len(rows) == 10000
                and dates == sorted(dates, reverse=True)
                and (not prev or dates[0] <= prev),
                path.name,
            )
            last = dates[-1]
            grouped = defaultdict(list)
            for day, r in zip(dates, rows):
                require(r["Commodity"] == crop, path.name)
                if START <= day <= END and day not in (prev, last):
                    grouped[day].append((path.name, r))
            yield from grouped.items()
            if last < START:
                return
            if last <= END:
                fix = path.with_name("fix" + path.name)
                doc = read(fix)
                clean = doc["records"]
                require(
                    len(clean) == int(doc["total"])
                    and all(
                        parse(x["Arrival_Date"]) == last and x["Commodity"] == crop
                        for x in clean
                    ),
                    fix.name,
                )
                yield last, [(fix.name, r) for r in clean]
            prev = last
        raise ValueError("History truncated")


class Current:
    source = 1

    def days(self, manifest, names=None):
        grouped = defaultdict(list)
        for path in sorted((ARCHIVE / "snapshots").glob("*.json.gz")):
            if names is not None and path.name not in names:
                continue
            d = read(path)
            require(len(d["records"]) == int(d["total"]) > 0, path.name)
            scoped = 0
            for x in d["records"]:
                if x["commodity"] not in CROPS:
                    continue
                scoped += 1
                grouped[x["commodity"], parse(x["arrival_date"])].append(
                    (path.name, {k.title(): v for k, v in x.items()})
                )
            manifest.append((path.name, len(d["records"]), scoped))
        require(manifest, "Missing daily snapshots")
        if names is not None:
            require({row[0] for row in manifest} == names, "Missing overlap capture")
        return grouped
