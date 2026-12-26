# MandiLens local paths

Use this directory beside mandilens-probe for all project milestones on main. Run npm run dev -- --host 127.0.0.1 --port 5191 for check.mjs and smoke.mjs. The UI uses public/ only. Build with npm run build.

## Archive

The installed ~/Library/LaunchAgents/local.mandilens.archive.plist runs ~/mandilens-archive/daily.sh at 22:45 local time. It calls archive.py beside it. Check daily.stdout, daily.stderr and snapshots/ there. Keep DATA_GOV_IN_API_KEY in the login environment. After a new login restore it from a configured terminal with
`launchctl setenv DATA_GOV_IN_API_KEY "$DATA_GOV_IN_API_KEY"`.
The manual LaunchAgent test created 20261226T181509185957.json.gz. Scheduled execution across login and sleep remains unverified.

## Probe retirement

No active project or archive dependency requires the original probe. The research copy is under ~/mandilens-archive/research. Keep that directory for reproduction.

- export.py uses research/deps, soi.jsonl, dist.jsonl, crop and fix page archives and the pinned 20261226T174608451950.json.gz in ~/mandilens-archive/snapshots. No PROBE variable required. Run from this project with /usr/bin/python3. A fresh daily capture does not automatically update the 14-day UI.
- The original scheduled-snapshots shortcut points out to Application Support/MandiLens/snapshots, now a compatibility link to the live archive. Use the new archive directly. The old snapshots/ in the probe is a standalone first capture. Delete neither the shortcut contents nor its target when retiring the probe.
- Legacy local-only scripts in research/ use their working directory. Run there for history, extra, onion, rice, reconcile, coverage, geo, match, review, probe, report, check and pg-test/size.mjs. They use local data files, dependencies and docs. Legacy daily.sh, archive.py, plist, notes and scheduler instructions in the research copy are historical. Do not reinstall those.
- Old absolute links to the probe's reports, datasets and screenshots need the research/ prefix instead. Historical links to the original home-directory UI need this new directory. No probe references were found in the active user LaunchAgents, crontab or shell .zshrc. Personal bookmarks and arbitrary external scripts were not exhaustively audited.
