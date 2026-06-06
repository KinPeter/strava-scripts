/**
 * Convert a decoded .FIT file buffer to StravaGPX format.
 *
 * Uses the fit-file-parser library to decode the binary FIT data, then
 * builds a GPX string with the same structure as StravaGPX files.
 * Activity name and type are taken from the parsed CSV (the FIT file
 * contains a sport value but not the user-facing name).
 */

import FitParser from "fit-file-parser";
import { TYPE_MAP, STRAVA_HEADER_BASIC, STRAVA_HEADER_EXT } from "./to-strava-gpx.js";

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Convert a decoded FIT file buffer to a StravaGPX-formatted string.
 *
 * @param {Buffer}  fitBuffer    - Decompressed .fit file contents
 * @param {string}  activityType - CSV activity type, e.g. "Walk" / "Ride" / "Sail"
 * @param {string}  activityName - CSV activity name, e.g. "Morning Walk"
 * @returns {Promise<string>} GPX content in StravaGPX format
 */
export async function fitToGpx(fitBuffer, activityType, activityName) {
  // -----------------------------------------------------------------------
  // 1. Parse the FIT file
  // -----------------------------------------------------------------------
  const parser = new FitParser({ force: true, mode: "both" });
  /** @type {import('fit-file-parser').ParsedFit} */
  const data = await parser.parseAsync(fitBuffer);

  const records = data.records || [];

  if (records.length === 0) {
    throw new Error("No trackpoint records found in FIT file");
  }

  // -----------------------------------------------------------------------
  // 2. Metadata timestamp — prefer first record's time, fall back to
  //    activity / session timestamps.
  // -----------------------------------------------------------------------
  const rawMetaTime =
    records.find((r) => r.timestamp)?.timestamp ||
    data.activity?.timestamp ||
    (data.sessions && data.sessions[0]?.start_time);

  if (!rawMetaTime) {
    throw new Error("Could not determine activity start time from FIT file");
  }
  const metadataTime = (
    rawMetaTime instanceof Date ? rawMetaTime.toISOString() : String(rawMetaTime)
  ).replace(/\.\d+Z$/, "Z");

  // -----------------------------------------------------------------------
  // 3. Determine which extensions are present
  // -----------------------------------------------------------------------
  const hasHr = records.some((r) => r.heart_rate != null && r.heart_rate > 0);
  const hasCad = records.some((r) => r.cadence != null && r.cadence > 0);
  const hasExtensions = hasHr || hasCad;

  const header = hasExtensions ? STRAVA_HEADER_EXT : STRAVA_HEADER_BASIC;
  const gpxType = TYPE_MAP[activityType] || activityType;

  // -----------------------------------------------------------------------
  // 4. Build trackpoints
  // -----------------------------------------------------------------------
  const trkptXml = records
    .map((r) => {
      const lat = r.position_lat;
      const lon = r.position_long;

      // Skip records without valid coordinates
      if (lat == null || lon == null) return null;

      const time = r.timestamp instanceof Date ? r.timestamp.toISOString() : r.timestamp;
      if (!time) return null;

      // Build extension block when applicable
      let ext = "";
      if (hasExtensions) {
        const parts = [];
        if (hasHr && r.heart_rate != null && r.heart_rate > 0) {
          parts.push(`      <gpxtpx:hr>${r.heart_rate}</gpxtpx:hr>`);
        }
        if (hasCad && r.cadence != null && r.cadence > 0) {
          parts.push(`      <gpxtpx:cad>${r.cadence}</gpxtpx:cad>`);
        }
        if (parts.length > 0) {
          ext = `\n    <extensions>\n     <gpxtpx:TrackPointExtension>\n${parts.join("\n")}\n     </gpxtpx:TrackPointExtension>\n    </extensions>`;
        }
      }

      const latStr = Number(lat.toFixed(7));
      const lonStr = Number(lon.toFixed(7));
      const eleStr = r.altitude != null ? Number(r.altitude.toFixed(1)) : "";
      const timeStr = time.replace(/\.\d+Z$/, "Z");

      return [
        `   <trkpt lat="${latStr}" lon="${lonStr}">`,
        `    <ele>${eleStr}</ele>`,
        `    <time>${timeStr}</time>`,
        ext,
        "   </trkpt>",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .filter(Boolean)
    .join("\n");

  // -----------------------------------------------------------------------
  // 5. Assemble final GPX
  // -----------------------------------------------------------------------
  return `${header}
 <metadata>
  <time>${metadataTime}</time>
 </metadata>
 <trk>
  <name>${activityName}</name>
  <type>${gpxType}</type>
  <trkseg>
${trkptXml}
  </trkseg>
 </trk>
</gpx>
`;
}
