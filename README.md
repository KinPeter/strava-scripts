# strava-scripts

A collection of scripts for working with Strava activity data — parsing Strava bulk exports, converting GPX/FIT files to a standardized format, organizing them by category, and syncing activities to a custom API.

## Project Structure

```
├── backup-parser/      # Node.js scripts to parse a Strava data export
│   ├── index.js        # Orchestrates the full pipeline (4 steps)
│   ├── parse-csv.js    # Step 1 — parse activities.csv & filter
│   ├── collect-gpx.js  # Step 2 — collect & convert GPX/FIT files
│   ├── distribute-gpx.js # Step 3 — organize by year & category
│   ├── upload-gpx.js   # Step 4 — upload to PK-Central API
│   ├── to-strava-gpx.js # Samsung Health GPX → Strava GPX converter
│   ├── fit-to-gpx.js   # FIT → Strava GPX converter
│   └── prompt.js       # Terminal prompt helpers
│
├── user-scripts/       # Tampermonkey scripts for browser-based syncing
│   ├── strava-feed-parse.js         # Syncs from the Strava dashboard feed
│   └── strava-my-activities-parse.js # Syncs from the training log page
│
├── google-apps-scripts/ # Google Apps Script web apps deployed to script.google.com
│   ├── gpx-upload.js    # Receives GPX files & saves to Drive
│   └── steps-sync.js    # Aggregates Samsung Health step data from Drive CSVs
│
├── output/             # Organized GPX output (grouped by year / category)
├── temp/               # Working directory for intermediate files
├── .env                # API configuration (CENTRAL_API_URL, CENTRAL_API_KEY)
└── package.json        # Project dependencies & npm scripts
```

## Modules

### `backup-parser/`

A 4-step Node.js pipeline that processes a [Strava bulk export](https://www.strava.com/account/download) ZIP:

1. **Parse CSV** — reads `activities.csv`, filters to relevant activity types (Walk, Ride, Sail) and date range
2. **Collect GPX** — finds matching activity files (`.gpx`, `.gpx.gz`, `.fit.gz`), converts them to a normalized Strava GPX format
3. **Distribute** — copies the collected GPX files into `output/{year}/{Category}/`
4. **Upload** — sends all GPX files to the PK-Central API (with conflict detection)

See [backup-parser/README.md](./backup-parser/README.md) for detailed setup and usage instructions.

### `user-scripts/`

Two [Tampermonkey](https://www.tampermonkey.net/) scripts that run in the browser on strava.com:

- **Strava Feed Parse** — automatically scans the dashboard feed for new activities by "Peter Kin" and syncs them to the PK-Central API
- **Strava My Activities Parse** — adds a "Sync Activities" button to the training log page for on-demand syncing

Both scripts download GPX data from Strava, upload it to the PK-Central API, save a local copy to the user's machine, **and upload a copy to a Google Drive folder** via the GPX Upload GAS web app.

See [user-scripts/README.md](./user-scripts/README.md) for detailed setup and usage instructions.

### `google-apps-scripts/`

Two [Google Apps Script](https://script.google.com/) web apps deployed to provide serverless API endpoints:

- **GPX Upload** — receives base64-encoded GPX files via POST and saves them to a structured Drive folder (`GPX/{year}/{type}/`) with duplicate detection
- **Steps Sync** — reads Samsung Health step CSV files from Drive and returns aggregated daily step totals via GET, with optional date range filtering

These web apps are called by the Tampermonkey user scripts (GPX upload) and by external automation (steps sync). See [google-apps-scripts/README.md](./google-apps-scripts/README.md) for deployment and usage instructions.

## Requirements

- Node.js 18+ (for the `backup-parser` module)
- npm dependencies (see `package.json`)
- A Strava account with [exported data](https://www.strava.com/account/download)

## Quick Start

```bash
# Install dependencies
npm install

# Run the full backup parsing pipeline
npm run parse
```

## Development

```bash
npm run lint        # Check code style
npm run lint:fix    # Auto-fix lint issues
npm run format      # Check formatting
npm run format:fix  # Auto-format code
```
