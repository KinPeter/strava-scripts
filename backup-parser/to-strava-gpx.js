/**
 * Convert Samsung Health GPX format to StravaGPX format.
 *
 * Samsung Health GPX files lack <name>, <type> and use <metadate> (typo)
 * instead of <metadata>. This transforms them to match the StravaGPX format.
 * Files already in StravaGPX format are returned unchanged.
 */

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** XML header & root element for basic GPX (no extensions like hr/cad). */
export const STRAVA_HEADER_BASIC = `<?xml version="1.0" encoding="UTF-8"?>
<gpx creator="StravaGPX" version="1.1" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">`;

/** XML header & root element for GPX with Garmin extensions (hr/cad). */
export const STRAVA_HEADER_EXT = `<?xml version="1.0" encoding="UTF-8"?>
<gpx creator="StravaGPX" version="1.1" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd http://www.garmin.com/xmlschemas/GpxExtensions/v3 http://www.garmin.com/xmlschemas/GpxExtensionsv3.xsd http://www.garmin.com/xmlschemas/TrackPointExtension/v1 http://www.garmin.com/xmlschemas/TrackPointExtensionv1.xsd" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1" xmlns:gpxx="http://www.garmin.com/xmlschemas/GpxExtensions/v3">`;

/**
 * Map CSV activity types to the values Strava uses inside the <type> tag.
 */
export const TYPE_MAP = {
  Walk: "walking",
  Ride: "cycling",
  Sail: "Sail",
};

/**
 * Cycling subtype values that Strava may use inside <type>.
 * These are all normalized to "cycling".
 */
const CYCLING_SUBTYPES = new Set([
  "cycling",
  "mountain_biking",
  "gravel_cycling",
  "road_cycling",
  "cross_country_cycling",
  "cyclocross",
  "bmx",
  "track_cycling",
  "trail_cycling",
  "virtual_cycling",
  "hand_cycling",
  "ebike_cycling",
  "commuting",
]);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Check whether the GPX content is already in StravaGPX format.
 * StravaGPX files have `creator="StravaGPX"` in the root element.
 * @param {string} content
 * @returns {boolean}
 */
function isStravaGpx(content) {
  return content.includes('creator="StravaGPX');
}

/**
 * Extract the timestamp from Samsung's `<metadate>` tag.
 * @param {string} content
 * @returns {string}
 */
function extractMetadataTime(content) {
  const match = content.match(/<metadate>([^<]*)<\/metadate>/);
  return match ? match[1].trim() : "";
}

/**
 * Extract the inner text of a given XML tag (first occurrence).
 * @param {string} content - XML content
 * @param {string} tag     - Tag name (e.g. "name", "type")
 * @returns {string}
 */
function extractTagContent(content, tag) {
  const regex = new RegExp(`<${tag}>([^<]*)</${tag}>`);
  const match = content.match(regex);
  return match ? match[1].trim() : "";
}

/**
 * Replace the inner text of the first occurrence of a given XML tag.
 * @param {string} content  - XML content
 * @param {string} tag      - Tag name (e.g. "name", "type")
 * @param {string} newValue - New inner text
 * @returns {string}
 */
function replaceTagContent(content, tag, newValue) {
  return content.replace(new RegExp(`<${tag}>[^<]*</${tag}>`), `<${tag}>${newValue}</${tag}>`);
}

/**
 * Extract every `<trkpt>…</trkpt>` block from the raw GPX.
 * @param {string} content
 * @returns {string[]}
 */
function extractTrackpoints(content) {
  const regex = /<trkpt[\s\S]*?<\/trkpt>/g;
  const results = [];
  let match;
  while ((match = regex.exec(content)) !== null) {
    results.push(match[0]);
  }
  return results;
}

/**
 * Format a single trackpoint block with Strava-style indentation.
 *
 * Strava indentation:
 *   `   <trkpt …>`      (3 spaces)
 *   `    <ele>…</ele>`   (4 spaces)
 *   `    <time>…</time>` (4 spaces)
 *   `   </trkpt>`        (3 spaces)
 *
 * @param {string} trkpt - Raw trackpoint XML (Samsung has no indentation)
 * @returns {string}
 */
function formatTrackpoint(trkpt) {
  const lines = trkpt
    .trim()
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  return lines
    .map((line, i) => {
      const isEdge = i === 0 || i === lines.length - 1;
      return (isEdge ? "   " : "    ") + line;
    })
    .join("\n");
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Convert Samsung Health GPX content to the StravaGPX format.
 *
 * Content already in StravaGPX format is returned unchanged.
 *
 * Activity name and type are taken from the parsed CSV because Samsung files
 * do not contain them (their `<name>` is a useless auto-generated filename).
 *
 * @param {string}  gpxContent   - Raw GPX file content
 * @param {string}  activityType - CSV activity type, e.g. "Walk" / "Ride" / "Sail"
 * @param {string}  activityName - CSV activity name, e.g. "Morning Walk"
 * @returns {string} Transformed GPX in StravaGPX format
 */
export function toStravaGpx(gpxContent, activityType, activityName) {
  // -----------------------------------------------------------------------
  // 1. Validate inputs
  // -----------------------------------------------------------------------
  if (!activityType || activityType.trim() === "") {
    throw new Error("ValidationError: activityType must not be empty");
  }
  if (!activityName || activityName.trim() === "") {
    throw new Error("ValidationError: activityName must not be empty");
  }

  // -----------------------------------------------------------------------
  // 2. Extract and validate trackpoints
  // -----------------------------------------------------------------------
  const trackpoints = extractTrackpoints(gpxContent);
  if (trackpoints.length === 0) {
    throw new Error("ValidationError: GPX content must have at least one trackpoint");
  }

  // -----------------------------------------------------------------------
  // 3. Already in StravaGPX format? Validate embedded content and return.
  // -----------------------------------------------------------------------
  if (isStravaGpx(gpxContent)) {
    const embeddedName = extractTagContent(gpxContent, "name");
    const embeddedType = extractTagContent(gpxContent, "type");

    if (!embeddedName) {
      throw new Error("ValidationError: StravaGPX content has an empty <name>");
    }
    if (!embeddedType) {
      throw new Error("ValidationError: StravaGPX content has an empty <type>");
    }

    // Normalize cycling subtypes to "cycling"
    if (CYCLING_SUBTYPES.has(embeddedType)) {
      return replaceTagContent(gpxContent, "type", "cycling");
    }

    return gpxContent;
  }

  // -----------------------------------------------------------------------
  // 4. Extract content
  // -----------------------------------------------------------------------
  const metadataTime = extractMetadataTime(gpxContent);

  // Determine whether any trackpoint carries Garmin extensions (hr / cad)
  const hasExtensions = trackpoints.some((tp) => tp.includes("<extensions>"));

  // Map CSV type to Strava GPX type value
  const gpxType = TYPE_MAP[activityType] || activityType;

  // -----------------------------------------------------------------------
  // 5. Rebuild in StravaGPX format
  // -----------------------------------------------------------------------
  const header = hasExtensions ? STRAVA_HEADER_EXT : STRAVA_HEADER_BASIC;
  const formattedTrkpts = trackpoints.map(formatTrackpoint).join("\n");

  return `${header}
 <metadata>
  <time>${metadataTime}</time>
 </metadata>
 <trk>
  <name>${activityName}</name>
  <type>${gpxType}</type>
  <trkseg>
${formattedTrkpts}
  </trkseg>
 </trk>
</gpx>
`;
}
