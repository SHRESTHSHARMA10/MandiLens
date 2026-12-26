import os
from pathlib import Path
import psycopg
from sqlalchemy import URL

ROOT = Path(__file__).resolve().parents[1]


def url():
    password = os.getenv("POSTGRES_PASSWORD")
    if not password:
        password = dict(
            line.split("=", 1)
            for line in (ROOT / ".env").read_text().splitlines()
            if "=" in line
        )["POSTGRES_PASSWORD"]
    return URL.create(
        "postgresql+psycopg",
        username="mandi",
        password=password,
        host=os.getenv("PGHOST", "127.0.0.1"),
        port=int(os.getenv("PGPORT", "55432")),
        database="mandilens",
    )


def connect():
    return psycopg.connect(
        url().set(drivername="postgresql").render_as_string(hide_password=False)
    )
