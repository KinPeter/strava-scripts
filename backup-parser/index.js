import { parseCsv } from "./parse-csv.js";
import { collectGpx } from "./collect-gpx.js";
import { distributeGpx } from "./distribute-gpx.js";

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
