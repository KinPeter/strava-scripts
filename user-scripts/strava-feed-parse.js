// ==UserScript==
// @name         Strava Feed Parse
// @namespace    http://tampermonkey.net/
// @version      2026-06-03
// @description  try to take over the world!
// @author       You
// @match        https://www.strava.com/dashboard*
// @run-at       document-idle
// @icon         https://www.google.com/s2/favicons?sz=64&domain=tampermonkey.net
// @grant        GM.xmlHttpRequest
// @connect      api.p-kin.com
// ==/UserScript==

/* global GM */

const CENTRAL_API_URL = "<your-api-url>";
const CENTRAL_API_KEY = "<your-api-key>";

(async function () {
  "use strict";

  injectNotificationContainer();

  try {
    await waitForElement('div[data-testid="web-feed-entry"]');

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
  } catch (err) {
    showError("Tampermonkey script error:", err);
  }
})();

function getMyActivityIds() {
  const entries = [...document.querySelectorAll('div[data-testid="web-feed-entry"]')];

  const myActivityIds = entries
    .filter((entry) => {
      const owner = entry.querySelector('a[data-testid="owners-name"]');
      return owner && owner.textContent.trim() === "Peter Kin";
    })
    .map((entry) => {
      const link = entry.querySelector('a[data-testid="activity_name"]');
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
  const gpxFiles = [];

  for (const id of activityIds) {
    const gpx = await downloadGpx(id);
    gpxFiles.push(gpx);
    const { type, name, timestamp } = parseGpxMeta(gpx);
    showInfo(`Downloaded GPX for activity ${id}, ${type}: ${name} at ${timestamp}`);
    await sleep(500);
  }
  return gpxFiles;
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

  return response.response; // already parsed JSON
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
