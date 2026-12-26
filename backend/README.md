# Milestone 1

Run from the project root. PostgreSQL 17 + PostGIS 3.5 binds only to loopback on port 55432. Its Docker volume survives server restarts. The pinned image uses amd64 emulation on Apple Silicon. The local development role is privileged for migrations.

For a fresh setup, create a private .env once. Never replace an existing database password.

```sh
test -e .env || (umask 077; echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" > .env)
docker compose up -d --wait db
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
.venv/bin/alembic upgrade head
.venv/bin/python -m backend.importer
.venv/bin/python -m pytest -q backend
.venv/bin/uvicorn backend.api:app --host 127.0.0.1 --port 8192
```

Health checks are at /health/live and /health/ready. See PATHS.md for the connected UI.

## Audit and scope

The offline adapters use archived JSON responses from the [variety-wise](https://www.data.gov.in/resource/variety-wise-daily-market-prices-data-commodity) and [current](https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi) DMI resources. No API token is needed. Inputs under ~/mandilens-archive are read only. History uses research/{crop}{offset}.gz and fix-prefixed exact-date files plus research/docs/days.csv, 26 December 2025 through 25 December 2026 inclusive. Current reads all snapshots/*.json.gz in capture timestamp order, restricting both feeds to the same four crops. Original raw files stay outside Git.

Each page-end date is discarded across pages and replaced with its exact-date response, checked against the returned total. Each resulting crop-day is checked against the archived daily ledger, including checks for missing dates. The ledger was itself generated from the archive, so this does not independently establish government completeness. A bad page, malformed reporting date or incomplete capture aborts publication. Individual bad prices and missing market geography are quarantined.

Market identity uses state, reviewed district key and case/space-normalized market name. Unmatched district names stay as normalized keys without assigned geometry. Products retain variety and grade, using an empty string for unreported fields. No prices are rounded or converted. Source and filename track provenance but are excluded from the daily price primary key. A second feed cannot create a second price for the same key. The feeds in this run cover disjoint dates. Authority order for future overlap is variety-wise then newest valid snapshot. Conflicting values within the winning response exclude that key entirely. No averaging. A changed market spelling can still split an identity.

An advisory lock serializes imports. PostgreSQL COPY stages facts before the transactional merge. The audit repeats on each run, even when zero facts change. Filter quarantine and daily_check by a single completed run. The local first pass was superseded before the conservative conflict policy was applied. The integration tests run a full import and append an audit run. They expect this reviewed dataset and an already loaded database.

```sql
SELECT * FROM ingestion_run ORDER BY id DESC;
SELECT reason,count(*) FROM quarantine
WHERE run_id=(SELECT max(id) FROM ingestion_run WHERE status='complete')
GROUP BY reason;
SELECT crop,day,expected,received,rejected,duplicates FROM daily_check
WHERE run_id=(SELECT max(id) FROM ingestion_run WHERE status='complete')
ORDER BY day,crop;
```

Expected and received refer to historical input. Snapshot totals and scoped rows are in capture. Rejections and duplicates include both feeds. The test reconciles accepted + rejected + duplicate counts with both inputs by day and crop.

## Quality policy from migration 002

This replaces the conflict and identity policy above. Keep the raw source archives read-only. Conflicting reports within the winning response can yield one price only if all competitors are valid and agree on the modal price. Null out each disputed endpoint separately. A generated modal_only flag signals an incomplete range. Check latest-run quarantine separately from collapsed repeated or agreed reports in the duplicates counter.

price is the source-identity ledger. original_name retains original market spellings. Canonical reporting uses canonical_price, a materialized view recomputed in the import transaction. Automatic approval requires a matching normalized state and district, punctuation/spacing/case or reordered standalone APMC only, and comparable price evidence on every shared day. APMC insertion/deletion is held for review. Compare exact (min,modal,max) per common crop, variety and grade. A missing product is not a disagreement if another comparable product exists that day. Fuzzy similarity only populates alias_review. Keep RM, numbered branches and Uzhavar Sandhai. No implied transitive approvals.

For a reviewed reversal, in one transaction take the import lock with SELECT pg_advisory_xact_lock(87321), set market_alias.active=false on the chosen alias_id and REFRESH MATERIALIZED VIEW canonical_price before commit. Inactive links stay disabled on import. No original identity is deleted. alias_review describes the automatic screen and market_alias.active controls actual use. Restore a database backup for a full rollback including recovered partial prices.

## Milestone 2

Run the Uvicorn command above, then use /docs. All data routes are read-only GETs under /api/v1. Examples below use the captured period.

| Path | Parameters |
|---|---|
| /crops, /states, /data-status | none |
| /varieties | crop, limit, offset |
| /districts | state |
| /map, /rankings | crop, optional date and state. A state selects district results. Rankings accept limit and offset. |
| /history | crop, start, end, optional state and district |
| /mandis/latest | crop, optional date, state, district, limit, offset |
| /compare | crop, left and right state keys, or India, optional left_district, right_district and date |

Date format YYYY-MM-DD. History is inclusive up to 366 available days. Other analytics default to the latest dataset date without carrying forward stale quotes. Use exact returned state and district keys. Metadata describes the reporting directory, not every boundary. Missing polygons need a left join on the UI side. Prices are INR per quintal. No live requests to data.gov.in.

Every price endpoint takes optional variety and grade. Omitted or * means explicit pooling in the response. Filter before taking the median for each market, then compute the regional median of those market medians. The latest list includes individual product reports with nullable ranges. partial_markets counts markets contributing at least one partial range. Counts 0 / 1–2 / 3–4 / 5+ correspond to none / limited / moderate / normal. Change uses the previous calendar day and is null without both dates. Pagination defaults to 50, maximum 200, offset 0–10000.

Run these local checks from the project root with the database running.

- .venv/bin/python -m pytest -q backend
- .venv/bin/python -m backend.checks.compare_ui (needs local public files, December 13–26, 2026)
- .venv/bin/python -m backend.checks.benchmark (FastAPI TestClient and PostgreSQL, four requests, first discarded)

The comparison checks national history through the HTTP handler and batches state and district comparisons using the same SQL aggregation. Missing in both datasets is ignored. var/ is local-only. The backend does not require UI files to serve requests.
