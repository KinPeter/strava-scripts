# backup-parser

A 4-step Node.js pipeline that processes a [Strava bulk export](https://www.strava.com/account/download) ZIP — parsing activity metadata, converting GPX/FIT files to a normalized Strava GPX format, organizing them by year and category, and optionally uploading to a central API.

## How It Works

The pipeline is orchestrated by [`index.js`](./index.js) and runs in 4 sequential steps:

### Step 1 — Parse CSV (`parse-csv.js`)

Reads `temp/activities.csv` (from the Strava export) and filters activities based on:

- **Activity type** — only `Walk`, `Ride`, and `Sail` are kept
- **Indoor activities** — excluded (detected by "indoor" in the name)
- **Date range** — filtered via the `startDate` option (default: `2020-01-01`)
- **File format** — only `.fit`, `.gpx`, `.fit.gz`, `.gpx.gz` files are kept
- **Missing files** — activities without a filename are skipped

Output: `temp/activities.json`

### Step 2 — Collect GPX (`collect-gpx.js`)

For each activity in the JSON file, finds the corresponding file in `temp/activities/` and converts it to a standardized Strava GPX format. Handles three file types:

| Source format | Processing                                                                         |
| ------------- | ---------------------------------------------------------------------------------- |
| `.gpx`        | Transforms Samsung Health GPX → Strava GPX via `to-strava-gpx.js`                  |
| `.gpx.gz`     | Decompresses, then transforms Samsung Health GPX → Strava GPX                      |
| `.fit.gz`     | Decompresses, decodes FIT binary via `fit-to-gpx.js`, then transforms → Strava GPX |

Filenames follow the convention: `{YYYY-MM-DD}_{Type}_{Name}_{ActivityId}.gpx`

Output: `temp/gpx/`

### Step 3 — Distribute GPX (`distribute-gpx.js`)

Copies the collected GPX files into an organized directory structure, classified by **year** and **category**:

```
output/
├── 2024/
│   ├── Walking/
│   ├── Cycling/
│   └── Boating/
├── 2025/
│   ├── Walking/
│   ├── Cycling/
│   └── Boating/
└── ...
```

Category classification (case-insensitive):

- **Walking** — walk, walking, hike, hiking
- **Cycling** — ride, riding, bike, biking, cycling, mountain_biking, etc.
- **Boating** — sail, sailing, boat, boating, boat_ride
- **Other** — falls back to the raw activity type

### Step 4 — Upload GPX (`upload-gpx.js`)

Scans the entire `output/` tree for `.gpx` files and uploads each one to the PK-Central API via `POST {apiUrl}/central/v2/activities/upload`.

- Extracts the Strava activity ID from the filename (last underscore segment) and sends it as `source_id`
- Skips files that already exist on the server (HTTP 409 conflict)
- Reports uploaded, skipped, and errored counts

A confirmation prompt (`y/n`) is shown before uploading begins.

## Prerequisites

- **Node.js 18+** (uses native `fetch`, ES modules)
- A **Strava data export ZIP** extracted into `temp/`:
  - `temp/activities.csv` — the activity metadata
  - `temp/activities/` — the individual activity files (`.gpx`, `.gpx.gz`, `.fit.gz`)

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure `.env`

Create a `.env` file in the project root (it is git-ignored) with the following:

```env
CENTRAL_API_URL=https://your-api.example.com
CENTRAL_API_KEY=your-api-key-here
```

| Variable          | Required         | Description                    |
| ----------------- | ---------------- | ------------------------------ |
| `CENTRAL_API_URL` | Yes (for Step 4) | Base URL of the PK-Central API |
| `CENTRAL_API_KEY` | Yes (for Step 4) | API key for authentication     |

> **Note:** Steps 1–3 do not require the `.env` file. Step 4 (upload) will exit with an error if the variables are missing.

### 3. Prepare the Strava export

1. Request your data export from [Strava Account Settings](https://www.strava.com/account/download)
2. Download the ZIP when it's ready
3. Extract the ZIP into `temp/` so you have:
   ```
   temp/
   ├── activities.csv
   └── activities/
       ├── 13018157064.gpx
       ├── 13026090958.gpx.gz
       └── ...
   ```

## Usage

Run the full pipeline:

```bash
npm run parse
```

This executes `node backup-parser/index.js`.

To run only specific steps, you can comment out the relevant sections in `index.js` or create separate scripts.

## File-by-File Reference

| File                | Purpose                                                                               |
| ------------------- | ------------------------------------------------------------------------------------- |
| `index.js`          | Orchestrator — runs all 4 steps in sequence                                           |
| `parse-csv.js`      | Parses `activities.csv`, filters, writes JSON                                         |
| `collect-gpx.js`    | Finds activity files, converts to Strava GPX                                          |
| `distribute-gpx.js` | Organizes GPX files by year and category                                              |
| `upload-gpx.js`     | Uploads GPX files to PK-Central API                                                   |
| `to-strava-gpx.js`  | Transforms Samsung Health GPX → Strava GPX format; validates & normalizes GPX content |
| `fit-to-gpx.js`     | Decodes binary FIT files and converts to GPX                                          |
| `prompt.js`         | `askYesNo()` / `askReadyToUpload()` terminal prompt helpers                           |

## Details

### GPX Conversion

The `to-strava-gpx.js` module handles two scenarios:

1. **Already in Strava GPX format** — validates that `<name>` and `<type>` are present, normalizes cycling subtypes (e.g. `mountain_biking` → `cycling`), and returns the content unchanged.
2. **Samsung Health GPX format** — extracts trackpoints, adds proper `<name>` and `<type>` tags from the CSV metadata, rebuilds the file with Strava-compatible headers and Garmin extensions for heart rate / cadence data where present.

### FIT Decoding

The `fit-to-gpx.js` module uses the [`fit-file-parser`](https://www.npmjs.com/package/fit-file-parser) library to decode binary FIT files. It extracts:

- Trackpoint coordinates (lat/lon, elevation, time)
- Heart rate and cadence data (when available)
- Activity metadata timestamps

### Error Handling

- Validation errors (missing input, empty trackpoints, etc.) cause the offending file to be skipped with a descriptive message
- Upload conflicts (HTTP 409) are silently skipped
- Network or API errors during upload are reported per-file
