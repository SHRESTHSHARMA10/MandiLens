from collections import Counter
from decimal import Decimal, InvalidOperation
from functools import lru_cache
import re, unicodedata
from psycopg.types.json import Jsonb
from .adapters import (
    Variety,
    Current,
    CROPS,
    START,
    END,
    timedelta,
    expected_counts,
    require,
)
from .db import ROOT, connect

ALIASES = {}
for line in (ROOT / "aliases.txt").read_text().splitlines():
    state, *pairs = line.split()
    for pair in pairs:
        a, b = pair.split("=")
        ALIASES[state, a] = b


@lru_cache(None)
def norm(v):
    s = re.sub(
        "[^a-z0-9]",
        "",
        unicodedata.normalize("NFKD", v).encode("ascii", "ignore").decode().lower(),
    )
    return {
        "nctofdelhi": "delhi",
        "chattisgarh": "chhattisgarh",
        "keralam": "kerala",
        "andamanandnicobar": "andamannicobar",
        "uttrakhand": "uttarakhand",
    }.get(s, s)


def label(r, k):
    return " ".join((r.get(k) or "").casefold().split())


def validate(r):
    s, d = norm(r.get("State") or ""), norm(r.get("District") or "")
    market = label(r, "Market")
    if not s or not d or not market:
        raise ValueError("missing market geography")
    try:
        values = tuple(
            Decimal(str(r.get(k))) for k in ("Min_Price", "Modal_Price", "Max_Price")
        )
    except InvalidOperation:
        raise ValueError("missing or nonnumeric price")
    if not all(v.is_finite() and v > 0 for v in values):
        raise ValueError("nonpositive or nonfinite price")
    if not values[0] <= values[1] <= values[2]:
        raise ValueError("invalid min/modal/max order")
    return (
        (s, ALIASES.get((s, d), d), market),
        (r["Commodity"], label(r, "Variety"), label(r, "Grade")),
        values,
    )


def resolve(rows):
    # Latest valid capture wins. Historical reports take priority over current ones.
    chosen = {}
    bad = []
    duplicates = 0
    first = {}
    ambiguous = set()
    for file, r in reversed(rows):
        try:
            market, product, prices = validate(r)
        except ValueError as exc:
            bad.append((file, str(exc), r))
            continue
        key = market, product
        if key in chosen:
            if file == chosen[key][1] and (
                key in ambiguous or chosen[key][0] != prices
            ):
                ambiguous.add(key)
                bad.append((file, "ambiguous same-response prices", r))
            elif chosen[key][0] == prices:
                duplicates += 1
            else:
                bad.append((file, "superseded observation", r))
        else:
            chosen[key] = (prices, file)
            first[key] = r
    for key in ambiguous:
        _, file = chosen.pop(key)
        bad.append((file, "ambiguous same-response prices", first[key]))
    return chosen, bad, duplicates


def load(conn, run):
    manifest = []
    current = Current().days(manifest)
    conn.cursor().executemany(
        "insert into capture values (%s,%s,%s,%s)", [(run, *r) for r in manifest]
    )
    expected = expected_counts()
    seen = set()
    checks = []
    rejected = []
    stats = Counter()
    markets = {}
    products = {}
    conn.execute(
        "create temporary table staging(day date,m int,p int,lo numeric,mid numeric,hi numeric,src smallint,file text) on commit drop"
    )
    with conn.cursor().copy("copy staging from stdin") as pipe:

        def write(crop, day, history, snapshots):
            key = crop, day
            require(key not in seen, str(key))
            seen.add(key)
            count = expected[key] if START <= day <= END else 0
            require(
                len(history) == count,
                f"count mismatch {key} expected {count} got {len(history)}",
            )
            rows = snapshots + history
            chosen, bad, dup = resolve(rows)
            checks.append((run, crop, day, count, len(history), len(bad), dup))
            stats.update(
                history=len(history),
                snapshots=len(snapshots),
                duplicates=dup,
                rejected=len(bad),
                unique=len(chosen),
            )
            for file, reason, r in bad:
                rejected.append(
                    (run, 1 if file.endswith(".json.gz") else 2, file, reason, Jsonb(r))
                )
            for (m, p), (values, file) in chosen.items():
                mi = markets.setdefault(m, len(markets))
                pi = products.setdefault(p, len(products))
                pipe.write_row(
                    (day, mi, pi, *values, 1 if file.endswith(".json.gz") else 2, file)
                )

        for crop in CROPS:
            for day, history in Variety().days(crop):
                write(crop, day, history, current.pop((crop, day), []))
        for (crop, day), snap in current.items():
            write(crop, day, [], snap)
    require(
        all(
            (crop, START + timedelta(days=i)) in seen
            for crop in CROPS
            for i in range((END - START).days + 1)
        ),
        "missing crop-day",
    )
    cur = conn.cursor()
    cur.executemany("insert into daily_check values (%s,%s,%s,%s,%s,%s,%s)", checks)
    if rejected:
        cur.executemany("insert into quarantine values (%s,%s,%s,%s,%s)", rejected)
    for table, columns, items in [
        ("market", "state_key,district_key,name", markets),
        ("product", "crop,variety,grade", products),
    ]:
        cur.execute(
            f"create temp table tmp_{table}(idx int, a text,b text,c text) on commit drop"
        )
        with cur.copy(f"copy tmp_{table} from stdin") as cp:
            for k, i in items.items():
                cp.write_row((i, *k))
        cur.execute(
            f"insert into {table}({columns}) select a,b,c from tmp_{table} on conflict do nothing"
        )
        cur.execute(
            f"create temp table map_{table} on commit drop as select idx,id from tmp_{table} join {table} on (a,b,c)=({columns})"
        )
        cur.execute(f"analyze map_{table}")
    cur.execute("analyze staging")
    cur.execute(
        """insert into price
        select day,m.id,p.id,'INR/quintal',lo,mid,hi,src,file,%s
        from staging s join map_market m on m.idx=s.m join map_product p on p.idx=s.p
        on conflict(day,market_id,product_id,unit) do update
        set low=excluded.low,modal=excluded.modal,high=excluded.high,source_id=excluded.source_id,
            file_name=excluded.file_name,run_id=excluded.run_id
        where excluded.source_id>price.source_id or (excluded.source_id=price.source_id
        and excluded.file_name>=price.file_name and
        (price.low,price.modal,price.high)<>(excluded.low,excluded.modal,excluded.high))""",
        (run,),
    )
    stats["writes"] = cur.rowcount
    return dict(stats)


def run_import():
    with connect() as conn:
        run = conn.execute(
            "insert into ingestion_run(status) values ('running') returning id"
        ).fetchone()[0]
        conn.commit()
        try:
            conn.execute("select pg_advisory_xact_lock(87321)")
            stats = load(conn, run)
            conn.execute(
                "update ingestion_run set status='complete',finished=clock_timestamp(),details=%s where id=%s",
                (Jsonb(stats), run),
            )
            return stats
        except Exception as exc:
            conn.rollback()
            conn.execute(
                "update ingestion_run set status='failed',finished=clock_timestamp(),details=%s where id=%s",
                (Jsonb({"error": type(exc).__name__}), run),
            )
            conn.commit()
            raise


if __name__ == "__main__":
    print(run_import())
