/**
 * Step 4
 * Upload all GPX files from the output/ directory to the PK-Central API.
 *
 * Reads configuration from .env (CENTRAL_API_URL, CENTRAL_API_KEY).
 * Uses the Strava activity ID embedded in the filename as the source_id.
 * Skips files that already exist on the server (HTTP 409).
 */

import { readFileSync, readdirSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import "dotenv/config";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = join(__dirname, "..", "output");

const API_URL = process.env.CENTRAL_API_URL;
const API_KEY = process.env.CENTRAL_API_KEY;

if (!API_URL) {
  console.error("Missing CENTRAL_API_URL in .env");
  process.exit(1);
}
if (!API_KEY) {
  console.error("Missing CENTRAL_API_KEY in .env");
  process.exit(1);
}

const UPLOAD_URL = `${API_URL.replace(/\/+$/, "")}/central/v2/activities/upload`;

/**
 * Recursively find all `.gpx` files under a directory.
 * @param {string} dir
 * @returns {string[]} Absolute paths to GPX files
 */
function findGpxFiles(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...findGpxFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith(".gpx")) {
      files.push(fullPath);
    }
  }
  return files;
}

/**
 * Extract the source_id (Strava activity ID) from a GPX filename.
 *
 * Filename format: {YYYY-MM-DD}_{type}_{name}_{activityId}.gpx
 * Example: 2024-12-01_Walk_Evening_Walk_13026090958.gpx → "13026090958"
 *
 * @param {string} filePath
 * @returns {string}
 */
function extractSourceId(filePath) {
  const name = basename(filePath);
  const withoutExt = name.slice(0, -4); // strip ".gpx"
  const segments = withoutExt.split("_");
  return segments[segments.length - 1];
}

/**
 * Upload a single GPX file to the API.
 * @param {string} filePath
 * @returns {Promise<{status: "uploaded"|"skipped"|"error", id?: string, detail?: string}>}
 */
async function uploadFile(filePath) {
  const sourceId = extractSourceId(filePath);
  const fileName = basename(filePath);

  try {
    const gpxContent = readFileSync(filePath);
    const blob = new Blob([gpxContent], { type: "application/gpx+xml" });
    const formData = new FormData();
    formData.append("gpx_file", blob, fileName);
    formData.append("source_id", sourceId);

    const response = await fetch(UPLOAD_URL, {
      method: "POST",
      headers: { "X-PK-Api-Key": API_KEY },
      body: formData,
    });

    if (response.status === 201) {
      const data = await response.json();
      return { status: "uploaded", id: data.id };
    }

    if (response.status === 409) {
      return { status: "skipped", detail: "Already uploaded (conflict)" };
    }

    const text = await response.text();
    return { status: "error", detail: `HTTP ${response.status}: ${text}` };
  } catch (err) {
    return { status: "error", detail: err.message };
  }
}

/**
 * Main entry point — upload all GPX files from the output directory.
 */
export async function uploadGpx() {
  console.log("Uploading GPX files to API...");
  console.log(`API URL: ${UPLOAD_URL}`);

  const files = findGpxFiles(OUTPUT_DIR);
  console.log(`Found ${files.length} GPX files to upload\n`);

  let uploaded = 0;
  let skipped = 0;
  let errors = 0;

  for (const filePath of files) {
    const fileName = basename(filePath);
    const result = await uploadFile(filePath);

    switch (result.status) {
      case "uploaded":
        console.log(`  ✓ ${fileName} → ${result.id}`);
        uploaded++;
        break;
      case "skipped":
        console.log(`  - ${fileName} (already uploaded)`);
        skipped++;
        break;
      case "error":
        console.error(`  ✗ ${fileName}: ${result.detail}`);
        errors++;
        break;
    }
  }

  console.log(`\nDone. Uploaded: ${uploaded}, Skipped: ${skipped}, Errors: ${errors}`);
}
