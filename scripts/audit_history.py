"""Inspect all reachable objects and messages for exact local credentials without logging them."""

import gzip
import os
from pathlib import Path
from subprocess import check_output, run
import sys
from urllib.parse import urlsplit, unquote

values = [os.environ["DATA_GOV_IN_API_KEY"].strip().encode()]
values.extend(
    line.split("=", 1)[1].strip().encode()
    for line in Path(".env").read_text().splitlines()
    if line.startswith(("POSTGRES_PASSWORD=", "DATABASE_URL="))
)
for path in Path("var").glob("ml_*.key"):
    password = urlsplit(path.read_text().strip()).password
    if password:
        values.append(unquote(password).encode())
if len(values) < 2 or not all(values):
    raise SystemExit("Local credential inputs missing")
folder = sys.argv[1] if len(sys.argv) > 1 else "."
os.chdir(folder)
run(
    [
        "gitleaks",
        "git",
        "--log-opts=--all --full-history -m",
        "--redact",
        "--no-banner",
        ".",
    ],
    check=True,
)
objects = check_output(["git", "rev-list", "--objects", "--all"]).splitlines()
for item in objects:
    oid = item.split()[0]
    body = check_output(["git", "cat-file", "-p", oid])
    if body.startswith(b"\x1f\x8b"):
        body = gzip.decompress(body)
    if any(value in body for value in values):
        raise SystemExit("Secret in object " + oid.decode())
print(len(objects), "objects checked, no exact credential matches")
