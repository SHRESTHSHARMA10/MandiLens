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
