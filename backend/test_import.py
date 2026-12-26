import pytest
import gzip, json
from .adapters import ARCHIVE, Current, Variety
from .importer import resolve, validate, ALIASES, run_import
from .db import connect


def test_saved_snapshots():
    manifest = []
    cases = Current().days(manifest)
    assert len(manifest) >= 3
    assert sum(m[2] for m in manifest) == sum(map(len, cases.values()))
    assert any(resolve(r)[2] for r in cases.values())


def test_exact_row_repeat():
    day, rows = next(Variety().days("Rice"))
    row = rows[0]
    chosen, bad, duplicates = resolve([row, row])
    assert len(chosen) == 1 and not bad and duplicates == 1


def test_reviewed_aliases():
    assert ALIASES["kerala", "palakad"] == "palakkad"
    assert ("assam", "kamrup") not in ALIASES


def test_conflict_and_validation():
    with connect() as db:
        records = db.execute(
            """select file_name,record from quarantine where run_id=
          (select max(run_id) from quarantine where reason='ambiguous same-response prices')
          and reason='ambiguous same-response prices'"""
        ).fetchall()
        invalid = db.execute(
            """select record from quarantine where reason like 'invalid%' limit 1"""
        ).fetchone()[0]
    with pytest.raises(ValueError):
        validate(invalid)
    keep, rejects, _ = resolve(records)
    assert not keep and rejects


def test_repeat_full_import():
    with connect() as db:
        db.autocommit = True
        run_import(only_new=True)
        before = db.execute("select count(*) from canonical_price").fetchone()[0]
        initial = db.execute("select count(*) from price").fetchone()[0]
        assert initial > 0
        stats = run_import(only_new=False)
        assert stats["canonical"] == before
        assert stats["writes"] == 0 and stats["unique"] == initial
        assert db.execute("select count(*) from price").fetchone()[0] == initial
        assert (
            db.execute(
                """select count(*) from (
            select day,market_id,product_id,unit from price group by 1,2,3,4 having count(*)>1
        ) t"""
            ).fetchone()[0]
            == 0
        )
        audit = db.execute(
            """with counts as (
          select crop,day,count(*) as n from price join product on product_id=id group by crop,day
        )
        select crop,day,received,rejected,duplicates,coalesce(c.n,0)
        from daily_check d left join counts c using(crop,day)
        where run_id=(select max(id) from ingestion_run where status='complete')"""
        ).fetchall()
        snapshots = Current().days([])
        assert len(audit) >= 1460
        for crop, day, received, rejected, duplicates, accepted in audit:
            assert (
                received + len(snapshots.get((crop, day), []))
                == accepted + rejected + duplicates
            )


def test_recovered_and_aliases():
    from .identity import fingerprint

    with connect() as db:
        assert (
            db.execute(
                "select count(*) from price where quality='modal_only' and (low is null or high is null)"
            ).fetchone()[0]
            > 0
        )
        for a, b, s, d, t, e, days in db.execute(
            """select x.name,y.name,x.state_key,x.district_key,y.state_key,y.district_key,r.shared_days
          from market_alias m join market x on x.id=m.alias_id join market y on y.id=m.canonical_id
          join alias_review r on r.a=m.canonical_id and r.b=m.alias_id where active"""
        ):
            assert fingerprint(a) == fingerprint(b) and (s, d) == (t, e) and days > 0
        assert not db.execute(
            """select 1 from canonical_price group by day,market_id,product_id,unit having count(*)>1"""
        ).fetchone()
        assert (
            db.execute("select count(*) from canonical_price").fetchone()[0]
            < db.execute("select count(*) from price").fetchone()[0]
        )


def test_snapshot_replay_is_noop():
    assert run_import(only_new=True) == {"pending": 0}


def test_late_capture_discovery(tmp_path, monkeypatch):
    from . import importer

    with connect() as db:
        names = [
            r[0]
            for r in db.execute(
                "select distinct file_name from capture order by file_name"
            )
        ]
        monkeypatch.setattr(importer, "ARCHIVE", tmp_path)
        snapshots = tmp_path / "snapshots"
        snapshots.mkdir()
        for name in names:
            (snapshots / name).touch()
        with pytest.raises(ValueError, match="Missing archived"):
            (snapshots / names[-1]).unlink()
            importer.pending(db)
        (snapshots / names[-1]).touch()
        # Test filenames only. No synthetic prices enter the importer.
        for name in ("a.json.gz", "0.json.gz"):
            (snapshots / name).touch()
        assert importer.pending(db) == ["0.json.gz", "a.json.gz"]


def test_repeat_does_not_append_audit():
    with connect() as db:
        sql = """select (select count(*) from ingestion_run),
        (select count(*) from rejected_record),(select count(*) from rejection)"""
        before = db.execute(sql).fetchone()
        for _ in range(2):
            assert run_import() == {"pending": 0}
        assert db.execute(sql).fetchone() == before


def test_archive_requires_verified_copy(tmp_path):
    from .retention import process, dump_day

    with connect() as db:
        # Exercise export and tamper detection against an actual reporting day.
        day = db.execute("select min(day) from price").fetchone()[0]
        assert len(dump_day(db, day)) > 1000

        class HistoricalWindow:
            def execute(self, sql, params=None):
                if "24 months" in sql:
                    return db.execute(
                        "select day,count(*) from price where day=%s group by day",
                        (day,),
                    )
                return db.execute(sql, params)

            def cursor(self):
                return db.cursor()

        window = HistoricalWindow()
        assert process(window, tmp_path) == 1
        file = next(tmp_path.glob("*.gz"))
        original = file.read_bytes()
        file.write_bytes(gzip.compress(b""))
        with pytest.raises(ValueError, match="verification failed"):
            process(window, tmp_path, True)
        file.write_bytes(original)
        assert process(window, tmp_path, True) == 1
        assert not db.execute("select from price where day=%s", (day,)).fetchone()
        db.rollback()
