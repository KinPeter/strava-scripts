/**
 * Distribute GPX files from temp/gpx/ into output/ organized by year and
 * activity category.
 *
 * Output structure:
 *   output/
 *     2024/
 *       Walking/
 *       Cycling/
 *       Boating/
 *     2025/
 *       ...
 */

import { readdirSync, copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

const GPX_SRC_DIR = join(__dirname, "..", "temp", "gpx");
const OUTPUT_DIR = join(__dirname, "..", "output");

// ---------------------------------------------------------------------------
// Category classification
// ---------------------------------------------------------------------------

/**
 * Category definitions. Each entry has a display name (folder name) and an
 * array of patterns to match against the type portion of the filename.
 * Matching is case-insensitive.
 */
const CATEGORIES = [
  {
    folder: "Walking",
    patterns: ["walk", "walking", "hike", "hiking"],
  },
  {
    folder: "Cycling",
    patterns: ["ride", "riding", "bike", "biking", "cycle", "cycling", "mountain_biking"],
  },
  {
    folder: "Boating",
    patterns: ["sail", "sailing", "boat", "boating", "boat_ride"],
  },
];

/**
 * Classify a filename into a category folder name.
 * Falls back to the raw type if no category matches.
 *
 * @param {string} filename - e.g. "2024-12-01_Walk_Evening_Walk_13026090958.gpx"
 * @returns {string} Category folder name, e.g. "Walking"
 */
function classify(filename) {
  // Extract the type: second underscore-delimited segment
  const type = filename.split("_")[1];
  if (!type) return "Other";

  const lower = type.toLowerCase();

  for (const cat of CATEGORIES) {
    if (cat.patterns.some((p) => lower === p || lower.startsWith(p))) {
      return cat.folder;
    }
  }

  // If nothing matched, use the raw type as folder name
  return type;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

/**
 * Step 3
 * Distribute all GPX files from temp/gpx/ into output/ organized by
 * year and activity category.
 */
export function distributeGpx() {
  console.log("Distributing files for output...");
  if (!existsSync(GPX_SRC_DIR)) {
    console.log(`Source directory not found: ${GPX_SRC_DIR}`);
    return;
  }

  // Remove the output directory if it exists, then recreate it fresh
  if (existsSync(OUTPUT_DIR)) {
    rmSync(OUTPUT_DIR, { recursive: true, force: true });
  }

  const files = readdirSync(GPX_SRC_DIR).filter((f) => f.endsWith(".gpx"));

  let copied = 0;
  const stats = {};

  for (const file of files) {
    // Extract year
    const year = file.slice(0, 4);
    const category = classify(file);

    // Build destination path
    const destDir = join(OUTPUT_DIR, year, category);
    mkdirSync(destDir, { recursive: true });

    const srcPath = join(GPX_SRC_DIR, file);
    const destPath = join(destDir, file);
    copyFileSync(srcPath, destPath);
    copied++;

    // Track stats
    const key = `${year}/${category}`;
    stats[key] = (stats[key] || 0) + 1;
  }

  console.log(`Copied ${copied} GPX files to ${OUTPUT_DIR}`);
  console.log("\nDistribution:");
  for (const [key, count] of Object.entries(stats).sort()) {
    console.log(`  ${key}: ${count}`);
  }
}
