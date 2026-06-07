const API_KEY = "self api key";
const HEALTH_SYNC_DRIVE_FOLDER_ID = "Health Sync folder id on Drive";

/* Remove this line after pasted to GAS Code.gs: */
/* global DriveApp Logger ContentService */

function doGet(e) {
  const { apiKeyValid, fromDate, toDate } = parseQueryParams(e);

  if (!apiKeyValid) {
    return ContentService.createTextOutput(
      JSON.stringify({ error: "Invalid or missing apiKey" }),
    ).setMimeType(ContentService.MimeType.JSON);
  }

  // PHASE 1: Collect files
  const fileEntries = collectStepFiles(fromDate, toDate);

  // PHASE 2: Parse content + aggregate totals
  const result = aggregateSteps(fileEntries);

  Logger.log(`Result generated for ${result.length} days. Total steps: ${getTotalSteps(result)}`);

  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

// --- Helpers ---

/**
 * Parses query parameters from the doGet event object.
 * Converts `from` and `to` into YYYY.MM.DD format.
 * Ensures apiKey is present and valid.
 *
 * @param {Object} e - The event object passed to doGet.
 * @returns {{
 *   apiKeyValid: boolean,
 *   fromDate: (string|null),
 *   toDate: string
 * }}
 */
function parseQueryParams(e) {
  if (!e || !e.parameter) {
    return {
      apiKeyValid: false,
      fromDate: null,
      toDate: getTodayAsDotFormat(),
    };
  }

  const params = e.parameter;

  Logger.log(
    `Steps requested with params: "from": "${params.from ?? "-"}", "to": "${params.to ?? "-"}".`,
  );

  // Validate API key
  const apiKeyValid = params.apiKey === API_KEY;

  if (!apiKeyValid) {
    Logger.log(`Try with invalid api key: ${params.apiKey}.`);
  }

  // Convert URL-friendly dates (YYYY-MM-DD → YYYY.MM.DD)
  const fromDate = params.from ? params.from.replace(/-/g, ".") : null;
  const toDate = params.to ? params.to.replace(/-/g, ".") : getTodayAsDotFormat();

  return {
    apiKeyValid,
    fromDate,
    toDate,
  };
}

/**
 * Collects all Samsung Health step files within the given date range.
 * Returns an array of objects: { name, date, content }
 *
 * @param {string|null} fromDate - Lower bound in YYYY.MM.DD format (inclusive).
 * @param {string|null} toDate - Upper bound in YYYY.MM.DD format (inclusive).
 * @returns {Array<{name: string, date: string, content: string}>}
 */
function collectStepFiles(fromDate, toDate) {
  const folder = DriveApp.getFolderById(HEALTH_SYNC_DRIVE_FOLDER_ID);
  const files = folder.getFiles();

  const pattern = /^Steps (\d{4}\.\d{2}\.\d{2}) Samsung Health\.csv$/;

  const fileEntries = [];

  while (files.hasNext()) {
    const file = files.next();
    const name = file.getName();

    const match = name.match(pattern);
    if (!match) continue;

    const date = match[1]; // YYYY.MM.DD

    // Apply date filtering
    if (fromDate && date < fromDate) continue;
    if (toDate && date > toDate) continue;

    let content = "";
    try {
      content = file.getBlob().getDataAsString();
    } catch (err) {
      Logger.log("Error reading file " + name + ": " + err);
      // content stays empty → parser returns 0
    }

    fileEntries.push({ name, date, content });
  }

  Logger.log(`Found ${fileEntries.length} matching files.`);

  return fileEntries;
}

/**
 * Returns today's date in YYYY.MM.DD format.
 */
function getTodayAsDotFormat() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}.${mm}.${dd}`;
}

/**
 * Extracts the date (YYYY.MM.DD) from a Samsung Health steps filename.
 * Expected format:
 *   "Steps 2026.05.16 Samsung Health.csv"
 *
 * @param {string} name - The filename to extract the date from.
 * @returns {string|null} The extracted date string, or null if not matched.
 */
function extractDateFromFilename(name) {
  const match = name.match(/^Steps (\d{4}\.\d{2}\.\d{2}) Samsung Health\.csv$/);
  return match ? match[1] : null;
}

/**
 * Parses the content of a Samsung Health steps CSV file and returns
 * the total number of steps for that file. The function is defensive:
 * - malformed lines are skipped
 * - invalid numbers count as 0
 * - any unexpected error results in a total of 0
 *
 * @param {string} content - Raw file content as text.
 * @param {string} fileName - Name of the file (used for logging).
 * @returns {number} Total steps parsed from the file (0 if parsing fails).
 */
function parseStepsFileContent(content, fileName) {
  try {
    const lines = content.trim().split("\n");
    if (lines.length < 2) return 0;

    let total = 0;

    // Skip header - start with 1
    for (let i = 1; i < lines.length; i++) {
      try {
        const line = lines[i].trim();
        if (!line) continue;

        const parts = line.split(",");
        if (parts.length < 3) continue;

        const steps = parseInt(parts[2], 10);
        const safeSteps = isNaN(steps) ? 0 : steps;

        total += safeSteps;
      } catch (errLine) {
        Logger.log("Line error in " + fileName + ": " + errLine);
      }
    }

    return total;
  } catch (err) {
    Logger.log("File parse error in " + fileName + ": " + err);
    return 0;
  }
}

/**
 * Aggregates total steps per day from an array of file entries,
 * then returns a sorted array of objects in the form:
 *   [ { date: "YYYY-MM-DD": steps: total }, ... ]
 *
 * @param {Array<{name: string, date: string, content: string}>} fileEntries
 * @returns {Array<{ date: string, steps: number }>}
 */
function aggregateSteps(fileEntries) {
  const totals = {};

  fileEntries.forEach((entry) => {
    try {
      const totalSteps = parseStepsFileContent(entry.content, entry.name);
      totals[entry.date] = (totals[entry.date] || 0) + totalSteps;
    } catch (err) {
      Logger.log("Error aggregating file " + entry.name + ": " + err);
      if (!totals[entry.date]) totals[entry.date] = 0;
    }
  });

  // Sort and map to final structure
  return Object.keys(totals)
    .sort() // YYYY.MM.DD sorts lexicographically = chronologically
    .map((date) => ({ date: date.replace(/\./g, "-"), steps: totals[date] })); // Changes date format to YYYY-MM-DD
}

/**
 * Calculates the total number of steps across all days in the aggregated result.
 * Each element in the result array is expected to be an object steps value:
 *   [ { date: "YYYY-MM-DD", steps: number }, ... ]
 *
 * Used only for logging results.
 *
 * @param {Array<Object<string, number>>} result
 *   The aggregated steps array returned by aggregateSteps().
 *
 * @returns {number}
 *   The sum of all step counts across all days. Returns 0 for an empty array.
 */
function getTotalSteps(result) {
  return result.reduce((sum, dayObj) => {
    const value = dayObj.steps;
    return sum + value;
  }, 0);
}
