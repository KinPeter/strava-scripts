// ==UserScript==
// @name         Strava My Activities parse
// @namespace    http://tampermonkey.net/
// @version      2026-06-03
// @description  try to take over the world!
// @author       You
// @match        https://www.strava.com/athlete/training*
// @run-at       document-idle
// @icon         https://www.google.com/s2/favicons?sz=64&domain=tampermonkey.net
// @grant        GM.xmlHttpRequest
// @connect      localhost
// @connect      api.p-kin.com
// @connect      script.google.com
// @connect      script.googleusercontent.com
// ==/UserScript==

/* global GM */

const CENTRAL_API_URL = "<your-api-url>";
const CENTRAL_API_KEY = "<your-api-key>";
const UPLOAD_GPX_API_URL = "<your-api-url>";
const UPLOAD_GPX_API_KEY = "<your-api-key>";

(async function () {
  "use strict";

  injectNotificationContainer();
  injectSyncButton();
})();

function injectSyncButton() {
  const button = document.createElement("button");
  button.id = "pk-sync-button";
  button.textContent = "🔄 Sync Activities";
  Object.assign(button.style, {
    position: "fixed",
    bottom: "16px",
    right: "16px",
    zIndex: "9999",
    padding: "12px 20px",
    fontSize: "15px",
    fontFamily: "Arial, sans-serif",
    fontWeight: "bold",
    color: "#fff",
    backgroundColor: "#3498db",
    border: "none",
    borderRadius: "8px",
    cursor: "pointer",
    boxShadow: "0 4px 12px rgba(0,0,0,0.25)",
    transition: "background-color 0.2s ease, transform 0.1s ease",
  });

  button.addEventListener("mouseenter", () => {
    button.style.backgroundColor = "#2980b9";
  });
  button.addEventListener("mouseleave", () => {
    button.style.backgroundColor = "#3498db";
  });
  button.addEventListener("mousedown", () => {
    button.style.transform = "scale(0.96)";
  });
  button.addEventListener("mouseup", () => {
    button.style.transform = "scale(1)";
  });

  button.addEventListener("click", async () => {
    button.textContent = "⏳ Syncing...";
    button.disabled = true;
    button.style.cursor = "not-allowed";
    button.style.opacity = "0.7";

    try {
      await runMainScript();
    } catch (err) {
      showError("Sync script error:", err);
    } finally {
      button.textContent = "✅ Done";
      setTimeout(() => {
        button.textContent = "🔄 Sync Activities";
        button.disabled = false;
        button.style.cursor = "pointer";
        button.style.opacity = "1";
      }, 3000);
    }
  });

  document.body.appendChild(button);
}

async function runMainScript() {
  await waitForElement("tr.training-activity-row");
  await sleep(300);

  showInfo("Checking for new activities to sync...");

  const ids = getMyActivityIds();

  if (!ids.length) {
    showInfo("No new activities to sync.");
    return;
  }

  showInfo(`Found ${ids.length} new activities to sync`);

  const unsynced = await getUnsyncedIds(ids);

  if (unsynced === undefined) {
    showError("Failed to get unsynced activities.");
    return;
  } else if (!unsynced.length) {
    showInfo("All activities are already synced.");
    return;
  }

  showInfo(`Found ${unsynced.length} unsynced activities`);

  await handleActivities(unsynced);
}

function getMyActivityIds() {
  const entries = [...document.querySelectorAll("tr.training-activity-row")];

  const myActivityIds = entries
    .map((entry) => {
      const link = entry.querySelector('a[data-field-name="name"]');
      if (!link) return null;

      const match = link.href.match(/activities\/(\d+)/);
      return match ? match[1] : null;
    })
    .filter(Boolean);

  console.log(myActivityIds);
  return myActivityIds;
}

async function getUnsyncedIds(activityIds) {
  const response = await postRequest(
    `${CENTRAL_API_URL}/activities/verify-sync`,
    { activityIds },
    { "X-PK-Api-Key": CENTRAL_API_KEY },
  );
  return response.unsynced;
}

