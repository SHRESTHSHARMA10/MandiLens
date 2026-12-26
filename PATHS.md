# MandiLens local paths

Work here on main. Prices now come from FastAPI through the /api proxy. Only public/soi.json and public/dist.json are needed for geometry. The build omits legacy price exports. The owner confirmed written permission to include these files in the deployed app. They remain outside Git. See docs/operations.md for the live stack.

## Start the connected app

With Docker Desktop running and the existing database, run this from the project root.

```sh
npm start
```

This starts PostgreSQL, the archive worker, FastAPI and Vite. Ctrl+C stops the API and frontend launched by this command. The two Docker services stay up. Use `docker compose stop` to pause both or `docker compose stop sync` to pause just imports.

Open http://127.0.0.1:5191/ or http://127.0.0.1:8192/docs. For a new setup run npm ci, follow backend/README.md and provide local boundary files first. Use npm run build and npx vite preview for a local production preview. The Vercel rewrite routes /api to Render in production.

Run node integration.mjs with both services up. The test uses Chrome (override CHROME_PATH) and the December 2026 data. Set MANDILENS_URL for another preview URL. node check.mjs captures desktop and mobile screenshots. node smoke.mjs exercises playback.

## Archive

The installed ~/Library/LaunchAgents/local.mandilens.archive.plist runs ~/mandilens-archive/daily.sh at 22:45 local time. It calls archive.py beside it. Check daily.stdout, daily.stderr and snapshots/ there. Keep DATA_GOV_IN_API_KEY in the login environment. After a new login restore it from a configured terminal with
`launchctl setenv DATA_GOV_IN_API_KEY "$DATA_GOV_IN_API_KEY"`.
The manual LaunchAgent test created 20261226T181509185957.json.gz. The scheduled 26 December 2026 capture succeeded at 22:45. Capture across logout or sleep remains unverified.

## Automatic imports

The Compose sync worker checks at each minute boundary while Docker is running. Its Python modules and reviewed aliases are built into the image. Only ~/mandilens-archive/research and ~/mandilens-archive/snapshots are mounted, both read-only. The existing downloader still runs outside Documents. The importer uses the same Compose database credential as PostgreSQL and needs no government key. It does not read Documents at runtime.

Each check compares immutable filenames against all completed capture manifests, including files older than the latest snapshot. A missing previously imported file blocks publication. New files trigger only the affected reporting days, including older files with overlapping dates. The first incremental import indexes existing captures. A historical overlap rechecks the government ledger. Failed batches retry in 15 minutes. Manual full rebuilds require --rebuild and create audit entries. There is no API backfill for days never captured. Use `docker compose logs --tail=30 sync` to check successful imports and errors. Use `docker compose exec -T sync python -m backend.importer --only-new` to check immediately. Run npm start after changing importer code.

## Dates and playback

The default is the latest reporting day across all canonical prices. An in-range day in the shared URL overrides it. Missing reports stay empty. Changing filters keeps the date. Last updated shows the finish time in India of the last successful import with price writes. The UI checks status every five minutes while visible and refreshes the data without moving a selected date.

Run `node playback.mjs` for two 14-day loops on the national rankings view. The initial day loads with the page. Each uncached date needs a map and rankings request, or a map and mandi page on the market tab. History covers the whole window. Cached results stay fresh for 60 seconds. Long loops, errors and changed filters can increase traffic.

## Probe retirement

No active project or archive dependency requires the original probe. The research copy is under ~/mandilens-archive/research. Keep that directory for reproduction.

- export.py uses research/deps, soi.jsonl, dist.jsonl, crop and fix page archives and the pinned 20261226T174608451950.json.gz in ~/mandilens-archive/snapshots. No PROBE variable required. Run from this project with /usr/bin/python3. Those legacy exports are used for parity checks only. New captures need a successful backend import before appearing in the connected UI.
- The original scheduled-snapshots shortcut points out to Application Support/MandiLens/snapshots, now a compatibility link to the live archive. Use the new archive directly. The old snapshots/ in the probe is a standalone first capture. Delete neither the shortcut contents nor its target when retiring the probe.
- Legacy local-only scripts in research/ use their working directory. Run there for history, extra, onion, rice, reconcile, coverage, geo, match, review, probe, report, check and pg-test/size.mjs. They use local data files, dependencies and docs. Legacy daily.sh, archive.py, plist, notes and scheduler instructions in the research copy are historical. Do not reinstall those.
- Old absolute links to the probe's reports, datasets and screenshots need the research/ prefix instead. Historical links to the original home-directory UI need this new directory. No probe references were found in the active user LaunchAgents, crontab or shell .zshrc. Personal bookmarks and arbitrary external scripts were not exhaustively audited.
