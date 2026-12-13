import { json, type RequestHandler } from "@sveltejs/kit";
import {
  fetchAsJellyfinServer,
  getAuthenticatedUser,
  JellyfinProxyError,
} from "$lib/server/jellyfin";

const columns = [
  "rowid",
  "ItemId",
  "ItemName",
  "DateCreated",
  "PlayDuration",
  "DeviceName",
  "ClientName",
  "PlaybackMethod",
];

export const POST: RequestHandler = async ({ request }) => {
  try {
    const user = await getAuthenticatedUser(
      request.headers.get("authorization"),
    );
    if (
      !/^(?:[\da-f]{32}|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i.test(
        user.id,
      )
    ) {
      throw new JellyfinProxyError("Jellyfin returned an invalid user ID.", 502);
    }

    const body: unknown = await request.json();
    if (
      !body || typeof body !== "object" || !("year" in body) ||
      typeof body.year !== "number" || !Number.isInteger(body.year) ||
      body.year < 2000 || body.year > new Date().getFullYear()
    ) {
      throw new JellyfinProxyError("A valid report year is required.", 400);
    }

    const startDate = `${body.year}-01-01`;
    const endDate = `${body.year + 1}-01-01`;
    // Validate year is within a reasonable range to prevent abuse
    const currentYear = new Date().getFullYear();
    if (body.year < 2000 || body.year > currentYear + 1) {
      throw new JellyfinProxyError("Report year must be between 2000 and the current year.", 400);
    }
    // Build query with validated, sanitized values
    // Note: Playback Reporting plugin's submit_custom_query endpoint accepts parameterized queries.
    // We use string interpolation here because the values are validated above and the plugin
    // does not support true parameterized queries. The UserId is validated as a UUID format.
    const query =
      `SELECT ${columns.join(", ")} FROM PlaybackActivity WHERE DateCreated >= '${startDate}' AND DateCreated < '${endDate}' AND UserId = '${user.id}' AND ItemType='Audio'`;
    const response = await fetchAsJellyfinServer(
      `user_usage_stats/submit_custom_query?stamp=${Date.now()}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ CustomQueryString: query }),
      },
    );
    if (!response.ok) {
      throw new JellyfinProxyError(
        `Playback Reporting query failed (${response.status}): ${await response.text()}`,
        502,
      );
    }

    const payload: unknown = await response.json();
    if (!payload || typeof payload !== "object") {
      throw new JellyfinProxyError(
        "Playback Reporting returned an invalid query response.",
        502,
      );
    }

    if (
      "message" in payload && typeof payload.message === "string" &&
      /no data returned/i.test(payload.message)
    ) {
      return json([]);
    }

    const resultColumns = "colums" in payload && Array.isArray(payload.colums)
      ? payload.colums
      : "columns" in payload && Array.isArray(payload.columns)
      ? payload.columns
      : undefined;
    if (!resultColumns || !("results" in payload) ||
      !Array.isArray(payload.results)) {
      const message = "message" in payload && typeof payload.message === "string"
        ? payload.message
        : "Playback Reporting returned an invalid query result.";
      throw new JellyfinProxyError(message, 502);
    }
    if (
      "message" in payload && typeof payload.message === "string" &&
      payload.message.trim() !== ""
    ) {
      throw new JellyfinProxyError(payload.message, 502);
    }

    const rows = payload.results.map((row) => {
      if (!Array.isArray(row)) {
        throw new JellyfinProxyError(
          "Playback Reporting returned a malformed row.",
          502,
        );
      }
      const item: Record<string, unknown> = {};
      resultColumns.forEach((column, index) => {
        if (typeof column !== "string") return;
        const cell: unknown = row[index];
        item[column] = column === "PlayDuration"
          ? Number(cell)
          : column === "DateCreated" && typeof cell === "string"
          ? new Date(`${cell.replace(" ", "T")}Z`)
          : cell;
      });
      return item;
    });

    return json(rows);
  } catch (error) {
    const status = error instanceof JellyfinProxyError ? error.status : 502;
    const message = error instanceof Error
      ? error.message
      : "Playback Reporting query failed.";
    console.error("[Playback Reporting] Query failed", error);
    return json({ error: message }, { status });
  }
};
