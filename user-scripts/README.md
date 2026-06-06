# user-scripts — Tampermonkey Scripts

Two [Tampermonkey](https://www.tampermonkey.net/) scripts that run directly in the browser on strava.com. They scan for your activities, download the GPX data, and sync it to the PK-Central API — without any local Node.js server or file management.

## Scripts

### 1. `strava-feed-parse.js` — Dashboard Feed Sync

**Runs on:** `https://www.strava.com/dashboard*`

This script runs automatically when you visit the Strava dashboard. It:

1. Waits for the feed to load
2. Scans all feed entries for activities owned by "Peter Kin"
3. Checks with the PK-Central API which activities are already synced
4. For each unsynced activity:
   - Downloads the GPX from Strava (`/activities/{id}/export_gpx`)
   - Uploads it to the PK-Central API
   - Saves a local copy to your PC (triggers a browser download)

The script runs immediately on page load — no button to press.

### 2. `strava-my-activities-parse.js` — Training Log Sync

**Runs on:** `https://www.strava.com/athlete/training*`

This script adds a **"🔄 Sync Activities"** button (fixed to the bottom-right corner of the page) to the training log page. Clicking it triggers the same sync flow as above.

Useful when you want to sync activities on-demand from the full training log rather than the dashboard feed.

## Prerequisites

- A browser with the [Tampermonkey](https://www.tampermonkey.net/) extension installed
- A Strava account (logged in to strava.com)
- A PK-Central API instance to receive the data

## Installation

### 1. Install Tampermonkey

- [Chrome](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo)
- [Firefox](https://addons.mozilla.org/en-US/firefox/addon/tampermonkey/)
- [Edge](https://microsoftedge.microsoft.com/addons/detail/tampermonkey/iikmkjmpaadaobahmlepeloendndfphd)

### 2. Create a new script

1. Click the Tampermonkey icon in your browser toolbar → **Create a new script**
2. Replace the default template with the entire content of either script file
3. Update the configuration variables (see below)
4. Save (`Ctrl+S` / `Cmd+S`)

### 3. Configuration

Both scripts contain two variables near the top that you **must** set before they will work:

```javascript
const CENTRAL_API_URL = "<your-api-url>"; // e.g. "https://api.example.com"
const CENTRAL_API_KEY = "<your-api-key>"; // e.g. "pk_abc123..."
```

| Variable          | Description                                         |
| ----------------- | --------------------------------------------------- |
| `CENTRAL_API_URL` | Base URL of your PK-Central API (no trailing slash) |
| `CENTRAL_API_KEY` | API key for authentication                          |

**Important:** The `@connect` metadata block at the top of the script must also list your API domain so Tampermonkey allows the cross-origin requests:

```tampermonkey
// @connect      api.your-domain.com
// @connect      localhost
```

Replace `api.your-domain.com` with your actual API hostname. `localhost` is pre-configured for local development.

## How It Works

### Activity Discovery

- **Feed script:** looks for `div[data-testid="web-feed-entry"]` elements where the owner name is "Peter Kin", then extracts activity IDs from the activity name links
- **Training log script:** looks for `tr.training-activity-row` elements and extracts activity IDs from the name column links

### Sync Flow

For each unsynced activity ID:

1. **Download GPX** — fetches `https://www.strava.com/activities/{id}/export_gpx`
2. **Parse metadata** — extracts `<name>`, `<type>`, and `<time>` from the GPX
3. **Upload to API** — sends the GPX via `multipart/form-data` POST to `{CENTRAL_API_URL}/activities/upload` with the Strava ID as `source_id`
4. **Save locally** — triggers a browser file download with the filename `{YYYY-MM-DD}_{type}_{name}_{id}.gpx`

### Sync Status Tracking

Before uploading, the script calls `{CENTRAL_API_URL}/activities/verify-sync` with an array of activity IDs. The API returns only the unsynced IDs, so previously synced activities are skipped automatically.

### Visual Feedback

Both scripts display colored toast notifications in the bottom-left corner of the page:

- **Blue** — informational messages (progress updates)
- **Red** — error messages (failed downloads, upload errors)

## Development Notes

- Uses `GM.xmlHttpRequest` for cross-origin API calls (required by Tampermonkey's security model)
- The "Save to PC" feature uses a Blob + temporary anchor element to trigger a download (avoids `GM.download` whitelist issues)
- A 300–500ms delay between activities prevents rate-limiting
- 10-second timeout for DOM element polling
