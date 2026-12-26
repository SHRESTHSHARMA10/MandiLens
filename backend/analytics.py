"""SQL shared by history, map, ranking and comparison."""

from datetime import date
from typing import Optional
from fastapi import Depends, Query, HTTPException, APIRouter
from psycopg.rows import dict_row
from .db import connect
from .adapters import CROPS
from .importer import norm, ALIASES

router = APIRouter(prefix="/api/v1")


def session():
    with connect() as db:
        db.execute("set transaction isolation level repeatable read read only")
        db.row_factory = dict_row
        yield db


def require(ok, detail):
    if not ok:
        raise HTTPException(422, detail)


def coverage(n):
    return (
        "none" if not n else "limited" if n <= 2 else "moderate" if n <= 4 else "normal"
    )


def filters(
    crop: str = Query(..., min_length=1, max_length=32),
    variety: str = Query("*", min_length=1, max_length=120),
    grade: str = Query("*", min_length=1, max_length=80),
    db=Depends(session),
):
    crop = crop.title()
    require(crop in CROPS, "Unknown crop")
    variety, grade = variety.lower().strip(), grade.lower().strip()
    require(variety and grade, "Use * to pool varieties or grades")
    matches = db.execute(
        """select id from product where crop=%s and (%s='*' or variety=%s)
                   and (%s='*' or grade=%s)""",
        (crop, variety, variety, grade, grade),
    ).fetchall()
    require(matches, "Unknown variety/grade combination")
    return dict(
        crop=crop, variety=variety, grade=grade, products=[r["id"] for r in matches]
    )


def meta(f):
    return dict(
        crop=f["crop"],
        variety=f["variety"],
        grade=f["grade"],
        unit="INR/quintal",
        pooled=[k for k in ("variety", "grade") if f[k] == "*"],
        weighting="one median per mandi",
    )


def region(db, state, district):
    require(not district or state, "District requires state")
    s, d = norm(state), norm(district)
    d = ALIASES.get((s, d), d)
    if state:
        require(
            s
            and (not district or d)
            and db.execute(
                "select 1 from market where state_key=%s and (%s='' or district_key=%s) limit 1",
                (s, d, d),
            ).fetchone(),
            "Unknown region",
        )
    return s, d


def scope(
    state: str = Query("", max_length=100),
    district: str = Query("", max_length=100),
    db=Depends(session),
):
    return region(db, state, district)


def page(limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0, le=10000)):
    return limit, offset


def bounds(db):
    return db.execute(
        "select min(day) first,max(day) last from canonical_price"
    ).fetchone()


def selected(day_arg: Optional[date] = Query(None, alias="date"), db=Depends(session)):
    b = bounds(db)
    if not b["last"]:
        raise HTTPException(503, "No price data")
    day = day_arg or b["last"]
    require(b["first"] <= day <= b["last"], "Date outside available range")
    return day


@router.get("/crops")
def crops(db=Depends(session)):
    return {
        "unit": "INR/quintal",
        "items": db.execute("select distinct crop from product order by 1").fetchall(),
    }


@router.get("/varieties")
def varieties(
    crop: str = Query(..., max_length=32), pg=Depends(page), db=Depends(session)
):
    require(crop.title() in CROPS, "Unknown crop")
    return dict(
        limit=pg[0],
        offset=pg[1],
        items=db.execute(
            "select variety,grade from product where crop=%s order by 1,2 limit %s offset %s",
            (crop.title(), *pg),
        ).fetchall(),
    )


@router.get("/states")
def states(db=Depends(session)):
    return db.execute("select distinct state_key from market order by 1").fetchall()


@router.get("/districts")
def districts(
    state: str = Query(..., min_length=1, max_length=100), db=Depends(session)
):
    s, _ = region(db, state, "")
    return db.execute(
        "select distinct state_key,district_key from market where state_key=%s order by 2",
        (s,),
    ).fetchall()


BASE = """WITH per_mandi AS (
SELECT p.day,p.market_id,m.state_key,m.district_key,
 percentile_cont(0.5) within group (order by p.modal) quote,
 bool_or(quality='modal_only') partial
FROM canonical_price p join market m on m.id=p.market_id
WHERE p.day BETWEEN %(start)s AND %(end)s AND product_id=ANY(%(products)s::integer[])
  and (%(s)s='' or state_key=%(s)s) and (%(d)s='' or district_key=%(d)s)
GROUP BY p.day,p.market_id,m.state_key,m.district_key)
"""
AGG = """percentile_cont(0.5) within group (order by quote) median,
 count(*) market_count,count(*) filter(where partial) partial_markets"""
HISTORY = BASE + " SELECT day," + AGG + " FROM per_mandi GROUP BY day ORDER BY day"


NATIONAL = (
    """WITH per_mandi AS (
 SELECT day, market_id,percentile_cont(0.5) within group (order by modal) quote,
 bool_or(quality='modal_only') partial
 FROM canonical_price WHERE day between %(start)s AND %(end)s
 AND product_id=ANY(%(products)s::integer[]) GROUP BY day,market_id)
 SELECT day,"""
    + AGG
    + " FROM per_mandi GROUP BY day ORDER BY day"
)


def params(f, loc, start, end):
    return dict(products=f["products"], s=loc[0], d=loc[1], start=start, end=end)


