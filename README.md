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

Both scripts download GPX data from Strava, upload it to the PK-Central API, and save a local copy to the user's machine.

See [user-scripts/README.md](./user-scripts/README.md) for detailed setup and usage instructions.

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
