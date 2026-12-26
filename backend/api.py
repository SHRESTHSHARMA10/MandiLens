from .analytics import router
from fastapi import FastAPI
from .db import connect

app = FastAPI(title="MandiLens", version="0.1.0")


@app.get("/health/live")
def live():
    return {"status": "ok"}


@app.get("/health/ready")
def ready():
    with connect() as db:
        version, revision = db.execute(
            "select postgis_version(),version_num from alembic_version"
        ).fetchone()
    return {"postgis": version, "migration": revision}


app.include_router(router)


# One Render Free instance with a single Uvicorn process. Keep the limiter bounded.
from collections import OrderedDict
from time import monotonic
from fastapi import Request
from fastapi.responses import JSONResponse

buckets = OrderedDict()


@app.middleware("http")
async def rate_limit(request: Request, call_next):
    if not request.url.path.startswith("/api/"):
        return await call_next(request)
    address = request.client.host if request.client else "anonymous"
    now = monotonic()
    balance, last = buckets.pop(address, (60, now))
    balance = min(60, balance + 2 * (now - last))
    buckets[address] = (max(0, balance - 1) if balance >= 1 else balance, now)
    if len(buckets) > 10000:
        buckets.popitem(last=False)
    if balance < 1:
        return JSONResponse(
            {"detail": "Too many requests"},
            status_code=429,
            headers={"Retry-After": "1"},
        )
    response = await call_next(request)
    if response.status_code == 200:
        response.headers["Cache-Control"] = "public, max-age=30, s-maxage=60"
    return response
