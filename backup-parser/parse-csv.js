import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

const CSV_PATH = join(__dirname, "..", "temp", "activities.csv");
const JSON_PATH = join(__dirname, "..", "temp", "activities.json");

const VALID_TYPES = new Set(["Walk", "Ride", "Sail"]);

/**
 * Split CSV content into logical lines, handling newlines inside quoted fields.
 * @param {string} content - Raw CSV content
 * @returns {string[]}
 */
function splitCSVLines(content) {
  const lines = [];
  let current = "";
  let inQuotes = false;

  for (const char of content) {
    if (char === '"') {
      inQuotes = !inQuotes;
      current += char;
    } else if (char === "\n" && !inQuotes) {
      lines.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  // Push the last line if there's no trailing newline
  if (current) {
    lines.push(current);
  }

  return lines;
}

/**
 * Parse a single CSV line into an array of fields, handling quoted values.
 * @param {string} line
 * @returns {string[]}
 */
function parseCSVLine(line) {
  const fields = [];
  let current = "";
  let inQuotes = false;

  for (const char of line) {
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      fields.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  fields.push(current);

  return fields;
}

/**
 * Parse the activities CSV, optionally filtering to only include activities
 * on or after the given start date.
 * @param {object} [options]
 * @param {string} [options.startDate] - Start date string in YYYY-MM-DD format
 */
export function parseCsv(options = {}) {
  console.log("Parsing activities.csv...");
  const { startDate } = options;

  // Parse the optional startDate filter
  const startDateObj = startDate ? new Date(startDate + "T00:00:00") : null;

  const csvContent = readFileSync(CSV_PATH, "utf-8");
  const lines = splitCSVLines(csvContent.trim());

  // Parse header row to locate column indices
  const headers = parseCSVLine(lines[0]);

  const colActivityId = headers.indexOf("Activity ID");
  const colDate = headers.indexOf("Activity Date");
  const colName = headers.indexOf("Activity Name");
  const colType = headers.indexOf("Activity Type");
  const colFilename = headers.indexOf("Filename");

  if ([colActivityId, colDate, colName, colType, colFilename].includes(-1)) {
    console.error("Error: Could not find all expected CSV columns.");
    process.exit(1);
  }

  const activities = [];

  for (let i = 1; i < lines.length; i++) {
    const row = parseCSVLine(lines[i]);
    const type = row[colType];
    const name = row[colName];
    const dateStr = row[colDate];

    // Filter by activity type
    if (!VALID_TYPES.has(type)) {
      continue;
    }

    // Exclude indoor activities
    if (name.toLowerCase().includes("indoor")) {
      continue;
    }

    // Filter by start date
    if (startDateObj) {
      const activityDate = new Date(dateStr);
      if (activityDate < startDateObj) {
        continue;
      }
    }

    // Filter out activities without a filename
    const filename = row[colFilename];
    if (!filename) {
      continue;
    }

    // Only allow certain file extensions
    const allowedExtensions = /\.(fit|gpx)(\.gz)?$/;
    if (!allowedExtensions.test(filename)) {
      continue;
    }

    activities.push({
      activityId: row[colActivityId],
      date: dateStr,
      name: name,
      type: type,
      filename,
    });
  }

  writeFileSync(JSON_PATH, JSON.stringify(activities, null, 2));
  console.log(`Written ${activities.length} activities to ${JSON_PATH}`);
}
