"""Export expired observations, then verify an independent checkout before pruning."""

import argparse
import gzip
import hashlib
from pathlib import Path
from .db import connect


def dump_day(db, day):
    with db.cursor().copy(
        """copy (
        select p.*,m.state_key,m.district_key,m.name,t.crop,t.variety,t.grade,
               coalesce(a.canonical_id,p.market_id) canonical_id
        from price p join market m on m.id=p.market_id
        join product t on t.id=p.product_id
        left join market_alias a on a.alias_id=p.market_id and a.active
        where day=%s order by p.market_id,p.product_id,p.unit
    ) to stdout with (format csv, header true)""",
        (day,),
    ) as stream:
        return b"".join(stream)


def process(db, root, verify=False):
    db.execute("select pg_advisory_xact_lock(87321)")
    days = db.execute(
        """select day,count(*) from price
        where day < ((now() at time zone 'Asia/Kolkata')::date - interval '24 months')::date
        group by day order by day"""
    ).fetchall()
    for day, count in days:
        raw = dump_day(db, day)
        digest = hashlib.sha256(raw).hexdigest()
        path = root / f"{day}-{digest}.csv.gz"
        if not verify:
            root.mkdir(exist_ok=True, parents=True)
            if not path.exists():
                with path.open("xb") as out:
                    out.write(gzip.compress(raw, mtime=0))
        if path.is_symlink() or gzip.decompress(path.read_bytes()) != raw:
            raise ValueError("Archive verification failed")
        if verify:
            db.execute(
                "insert into retention_archive(day,digest,rows) values (%s,%s,%s)",
                (day, digest, count),
            )
            if db.execute("delete from price where day=%s", (day,)).rowcount != count:
                raise ValueError("Concurrent price change")
    if days and verify:
        db.execute("refresh materialized view concurrently canonical_price")
    return len(days)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--verify-remote", action="store_true")
    args = parser.parse_args()
    with connect() as db:
        print("Expired days", process(db, args.directory, args.verify_remote))