async function handleActivities(activityIds) {
  for (const id of activityIds) {
    let gpx;
    try {
      gpx = await downloadGpx(id);
    } catch (err) {
      showError(`Failed to download GPX for activity ${id}: ${err.message}`);
      await sleep(500);
      continue;
    }

    const { type, name, timestamp } = parseGpxMeta(gpx);
    showInfo(`Downloaded GPX for activity ${id}, ${type}: ${name} at ${timestamp}`);

    try {
      const result = await uploadActivity(id, gpx);
      showInfo(`Uploaded ${name} (${id}) to PK-Central with id ${result.id}`);
    } catch (err) {
      showError(`Failed to upload activity ${id}: ${err.message}`);
    }

    try {
      const safeName = sanitize(name);
      const filename = `${timestamp.substring(0, 10)}_${type}_${safeName}_${id}.gpx`;
      downloadGpxToPC(gpx, filename);
      showInfo(`Downloaded ${filename} to PC`);
    } catch (err) {
      showError(`Failed to download GPX file to PC ${id}: ${err.message}`);
    }

    // Upload to Google Drive
    try {
      const safeName = sanitize(name);
      const filename = `${timestamp.substring(0, 10)}_${type}_${safeName}_${id}.gpx`;
      await uploadGpxToDrive(gpx, filename);
      showInfo(`Uploaded ${filename} to Google Drive`);
    } catch (err) {
      showError(`Failed to upload GPX to Drive ${id}: ${err.message}`);
    }

    await sleep(300);
  }
}

async function downloadGpx(activityId) {
  const url = `https://www.strava.com/activities/${activityId}/export_gpx`;

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(
      `Failed to download GPX for activity ${activityId}: ${response.status} ${response.statusText}`,
    );
  }

  return await response.text();
}

/**
 * Download GPX text as a file to the user's PC by creating a temporary download link.
 * Avoids GM.download whitelist issues.
 */
function downloadGpxToPC(gpxText, filename) {
  const blob = new Blob([gpxText], { type: "application/gpx+xml" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();

  // Clean up
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);
}

async function uploadActivity(sourceId, gpx) {
  const result = await multipartPostRequest(
    `${CENTRAL_API_URL}/activities/upload`,
    "gpx_file", // file field name
    gpx, // file content (GPX string)
    `${sourceId}.gpx`, // filename
    "source_id", // string field name
    sourceId, // string field value
    { "X-PK-Api-Key": CENTRAL_API_KEY },
  );

  return result;
}

/**
 * Upload GPX text to Google Drive via the GAS web app endpoint.
 * Sends base64-encoded file as URL-encoded form to avoid multipart issues.
 * @param {string} gpxText - The GPX file content
 * @param {string} filename - The filename to save as in Drive
 * @returns {Promise<object>} Parsed JSON response
 */
async function uploadGpxToDrive(gpxText, filename) {
  // Base64-encode the GPX text safely (handles Unicode)
  const bytes = new TextEncoder().encode(gpxText);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64Data = btoa(binary);

  const url = `${UPLOAD_GPX_API_URL}?apiKey=${UPLOAD_GPX_API_KEY}`;
  const body = new URLSearchParams({ filename, fileData: base64Data }).toString();

  const response = await GM.xmlHttpRequest({
    method: "POST",
    url,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    data: body,
    responseType: "json",
  });

  console.log("GAS Drive Upload Response:", {
    status: response.status,
    finalUrl: response.finalUrl,
    response: response.response,
  });

  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `Drive upload failed with status ${response.status}: ${JSON.stringify(response.response)}`,
    );
  }

  return response.response;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForElement(selector, timeout = 10000) {
  const pollInterval = 500;
  const start = Date.now();

  while (Date.now() - start < timeout) {
    const el = document.querySelector(selector);
    if (el) return el;
    await sleep(pollInterval);
  }

  throw new Error(`Element "${selector}" not found within ${timeout}ms`);
}

