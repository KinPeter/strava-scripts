import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { toStravaGpx } from "./to-strava-gpx.js";
import { fitToGpx } from "./fit-to-gpx.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const JSON_PATH = join(__dirname, "..", "temp", "activities.json");
const ACTIVITIES_DIR = join(__dirname, "..", "temp");
const GPX_OUT_DIR = join(__dirname, "..", "temp", "gpx");

/**
 * Parse a date string (e.g. "Jun 4, 2026, 3:06:41 PM") into YYYY-MM-DD.
 * @param {string} dateStr
 * @returns {string}
 */
function formatDate(dateStr) {
  const d = new Date(dateStr);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Replace characters that are invalid in filenames with underscores.
 * @param {string} name
 * @returns {string}
 */
function sanitize(name) {
  return name
    .replace(/[/\\?%*:|"<>]/g, "_") // replace unsafe filesystem chars with underscore
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/gu, "") // strip emojis (including flags)
    .replace(/\u200D/g, "") // strip zero-width joiner
    .replace(/\uFE0F/g, "") // strip variation selector-16
    .replace(/\u20E3/g, "") // strip combining enclosing keycap
    .replace(/\s+/g, "_") // collapse whitespace to single underscore
    .replace(/_+/g, "_") // collapse multiple underscores
    .replace(/^_|_$/g, ""); // trim leading/trailing underscores
}

/**
 * Step 2
 * Collect the filtered activity files into temp/gpx/ with the naming
 * convention {YYYY-MM-DD}_{type}_{name}_{id}.gpx.
 *
 * Handles:
 *   1. .gpx         – transform to Strava format, write
 *   2. .gpx.gz      – gunzip, transform to Strava format, write
 *   3. .fit.gz      – gunzip, decode FIT, convert to Strava GPX, write
 *   4. other        – skipped (unknown format)
 */
export async function collectGpx() {
  console.log("Collecting GPX files...");
  // Remove the output directory if it exists, then recreate it fresh
  if (existsSync(GPX_OUT_DIR)) {
    rmSync(GPX_OUT_DIR, { recursive: true, force: true });
  }
  mkdirSync(GPX_OUT_DIR, { recursive: true });

  const activities = JSON.parse(readFileSync(JSON_PATH, "utf-8"));

  let copied = 0;
  let skipped = 0;

  for (const activity of activities) {
    const { activityId, date, name, type, filename } = activity;
    const datePrefix = formatDate(date);
    const safeName = sanitize(name);
    const destName = `${datePrefix}_${type}_${safeName}_${activityId}.gpx`;
    const destPath = join(GPX_OUT_DIR, destName);
    const srcPath = join(ACTIVITIES_DIR, filename);

    if (filename.endsWith(".gpx")) {
      // Scenario 1: plain .gpx – read, transform to Strava format, write
      const raw = readFileSync(srcPath, "utf-8");
      try {
        const gpx = toStravaGpx(raw, type, name);
        writeFileSync(destPath, gpx);
        copied++;
      } catch (err) {
        if (err.message.startsWith("ValidationError:")) {
          console.log(`  Skipping ${filename}: ${err.message}`);
          skipped++;
        } else {
          throw err;
        }
      }
    } else if (filename.endsWith(".gpx.gz")) {
      // Scenario 2: decompress, transform to Strava format, write
      const compressed = readFileSync(srcPath);
      const raw = gunzipSync(compressed).toString("utf-8");
      try {
        const gpx = toStravaGpx(raw, type, name);
        writeFileSync(destPath, gpx);
        copied++;
      } catch (err) {
        if (err.message.startsWith("ValidationError:")) {
          console.log(`  Skipping ${filename}: ${err.message}`);
          skipped++;
        } else {
          throw err;
        }
      }
    } else if (filename.endsWith(".fit.gz")) {
      // Scenario 3: decompress, decode FIT, convert to Strava GPX, write
      const compressed = readFileSync(srcPath);
      const fitBuffer = gunzipSync(compressed);
      try {
        const rawGpx = await fitToGpx(fitBuffer, type, name);
        const gpx = toStravaGpx(rawGpx, type, name);
        writeFileSync(destPath, gpx);
        copied++;
      } catch (err) {
        if (err.message.startsWith("ValidationError:")) {
          console.log(`  Skipping ${filename}: ${err.message}`);
          skipped++;
        } else {
          throw err;
        }
      }
    } else {
      // Unknown extension
      skipped++;
    }
  }

  console.log(`Copied ${copied} activity files to ${GPX_OUT_DIR}`);
  if (skipped > 0) {
    console.log(`Skipped ${skipped} activities (unsupported format)`);
  }
}
