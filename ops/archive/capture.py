"""Fetch the public current price resource without printing a credential-bearing URL."""

import datetime as dt
import gzip
import json
import os
from pathlib import Path
import subprocess
import time
import urllib.parse

folder = Path("snapshots")
folder.mkdir(exist_ok=True)
now = dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30)))
stamp = now.strftime("%Y%m%dT%H%M%S%f")
probe = os.getenv("PROBE") == "true"
# Early manual captures must not suppress the scheduled evening run.
if not probe and any(
    p.name[9:13] >= "2245" for p in folder.glob(stamp[:8] + "T*.json.gz")
):
    print("Already captured today")
    raise SystemExit
key = os.environ["DATA_GOV_IN_API_KEY"].strip()
if not key:
    raise SystemExit("Missing government key")
url = (
    "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070?"
    + urllib.parse.urlencode(
        {"api-key": key, "format": "json", "offset": 0, "limit": 50000}
    )
)
for delay in (0, 10, 30):
    time.sleep(delay)
    res = subprocess.run(
        [
            "curl",
            "--http1.1",
            "--fail",
            "--silent",
            "--max-time",
            "120",
            "--retry",
            "2",
            "--config",
            "-",
            "--write-out",
            "%{http_code}",
        ],
        input=('url = "' + url + '"\n').encode(),
        capture_output=True,
    )
    # Discard partial output on interrupted transfers. Never concatenate responses.
    if res.returncode not in (18, 28, 52, 55, 56):
        break
    print("Interrupted transfer", res.returncode)
raw, code = res.stdout[:-3], res.stdout[-3:]
if res.returncode or code != b"200" or key.encode() in raw:
    raise SystemExit(f"Capture failed HTTP {code!r}, curl exit {res.returncode}")
doc = json.loads(raw)
rows = doc["records"]
fields = {"arrival_date", "commodity", "state", "district", "market", "modal_price"}
if (
    not rows
    or len(rows) != int(doc["total"])
    or not all(fields <= set(r) for r in rows)
):
    raise SystemExit("Incomplete response")
print(
    "HTTP 200 verified",
    len(rows),
    "reports",
    len({r["arrival_date"] for r in rows}),
    "reporting dates",
)
if not probe:
    with (folder / (stamp + ".json.gz")).open("xb") as out:
        out.write(gzip.compress(raw, mtime=0))
