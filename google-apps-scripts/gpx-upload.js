const API_KEY = "self api key";
const GPX_ROOT_FOLDER_ID = "GPX folder id on Drive";

/* Remove this line after pasted to GAS Code.gs: */
/* global Utilities DriveApp Logger ContentService */

// --- Type normalization map ---
const TYPE_MAP = {
  walk: "Walking",
  walking: "Walking",
  hike: "Walking",
  hiking: "Walking",

  boat: "Boating",
  boating: "Boating",
  sail: "Boating",
  sailing: "Boating",

  cycle: "Cycling",
  cycling: "Cycling",
  bike: "Cycling",
  biking: "Cycling",
  ride: "Cycling",
  riding: "Cycling",
};

function doPost(e) {
  const { apiKeyValid } = parseQueryParams(e);
  if (!apiKeyValid) {
    return jsonResponse({ error: "Invalid or missing apiKey" });
  }

  // --- Read base64-encoded file from URL-encoded form body ---
  const filename = e.parameter.filename;
  const fileData = e.parameter.fileData;

  if (!filename || !fileData) {
    return jsonResponse({ error: "No file received" });
  }

  // Decode base64 → blob
  const decoded = Utilities.base64Decode(fileData);
  const blob = Utilities.newBlob(decoded, "application/gpx+xml", filename);

  // Parse the filename
  const parsed = parseFilename(filename);
  if (!parsed) {
    return jsonResponse({ error: "Invalid filename format" });
  }

  const { year, typeFolder } = parsed;

  // Root GPX folder
  const root = DriveApp.getFolderById(GPX_ROOT_FOLDER_ID);

  // Ensure year folder exists
  const yearFolder = getOrCreateSubfolder(root, year);

  // Ensure type folder exists
  const typeFolderObj = getOrCreateSubfolder(yearFolder, typeFolder);

  // --- Save file with duplicate detection ---
  const existing = typeFolderObj.getFilesByName(filename);
  if (existing.hasNext()) {
    return jsonResponse({
      status: "duplicate",
      message: "File already exists, not saved",
      filename,
      folderPath: `GPX/${year}/${typeFolder}`,
    });
  }

  // Save file
  const saved = typeFolderObj.createFile(blob);
  saved.setName(filename);

  return jsonResponse({
    uploaded: filename,
    year,
    type: typeFolder,
    folderPath: `GPX/${year}/${typeFolder}`,
  });
}

// --- Helpers ---

function parseQueryParams(e) {
  if (!e || !e.parameter) {
    return {
      apiKeyValid: false,
    };
  }

  const params = e.parameter;

  Logger.log(`GPX upload initiated, has api key: ${!!params.apiKey}`);

  // Validate API key
  const apiKeyValid = params.apiKey === API_KEY;

  if (!apiKeyValid) {
    Logger.log(`Try with invalid api key: ${params.apiKey}.`);
  }

  return {
    apiKeyValid,
  };
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function parseFilename(name) {
  // Example: 2025-01-05_Walk_Afternoon_Walk_13272389221.gpx
  const match = name.match(/^(\d{4})-\d{2}-\d{2}_([^_]+)/i);
  if (!match) return null;

  const year = match[1];
  const rawType = match[2].toLowerCase();

  const typeFolder = TYPE_MAP[rawType] || capitalize(rawType);

  return { year, typeFolder };
}

function getOrCreateSubfolder(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function doGet() {
  return ContentService.createTextOutput("GPX upload endpoint is running").setMimeType(
    ContentService.MimeType.TEXT,
  );
}
