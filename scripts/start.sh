#!/bin/bash
set -eu
docker compose up -d --wait --build db sync
api=
ui=
cleanup() {
  for pid in "$ui" "$api"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; fi
  done
}
trap cleanup EXIT
trap 'exit 130' INT TERM
if ! curl -fsS http://127.0.0.1:8192/health/ready >/dev/null 2>&1; then
  .venv/bin/uvicorn backend.api:app --host 127.0.0.1 --port 8192 &
  api=$!
  for i in {1..60}; do
    kill -0 "$api"
    if curl -fsS http://127.0.0.1:8192/health/ready >/dev/null 2>&1; then break; fi
    sleep 0.5
  done
  curl -fsS http://127.0.0.1:8192/health/ready >/dev/null
fi
if curl -fsS http://127.0.0.1:5191/ 2>/dev/null | grep -q MandiLens; then
  echo 'Already serving http://127.0.0.1:5191/'
  if [[ -n "$api" ]]; then wait "$api"; fi
else
  node_modules/.bin/vite --host 127.0.0.1 --strictPort &
  ui=$!
  wait "$ui"
fi