function parseGpxMeta(gpx) {
  const name = gpx.match(/<trk>[\s\S]*?<name>([\s\S]*?)<\/name>/)?.[1] ?? "";
  const type = gpx.match(/<trk>[\s\S]*?<type>([\s\S]*?)<\/type>/)?.[1] ?? "";
  const timestamp = gpx.match(/<metadata>[\s\S]*?<time>([\s\S]*?)<\/time>/)?.[1] ?? "";

  return { type, name, timestamp };
}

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

async function postRequest(url, body, extraHeaders = {}) {
  const response = await GM.xmlHttpRequest({
    method: "POST",
    url,
    headers: {
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    data: JSON.stringify(body),
    responseType: "json",
  });

  console.log("GM Response:", {
    status: response.status,
    finalUrl: response.finalUrl,
    response: response.response,
  });

  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `POST ${url} failed with status ${response.status}: ${JSON.stringify(response.response)}`,
    );
  }

  return response.response; // already parsed JSON
}

/**
 * Send a multipart/form-data POST request with one file field and one string field.
 * @param {string} url - The endpoint URL
 * @param {string} fileFieldName - Name of the file form field
 * @param {string} fileData - File content as a string (e.g. GPX text)
 * @param {string} fileName - Original filename to include in the Content-Disposition header
 * @param {string} stringFieldName - Name of the string form field
 * @param {string} stringValue - Value of the string form field
 * @param {object} [extraHeaders={}] - Additional headers to include
 * @returns {Promise<object>} Parsed JSON response
 */
async function multipartPostRequest(
  url,
  fileFieldName,
  fileData,
  fileName,
  stringFieldName,
  stringValue,
  extraHeaders = {},
) {
  const boundary = "----PKBoundary" + Math.random().toString(36).slice(2);

  let body = "";

  // String field
  body += `--${boundary}\r\n`;
  body += `Content-Disposition: form-data; name="${stringFieldName}"\r\n\r\n`;
  body += `${stringValue}\r\n`;

  // File field
  body += `--${boundary}\r\n`;
  body += `Content-Disposition: form-data; name="${fileFieldName}"; filename="${fileName}"\r\n`;
  body += `Content-Type: application/octet-stream\r\n\r\n`;
  body += fileData;
  body += `\r\n--${boundary}--\r\n`;

  const response = await GM.xmlHttpRequest({
    method: "POST",
    url,
    headers: {
      "Content-Type": `multipart/form-data; boundary=${boundary}`,
      ...extraHeaders,
    },
    data: body,
    responseType: "json",
  });

  console.log("GM Multipart Response:", {
    status: response.status,
    finalUrl: response.finalUrl,
    response: response.response,
  });

  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `Multipart POST ${url} failed with status ${response.status}: ${JSON.stringify(response.response)}`,
    );
  }

  return response.response;
}

function injectNotificationContainer() {
  const container = document.createElement("div");
  container.id = "pk-notification-container";
  container.style.position = "fixed";
  container.style.bottom = "10px";
  container.style.left = "10px";
  container.style.zIndex = "9999";
  document.body.appendChild(container);
}

function showNotification(message, type, timeout) {
  const container = document.getElementById("pk-notification-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.textContent = message;
  Object.assign(toast.style, {
    padding: "10px 16px",
    marginBottom: "8px",
    borderRadius: "6px",
    color: "#fff",
    fontSize: "14px",
    fontFamily: "Arial, sans-serif",
    boxShadow: "0 2px 8px rgba(0,0,0,0.2)",
    opacity: "0",
    transform: "translateY(10px)",
    transition: "opacity 0.3s ease, transform 0.3s ease",
    backgroundColor: type === "error" ? "#e74c3c" : "#3498db",
  });

  container.appendChild(toast);

  // Trigger fade-in
  requestAnimationFrame(() => {
    toast.style.opacity = "1";
    toast.style.transform = "translateY(0)";
  });

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(10px)";
    setTimeout(() => toast.remove(), 300);
  }, timeout);
}

function showInfo(message, timeout = 10000) {
  console.log("[showInfo]", message);
  showNotification(message, "info", timeout);
}

function showError(message, timeout = 10000) {
  console.error("[showError]", message);
  showNotification(message, "error", timeout);
}
