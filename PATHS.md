# MandiLens local paths

Work here on main. Prices now come from FastAPI through the /api proxy. Only public/soi.json and public/dist.json are needed for geometry. The build omits legacy price exports. Boundaries are for local review pending redistribution clearance.

## Start the connected app

For the existing database, run docker compose up -d --wait db, then start each process from this project root in its own terminal.

```sh
.venv/bin/uvicorn backend.api:app --host 127.0.0.1 --port 8192
```

```sh
npm run dev -- --host 127.0.0.1 --strictPort
```

Open http://127.0.0.1:5191/ or http://127.0.0.1:8192/docs. For a new setup run npm ci, follow backend/README.md and provide local boundary files first. Use npm run build and npx vite preview for a local production preview. Any future hosting must route /api to FastAPI.

Run node integration.mjs with both services up. The test uses Chrome (override CHROME_PATH) and the December 2026 data. Set MANDILENS_URL for another preview URL. node check.mjs captures desktop and mobile screenshots. node smoke.mjs exercises playback.

## Archive

The installed ~/Library/LaunchAgents/local.mandilens.archive.plist runs ~/mandilens-archive/daily.sh at 22:45 local time. It calls archive.py beside it. Check daily.stdout, daily.stderr and snapshots/ there. Keep DATA_GOV_IN_API_KEY in the login environment. After a new login restore it from a configured terminal with
`launchctl setenv DATA_GOV_IN_API_KEY "$DATA_GOV_IN_API_KEY"`.
The manual LaunchAgent test created 20261226T181509185957.json.gz. Scheduled execution across login and sleep remains unverified.

## Probe retirement

No active project or archive dependency requires the original probe. The research copy is under ~/mandilens-archive/research. Keep that directory for reproduction.

- export.py uses research/deps, soi.jsonl, dist.jsonl, crop and fix page archives and the pinned 20261226T174608451950.json.gz in ~/mandilens-archive/snapshots. No PROBE variable required. Run from this project with /usr/bin/python3. Those legacy exports are used for parity checks only. New captures need a successful backend import before appearing in the connected UI.
- The original scheduled-snapshots shortcut points out to Application Support/MandiLens/snapshots, now a compatibility link to the live archive. Use the new archive directly. The old snapshots/ in the probe is a standalone first capture. Delete neither the shortcut contents nor its target when retiring the probe.
- Legacy local-only scripts in research/ use their working directory. Run there for history, extra, onion, rice, reconcile, coverage, geo, match, review, probe, report, check and pg-test/size.mjs. They use local data files, dependencies and docs. Legacy daily.sh, archive.py, plist, notes and scheduler instructions in the research copy are historical. Do not reinstall those.
- Old absolute links to the probe's reports, datasets and screenshots need the research/ prefix instead. Historical links to the original home-directory UI need this new directory. No probe references were found in the active user LaunchAgents, crontab or shell .zshrc. Personal bookmarks and arbitrary external scripts were not exhaustively audited.
