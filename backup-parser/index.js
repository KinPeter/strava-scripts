import { parseCsv } from "./parse-csv.js";
import { collectGpx } from "./collect-gpx.js";
import { distributeGpx } from "./distribute-gpx.js";
import { uploadGpx } from "./upload-gpx.js";
import { askReadyToUpload } from "./prompt.js";

/**
 * Step 1
 * Parse the activities.csv file, filter out unwanted activities.
 * Pass `{ startDate: "2023-01-01" }` to only include activities from that date.
 * Output: temp/activities.json
 */
parseCsv({ startDate: "2020-01-01" });

/**
 * Step 2
 * Collect the filtered activity files into temp/gpx/ with a standard
 * naming convention: {YYYY-MM-DD}_{type}_{name}_{id}.gpx
 */
await collectGpx();

/**
 * Step 3
 * Distribute the collected GPX files into output/ organized by year
 * and activity category (Walking / Cycling / Boating).
 */
distributeGpx();

/**
 * Step 4
 * Upload all GPX files from the output/ directory to the PK-Central API.
 * Uses the Strava activity ID from the filename as the source_id.
 */
await askReadyToUpload();
await uploadGpx();
