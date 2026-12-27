<div align="center">

# MandiLens

**Explore wholesale crop prices across India, from a national map down to an individual market.**

[**Open the live atlas ↗**](https://mandilens-six.vercel.app/) · [Try the API](https://mandilens-api.onrender.com/docs) · [How prices work](#how-to-read-a-price) · [Run locally](#run-locally)

</div>

[![MandiLens showing tomato prices across India, a price timeline and state rankings](docs/screenshots/atlas.png)](https://mandilens-six.vercel.app/?crop=Tomato&day=2026-12-26)

A **mandi** is a wholesale market where agricultural produce is bought and sold. MandiLens brings together government reports for **tomato, onion, wheat and rice** so you can see where prices differ, how they change over time and how many markets reported.

> **No sign-up required.** The free API server sleeps between visits. If you see “Waking the server…”, give it about a minute.

## Take a one-minute tour

1. [Open the tomato map for 26 December 2026](https://mandilens-six.vercel.app/?crop=Tomato&day=2026-12-26). Hover over a state to see its median price, change and reporting count.
2. Select **Karnataka** on the map or in the state menu. The map switches to districts and the chart and rankings update together.
3. Open **Mandis** and expand a market to inspect the reported variety, grade and price range.
4. Choose **Compare** to put Karnataka beside India. Check the reporting counts before interpreting the price gap.
5. Press **Play** to move through the dates. Use **Copy link** to send someone the same view.

## Explore the atlas

<table>
<tr>
<td width="69%" valign="top">
<a href="https://mandilens-six.vercel.app/?crop=Tomato&amp;day=2026-12-26&amp;region=39"><img src="docs/screenshots/districts.png" alt="District map of Uttar Pradesh with tomato prices and district rankings"></a>
<strong>District view</strong><br>
Select a district to see the markets behind its price. Grey areas have no mapped price for the selection. They never count as zero.
<br><br>
<strong>History and filters</strong><br>
Switch between 14 days, 30 days, 90 days and one year. Choose a variety and grade for a closer comparison. The <strong>Pooled</strong> label tells you when the view combines multiple categories.
</td>
<td width="31%" valign="top">
<img src="docs/screenshots/mobile.png" alt="Mobile price atlas with crop buttons, colour legend and date controls">
<strong>On your phone</strong><br>
Use <strong>Near me</strong> or pick a district manually. The app never invents a market location or distance.
</td>
</tr>
</table>

## How to read a price

[![Karnataka and India tomato medians compared side by side, with reporting counts and coverage labels](docs/screenshots/compare.png)](https://mandilens-six.vercel.app/?crop=Tomato&day=2026-12-26&region=20&left=20&compare=0)

On **26 December 2026**, the tomato median was **₹2,625 per quintal** in Karnataka and **₹1,800** across India. The ₹825 gap needs context. Only **two mandis** contributed to Karnataka's figure, compared with **525** nationwide. A different mix of reporting markets, varieties or grades can change the result.

- **One quintal** is 100 kg. These are wholesale prices.
- **Modal price** is the most commonly reported trading price for a market's crop, variety and grade.
- **Regional median** is the middle price after giving each reporting mandi one vote. First, MandiLens takes the median of matching modal prices inside each mandi. Then it takes the median across mandis. A market reporting ten varieties has the same weight as one reporting a single variety.
- **Coverage** describes the number of reporting mandis. One or two is limited, three or four is moderate, and five or more is normal. A missing prior day leaves the change unavailable.

The screenshots show a historical reporting date. **Last updated** shows when an import last changed prices. [Check the latest available dates](https://mandilens-six.vercel.app/api/v1/data-status).

## How it works

```mermaid
flowchart LR
    A["AGMARKNET reports"] --> B["Daily GitHub Actions job"]
    B --> C["Private snapshot archive"]
    C --> D["Python validation and import"]
    D --> E["Neon PostgreSQL + PostGIS"]
    E --> F["FastAPI on Render"]
    F --> G["React atlas on Vercel"]
```

The daily job saves the original response before importing it. A retry checks which files have already been processed and revisits only affected dates. Invalid records keep a reason for review. If valid reports agree on the modal price but disagree on a minimum or maximum, the disputed value stays blank.

| If you want to understand… | Start here |
| --- | --- |
| How the map, filters and URL stay in sync | [React and TypeScript](main.tsx) · [API client](client.ts) |
| How the timeline is drawn | [ECharts trend component](Trend.tsx) |
| How the API calculates rankings and medians | [FastAPI and SQL queries](backend/analytics.py) |
| How repeated reports are handled | [Python importer](backend/importer.py) · [Import tests](backend/test_import.py) |
| How daily updates and 24-month retention work | [Workflow template](ops/archive/daily.yml) · [Operations guide](docs/operations.md) |

## Try the API

Open [the three highest reported state medians for tomato](https://mandilens-six.vercel.app/api/v1/rankings?crop=Tomato&limit=3) in your browser, or run this in a terminal.

```bash
curl 'https://mandilens-six.vercel.app/api/v1/rankings?crop=Tomato&limit=3'
```

Change `Tomato` to `Onion`, `Wheat` or `Rice`. Look for `median`, `market_count` and `coverage` in each result. [Interactive API docs](https://mandilens-api.onrender.com/docs) let you try the other endpoints without writing code.

## Run locally

**For a first look, use the [live demo](https://mandilens-six.vercel.app/).** The public repository contains the source code. The historical capture archive and the two boundary files are distributed separately. A fresh clone alone cannot reproduce the populated map.

<details>
<summary><strong>Start the API and explore its documentation from a fresh clone</strong></summary>

On macOS or Linux, install Git, Python 3.12, OpenSSL and Docker with Compose. Start Docker, then run the following in a terminal.

```bash
git clone https://github.com/SHRESTHSHARMA10/MandiLens.git
cd MandiLens
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
test -e .env || (umask 077 && echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" > .env)
docker compose up -d --wait db
.venv/bin/alembic upgrade head
.venv/bin/uvicorn backend.api:app --host 127.0.0.1 --port 8192
```

Visit [local API docs](http://127.0.0.1:8192/docs) or [check database readiness](http://127.0.0.1:8192/health/ready). Price queries need an import. Press Ctrl+C to stop the API.

</details>

<details>
<summary><strong>Run the full stack with the required data files</strong></summary>

Complete the API setup above. Install Node.js 22.12+ or 24 and npm. Place the approved geometry files in `public/soi.json` and `public/dist.json`. The importer expects the historical pages and daily ledger in `~/mandilens-archive/research/` and compressed captures in `~/mandilens-archive/snapshots/`.

```bash
npm ci
.venv/bin/python -m backend.importer
npm start
```

Open [the local atlas](http://127.0.0.1:5191/). For later sessions, run `npm start` from the project root. See [local paths](PATHS.md) and [backend setup](backend/README.md) for details.

</details>

## Data and credits

**Market prices** come from the Directorate of Marketing and Inspection's AGMARKNET reports on data.gov.in, using the [variety-wise](https://www.data.gov.in/resource/variety-wise-daily-market-prices-data-commodity) and [current daily price](https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi) resources.

**Map source** — Survey of India, Government of India. State and district files via [DataMeet and ramSeraph](https://github.com/ramSeraph/indian_admin_boundaries). See the [boundary review](docs/operations.md#boundary-review) for simplification and display limitations.
