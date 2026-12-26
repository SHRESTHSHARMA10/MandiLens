# Live MandiLens

## Services

- [Production frontend](https://mandilens-six.vercel.app) on Vercel Hobby. This is a static upload from a clean Vite build plus vercel.json, with no Git auto-deploy. Include only index.html, the generated assets directory, soi.json, dist.json and vercel.json. Never upload the project directory or legacy prices. The two approved geometry assets are supplied separately.
- [FastAPI](https://mandilens-api.onrender.com/docs) on Render Free, Singapore. Manual deploys from main. One Uvicorn process, in-memory burst of 60 requests per observed address, refill two per second. A proxy can share an address across visitors. Rate limiting resets on restart. Health probes are exempt. The frontend uses the Vercel same-origin rewrite and a wake screen while loading.
- Neon Free in Singapore, PostgreSQL 17 with PostGIS 3.5. Migration 003. Render uses a pooled read-only role. The importer uses a direct connection and a separate role. Maintain schema migrations separately using the owner account. Keep credentials in service secrets. Watch compute, disk and egress. Review database storage at 70% and before migrations.
- The private GitHub archive contains compressed responses, required verified historical pages, ledger and a pinned copy of the Python importer. No R2 or Mac dependency. The only Actions secrets are DATA_GOV_IN_API_KEY and DATABASE_URL. The repository token can write its own contents. Check Actions minutes and repository size as the archive grows.

## Daily operation

The private workflow runs at 17:15 and 18:05 UTC (22:45 and 23:35 IST). Scheduling is best effort. A second run skips a completed evening capture but still processes backlog. The manual probe input defaults to true and performs an HTTP and schema test only. Select false to capture, persist, reconcile and verify retention. A failed capture is reported even when catch-up succeeds. Inspect the last successful run and compare /api/v1/data-status with the newest archive file. The API's updated_at represents the last price-writing transaction.

Each import checks every saved filename against completed runs. New captures are indexed by reporting day. The affected days are resolved again across all four crops, including all overlapping captures, using source priority and district aliases. Active aliases are revoked on contrary evidence. New alias approvals require full review. One rejected payload per source, file, JSON value and duplicate occurrence is stored in rejected_record. The quarantine view reconstructs earlier membership and reasons. Unchanged scheduled runs skip audit inserts. A forced rebuild intentionally records a run.

Cloud retention uses the current Indian calendar date minus 24 calendar months. Older observations are exported by day to content-addressed compressed CSV including original price IDs, source, market, product and canonical mappings. The workflow pushes the files, checks out main into a second directory, regenerates the data under the same advisory lock, compares decompressed bytes, and checks the deletion count before committing. Any mismatch aborts the transaction. Late corrections to retired days require explicit review. Local Compose does not prune. Never run the retention verification command on an unverified local export.

When ETL code changes, update the private checkout after pulling the latest main. Sync only the reviewed importer modules, aliases, requirements, ops/archive/capture.py and ops/archive/daily.yml (the latter belongs in .github/workflows). Scan both histories before each manual push. Run the read-only probe, then the full workflow. The production Vercel and Render releases are independent. Roll back using the previous successful deployments and keep database changes backward compatible.

## Boundary review

Compared visually with the [Survey of India 2026 political map](https://surveyofindia.gov.in/UserFiles/files/POLMAP_ENGLISH-2026.pdf), English 13th edition. The northern extent, northeastern extension and both island groups are present. The app uses Web Mercator and omits cartographic annotations and special line conventions. Small islands are hard to see at the initial zoom. This is a visual check, not certification of exact political linework.

Relative to the local unsimplified SOI-derived state file, simplification reduces 1,437,029 coordinates to 14,925. The west edge moves from 68.1775119 to 68.1778639 degrees east and the north edge from 37.0883418 to 37.0881406 degrees north. Southern and eastern extremes are unchanged. There are 42 feature pairs with overlap above 0.00001 square degrees in the simplified file. These are internal polygon intersections, not 42 international border discrepancies. No district-by-district certification was performed.

The owner confirmed written permission for the two downloadable files. The document was not independently inspected. Retain the [official attribution](https://surveyofindia.gov.in/pages/copyright-policy) and review permission before transferring assets to any other distribution channel.
