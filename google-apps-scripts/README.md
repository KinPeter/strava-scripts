# google-apps-scripts — Google Apps Script Web Apps

Two [Google Apps Script](https://script.google.com/) web apps deployed to provide API endpoints accessible from external scripts (Tampermonkey, curl, etc.). Both validate requests with an API key passed as a query parameter.

## Scripts

### 1. `gpx-upload.js` — GPX Upload to Drive

**Type:** `doPost()` web app  
**Purpose:** Receives GPX files from the Tampermonkey user scripts and saves them to a structured Google Drive folder.

#### How it works

1. Tampermonkey sends a `POST` with `filename` and `fileData` (base64-encoded GPX) as `application/x-www-form-urlencoded`
2. The script validates the API key from the query string
3. Decodes the base64 data into a file blob
4. Parses the filename (`YYYY-MM-DD_Type_Name_ID.gpx`) to extract the year and activity type
5. Organizes into Drive folders: `GPX/{year}/{type}/{filename}`
6. Detects duplicates (skips if a file with the same name already exists)

#### Type mapping

The script normalizes various activity type names into folder names:

| Raw type          | Folder name       |
| ----------------- | ----------------- |
| `walk`, `hike`    | `Walking`         |
| `boat`, `sail`    | `Boating`         |
| `cycle`, `ride`   | `Cycling`         |
| _(anything else)_ | Capitalized as-is |

#### Example request

```bash
curl -X POST \
  "https://script.google.com/macros/s/.../exec?apiKey=YOUR_KEY" \
  -d "filename=2026-06-07_Walk_Afternoon_Walk_1234567890.gpx" \
  -d "fileData=base64encodedgpxcontent"
```

#### Response

```json
{
  "uploaded": "2026-06-07_Walk_Afternoon_Walk_1234567890.gpx",
  "year": "2026",
  "type": "Walking",
  "folderPath": "GPX/2026/Walking"
}
```

On duplicate: returns `{ "status": "duplicate", "message": "File already exists, not saved", ... }`.

### 2. `steps-sync.js` — Samsung Health Steps Sync

**Type:** `doGet()` web app  
**Purpose:** Reads Samsung Health step-count CSV files stored in a specific Drive folder and returns aggregated daily step totals.

#### How it works

1. An external caller (cron job, script) sends a `GET` with optional `from` and `to` date parameters
2. The script validates the API key
3. Scans a designated Drive folder for files matching `Steps YYYY.MM.DD Samsung Health.csv`
4. Filters by the requested date range
5. Parses each CSV (skipping headers), sums the steps column
6. Returns a sorted JSON array of daily step totals

#### Example request

```bash
curl "https://script.google.com/macros/s/.../exec?apiKey=YOUR_KEY&from=2026-01-01&to=2026-01-31"
```

#### Response

```json
[
  { "date": "2026-01-01", "steps": 8432 },
  { "date": "2026-01-02", "steps": 12051 }
]
```

If `from` is omitted, results start from the earliest available file. If `to` is omitted, results go up to today.

#### CSV format expected

The script expects files named `Steps YYYY.MM.DD Samsung Health.csv` with a structure like:

```
Date,Time,Steps (count)
2026.01.01,08:00:00,500
2026.01.01,12:00:00,1200
...
```

## Deployment

Each script is deployed independently as a Google Apps Script web app.

### Step-by-step

1. Go to [script.google.com](https://script.google.com/) and create a new project
2. Paste the script contents into `Code.gs`
3. Update the constants at the top:
   - `API_KEY` — a secret key that callers must provide
   - `GPX_ROOT_FOLDER_ID` / `HEALTH_SYNC_DRIVE_FOLDER_ID` — the Drive folder ID (right-click → Get link → copy the ID from the URL)
4. Click **Deploy > New deployment**
5. Choose **Web app**
6. Set:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone` (or `Anyone with link`)
7. Deploy and copy the web app URL

### Important notes

- The **50 MB** request size limit applies — GPX files up to ~15 MB (base64: ~20 MB) are safe
- GAS web apps execute a redirect cycle on first request — `GM.xmlHttpRequest` (used by Tampermonkey) handles this transparently; standalone scripts may need a warm-up GET first
- The `/* global */` comment at the top is for IDE linting and can be removed after pasting into the GAS editor

## Development Notes

- Both scripts use `ContentService` to return JSON responses
- Logging is done via `Logger.log()` — view logs in the GAS editor under **Executions**
- No external dependencies or Node.js required — pure GAS JavaScript