def series(db, f, loc, start, end):
    from datetime import timedelta

    if (end - start).days > 90:
        db.execute("SET LOCAL work_mem='32MB'")
    records = {
        r.pop("day"): r
        for r in db.execute(HISTORY if loc[0] else NATIONAL, params(f, loc, start, end))
    }
    output = []
    for j in range((end - start).days + 1):
        day = start + timedelta(days=j)
        row = records.get(day, dict(median=None, market_count=0, partial_markets=0))
        output.append(dict(date=day, coverage=coverage(row["market_count"]), **row))
    return output


@router.get("/history")
def history(
    start: date, end: date, f=Depends(filters), loc=Depends(scope), db=Depends(session)
):
    b = bounds(db)
    require(
        b["first"]
        and b["first"] <= start <= end <= b["last"]
        and (end - start).days < 366,
        "Use 1–366 available days",
    )
    return dict(
        **meta(f), state=loc[0], district=loc[1], items=series(db, f, loc, start, end)
    )


def groups(db, day, f, state):
    loc = region(db, state, "")
    key = "district_key" if state else "state_key"
    sql = BASE + f"""SELECT {key} region,day,{AGG} FROM per_mandi GROUP BY {key},day"""
    from datetime import timedelta

    records = {
        (r.pop("region"), r.pop("day")): r
        for r in db.execute(sql, params(f, loc, day - timedelta(days=1), day))
    }
    keys = db.execute(
        f"select distinct {key} from market where (%s='' or state_key=%s) order by 1",
        (loc[0], loc[0]),
    )
    items = []
    for rec in keys:
        k = rec[key]
        v = records.get((k, day), dict(median=None, market_count=0, partial_markets=0))
        prev = records.get((k, day - timedelta(days=1)), {}).get("median")
        change = (v["median"] / prev - 1) * 100 if prev and v["median"] else None
        items.append(
            dict(region=k, change_pct=change, coverage=coverage(v["market_count"]), **v)
        )
    return dict(**meta(f), date=day, state=loc[0], level=key, items=items)


@router.get("/map")
def map_prices(
    day=Depends(selected),
    f=Depends(filters),
    state: str = Query("", max_length=100),
    db=Depends(session),
):
    return groups(db, day, f, state)


@router.get("/rankings")
def rankings(
    day=Depends(selected),
    f=Depends(filters),
    state: str = Query("", max_length=100),
    pg=Depends(page),
    db=Depends(session),
):
    data = groups(db, day, f, state)
    ranked = sorted(
        (r for r in data["items"] if r["market_count"]), key=lambda r: -r["median"]
    )
    limit, offset = pg
    return {
        **data,
        "total": len(ranked),
        "offset": offset,
        "limit": limit,
        "items": ranked[offset : offset + limit],
    }


@router.get("/compare")
def compare(
    left: str = Query(..., min_length=1, max_length=100),
    right: str = Query(..., min_length=1, max_length=100),
    left_district: str = Query("", max_length=100),
    right_district: str = Query("", max_length=100),
    day=Depends(selected),
    f=Depends(filters),
    db=Depends(session),
):
    def side(state, district):
        if state.casefold() == "india":
            require(not district, "District requires a state")
            return ("", "")
        return region(db, state, district)

    sides = [side(left, left_district), side(right, right_district)]
    require(sides[0] != sides[1], "Select different regions")
    from datetime import timedelta

    def compared(s, d):
        previous, current = series(db, f, (s, d), day - timedelta(days=1), day)
        a, b = previous["median"], current["median"]
        return dict(
            state=s,
            district=d,
            change_pct=(b / a - 1) * 100 if a and b else None,
            **current,
        )

    return dict(
        **meta(f),
        date=day,
        items=[compared(s, d) for s, d in sides],
    )


@router.get("/mandis/latest")
def latest(
    day=Depends(selected),
    f=Depends(filters),
    loc=Depends(scope),
    pg=Depends(page),
    db=Depends(session),
):
    limit, offset = pg
    sql = (
        BASE
        + """, page as (select * from per_mandi order by quote desc,market_id limit %(limit)s offset %(offset)s)
    select u.market_id,m.name,u.state_key,u.district_key,u.quote median,
     json_agg(json_build_object('variety',t.variety,'grade',t.grade,'low',p.low,'modal',p.modal,'high',p.high,'quality',p.quality) order by t.id) reports
    from page u join market m on m.id=u.market_id join canonical_price p on p.day=u.day and p.market_id=u.market_id
    join product t on t.id=p.product_id where p.product_id=any(%(products)s::integer[])
    group by u.market_id,m.name,u.state_key,u.district_key,u.quote order by u.quote desc,u.market_id"""
    )
    items = db.execute(
        sql, dict(**params(f, loc, day, day), limit=limit, offset=offset)
    ).fetchall()
    return dict(
        **meta(f),
        **series(db, f, loc, day, day)[0],
        limit=limit,
        offset=offset,
        items=items,
    )


@router.get("/data-status")
def status(db=Depends(session)):
    return dict(
        unit="INR/quintal",
        **bounds(db),
        updated_at=db.execute(
            """select max(finished) as updated from ingestion_run
               where status='complete' and (details->>'writes')::bigint > 0"""
        ).fetchone()["updated"],
        last_import=db.execute(
            "select id,finished,details from ingestion_run where status='complete' order by id desc limit 1"
        ).fetchone(),
        sources=db.execute("select name,resource from source order by id").fetchall(),
    )
