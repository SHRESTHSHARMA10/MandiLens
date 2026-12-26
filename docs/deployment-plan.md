> Historical proposal. The deployed stack and current procedures are in [operations.md](operations.md).

# MandiLens deployment plan

Local assessment on 27 December 2026 IST. No deployment, remote upload or account configuration. Provider limits are documented allowances. Hosted storage, latency and operating cost remain untested.

## Recommendation

Use a static Cloudflare Pages site, a small Render web service for FastAPI, and Neon PostgreSQL with PostGIS. Run capture and import independently in GitHub Actions using private Cloudflare R2 Standard storage. Target $0 at portfolio traffic. Check quotas and billing settings before enabling services. The plan requires a cloud import change and a boundary decision before public release.

| Component | Published free limits | Implication |
|---|---|---|
| [Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/) | 500 builds/month, 20,000 files, 25 MiB per asset. [Static requests are unlimited](https://developers.cloudflare.com/pages/functions/pricing/). Pages Functions share the Workers Free quota of 100,000 requests/day. | Static UI stays available while the API sleeps. Use a Function only on /api/* to preserve same-origin URLs. |
| [Render Free web service](https://render.com/docs/free) | [0.1 CPU, 512 MB](https://render.com/docs/compute-plans), 750 instance-hours/month per workspace. [Hobby workspace](https://render.com/hosting/static-sites) includes 5 GB outbound and 500 standard build minutes/month. | One Uvicorn worker, ephemeral disk, no capture files or cron. Sleeps after 15 idle minutes. Wake can take about one minute. |
| [Neon Free](https://neon.com/docs/introduction/plans) | 1 GB/project, 20 GB/account, 100 CU-hours and 5 GB egress per project/month. Restore history up to six hours or 1 GB of changes. [Compute sleeps after five idle minutes](https://neon.com/pricing). | Enable [PostGIS](https://neon.com/docs/extensions/postgis) on PostgreSQL 17. At 0.25 CU, 100 CU-hours covers 400 active hours. Avoid continuous polling. |
| [GitHub Actions Free](https://docs.github.com/en/billing/concepts/product-billing/github-actions) | 2,000 included minutes/month on private repositories, 500 MB artifact storage. | Standard Linux runners. Two scheduled jobs/day capped at 15 minutes each use at most 930 minutes in 31 days, before other CI and manual runs. |
| [Cloudflare R2 Standard](https://developers.cloudflare.com/r2/pricing/) | 10 GB-month, 1M Class A and 10M Class B operations/month. | [Subscription checkout required](https://developers.cloudflare.com/r2/get-started/). Keep the bucket private. Do not rely on runner disks or Actions artifacts for the archive. |

Allowances may be shared with other projects. Disable paid overages where supported, set budget alerts elsewhere and monitor usage weekly. R2 can bill beyond its free tier. Never assume alerts cap charges.

## Measured database fit

Read-only SQL at 01:50 IST. PostgreSQL with PostGIS 3.5. Decimal MB throughout. Total includes system catalogs, indexes and auxiliary storage.

| Relation | Rows | Total MB | Index MB included |
|---|---:|---:|---:|
| price | 827,247 | 162.14 | 66.92 |
| canonical_price | 822,964 | 104.00 | 40.51 |
| quarantine | 263,120 | 100.10 | 0 |
| Entire database | | 389.96 | |

Measured 389,958,803 bytes via pg_database_size(current_database()). Compare pg_total_relation_size(oid) and pg_indexes_size(oid) from pg_class for tables and materialized views. This fits the nominal 1 GB allowance with 610 MB spare. A restore can differ in size. Check Neon usage after restoring, indexing and refreshing the view. Leave room for migrations and growth. Alert at 70%, reassess at 85%.

The current full replay appends historical rejects on each run. At the present average row footprint, another 24,214 rejects would take roughly 9.2 MB per replay. Repeating that daily could consume today's headroom in about 66 days even before price growth. This is an estimate. Preserve existing audit history. For future runs store each rejected source row and reason once using immutable file identity and row ordinal. Keep run summaries and references. Compare incremental imports with a full replay before enabling automation.

## Mac-independent daily data

1. After approval, make a private, verified backup. Seed Neon once from a consistent database dump and verify migrations, counts, aliases, canonical medians, capture manifests and PostGIS. Test a restore in isolation. Use a direct TLS connection for restores and session locks. Adapt backend/db.py to accept hosted connection strings instead of fixed local user and database names.
2. Package the downloader currently outside Git as reviewed code without credentials. Copy only required history pages, fixes, counts ledger and saved snapshots to private storage after approval and a source-terms check. Verify checksums. Exclude boundaries, shell files, credentials and unrelated research. A single latest compressed capture measured 279,980 bytes, about 102 MB/year at one similar capture daily.
3. Schedule the default-branch workflow at 17:15 UTC (22:45 IST) and 18:05 UTC (23:35 IST). The second invocation retries a missing capture and drains pending imports. Use one concurrency group, no cancellation of active runs and manual dispatch for recovery. [GitHub schedules](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) can be delayed or dropped. Alert independently if no complete capture or import by 00:30 IST.
4. Capture the current-price feed once per IST capture day. Validate the complete response, expected total and schema. Store the original compressed response under an immutable timestamped key with checksum before importing. Retry transient errors with bounded backoff and honor Retry-After. Reject incomplete pages. Keep capture date separate from reporting dates.
5. Compare all stored keys with successfully committed manifests, including late arrivals. Reconcile affected crop-days against all competing observations with the existing validation, alias and deduplication rules. Recheck affected alias evidence across dates. Publish atomically behind the database advisory lock. The current local worker requires the whole archive and replays all history. Do not run it unmodified on a hosted minute timer.
6. Verify a second invocation writes zero prices, simulate a failed import after successful capture and replay missed files. Alert on gaps per crop, stale reports or increasing rejects. If capture itself was missed, check the official historical feed and reconcile exact dates and counts. Leave unverifiable days missing. Keep the Mac archive untouched and independent. Avoid two writers against the hosted database.

## Public service safeguards

- Build Vite from a clean checkout. Route /api/v1/* through the Pages Function to a fixed HTTPS Render origin. Set a server-only origin credential and verify it in FastAPI to prevent bypassing edge controls. Run Uvicorn on 0.0.0.0 and the provider PORT. Restrict API methods and paths. Use the lightweight liveness check for process health.
- Use a pooled, read-only Neon role for HTTP. Keep transactions short, cap concurrent database requests and set statement timeouts. Give import jobs a separate direct role with only required writes and refresh rights. Reserve schema ownership and migration credentials for approved maintenance. Enforce TLS certificate verification.
- Store the government key and bucket-scoped credentials in protected Actions secrets. Keep runtime credentials in provider secret stores. Never expose secrets through VITE variables, query logs, build output or pull requests. Pin Actions to reviewed commits and restrict workflow permissions.
- Start with 120 requests/minute per client IP and a burst of 20, enforced at the API using trusted proxy identity. Limit expensive long histories separately. Return 429 with Retry-After. Tune against shared networks. Cache successful public responses by full normalized filters and path for 60 seconds. Never cache failures. Two measured 14-day loops made 7 startup calls, 26 additional calls and then zero additional calls while fresh.
- Render and Neon can both sleep. Render the shell immediately, show a waking message and offer retry. Bundle a small dated, approved public summary for first paint if permitted. Keep stale dates visible. Test after 20 idle minutes and confirm the proxy timeout accommodates a cold start. Avoid synthetic keep-alives. Current five-minute status polling could prevent sleep with an open dashboard. Reduce it outside capture hours and pause on hidden tabs.
- Keep encrypted backups separate from live storage with retention and restore drills. Monitor last capture, last successful import, last price change, database size, usage, 429/5xx rates and cold/warm response times.

## Boundary publication decision

**Unresolved. Hold both files from public builds.** Local public/soi.json and public/dist.json total 2,491,034 bytes. export.py repairs and simplifies geometries. The Vite build explicitly emits both files despite Git ignoring them. Removing them alone would break startup.

The upstream [state](https://github.com/ramSeraph/indian_admin_boundaries/releases/tag/states) and [district](https://github.com/ramSeraph/indian_admin_boundaries/releases/tag/districts) releases identify Survey of India and mark the SOI assets CC0, requesting attribution to DataMeet and the government source. [CC0](https://creativecommons.org/publicdomain/zero/1.0/) covers rights the person making the dedication can waive. The [DST guidelines, clause xiii](https://dst.gov.in/sites/default/files/Final%20Approved%20Guidelines%20on%20Geospatial%20Data.pdf#page=5) allow display, printing and publication of maps conforming to Survey of India standards. I could not verify a grant for redistribution of these particular modified, machine-readable files or certify their simplified outlines.

For the first public demo, use API-backed state and district selectors, ranked bars, trends and comparisons. Disable geometry fetches, geolocation and map rendering in that build. Link to the [official Survey of India map](https://surveyofindia.gov.in/pages/political-map-of-india). Block deployment if geometry enters the output. For the interactive version, obtain explicit terms covering derivative vectors and public downloads directly from Survey of India, record provenance and attribution, and check the final depiction against the official standard. Do not assume conversion to tiles clears rights.

## Release gates

No push or deployment until approved. Before public launch, verify the boundary choice and price attribution, private restore, hosted size and quotas, scheduled capture with the Mac off, repeat and missed-run safety, mobile and keyboard flows, rate limits, cold start and rollback. Keep the current local app and archive independent.
