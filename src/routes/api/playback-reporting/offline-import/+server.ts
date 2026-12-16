import { json, type RequestHandler } from "@sveltejs/kit";
import type { ListenQueryRow } from "$lib/types";
import {
  fetchAsJellyfinServer,
  getAuthenticatedUser,
  JellyfinProxyError,
} from "$lib/server/jellyfin";
import { loadRewindFeatureConfig } from "$lib/server/rewindFeatureConfig";

function sqlString(value: string) {
  // Escape single quotes by doubling them (SQL standard)
  // Also sanitize to prevent SQL injection via unexpected characters
  return `'${value.replaceAll("'", "''").replaceAll(/\x00/g, "")}'`;
}

function validateSqlIdentifier(value: string, name: string) {
  // Only allow alphanumeric, underscore, hyphen, and period for identifiers
  if (!/^[a-zA-Z0-9_\-\.]+$/.test(value)) {
    throw new JellyfinProxyError(`${name} contains invalid characters.`, 400);
  }
  return value;
}

async function validateOfflineImportUserIds(
  userId: string,
  userIds: unknown[],
) {
  const config = await loadRewindFeatureConfig();
  if (!config.requireOfflineImportUserIdMatch) return;

  if (
    userIds.some((id) =>
      typeof id !== "string" || id.trim().toLowerCase() !== userId.toLowerCase()
    )
  ) {
    throw new JellyfinProxyError(
      "The offline playback user ID does not match the signed-in Jellyfin user.",
      403,
    );
  }
}

export const POST: RequestHandler = async ({ request }) => {
  try {
    const user = await getAuthenticatedUser(
      request.headers.get("authorization"),
    );
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new JellyfinProxyError(
        "Offline playback request must contain valid JSON.",
        400,
      );
    }
    if (body && typeof body === "object" && "userIds" in body) {
      if (
        !Array.isArray(body.userIds) || body.userIds.length === 0 ||
        body.userIds.length > 100
      ) {
        throw new JellyfinProxyError(
          "Offline playback validation must include between 1 and 100 user IDs.",
          400,
        );
      }
      await validateOfflineImportUserIds(user.id, body.userIds);
      return json({ valid: true });
    }

    if (
      !body || typeof body !== "object" || !("plays" in body) ||
      !Array.isArray(body.plays) || body.plays.length === 0 ||
      body.plays.length > 100
    ) {
      throw new JellyfinProxyError(
        "Offline playback upload must contain between 1 and 100 plays.",
        400,
      );
    }

    await validateOfflineImportUserIds(
      user.id,
      body.plays.map((rawPlay) =>
        rawPlay && typeof rawPlay === "object" &&
          "UserId" in rawPlay
          ? rawPlay.UserId
          : undefined
      ),
    );

    const plays = body.plays.map((rawPlay, index): ListenQueryRow => {
      if (!rawPlay || typeof rawPlay !== "object") {
        throw new JellyfinProxyError(
          `Offline playback row ${index + 1} is invalid.`,
          400,
        );
      }
      const play = rawPlay as Record<string, unknown>;
      const dateValue = play.DateCreated;
      const date = new Date(
        typeof dateValue === "string" || typeof dateValue === "number"
          ? dateValue
          : Number.NaN,
      );
      const playDuration = play.PlayDuration ?? 0;
      if (
        !Number.isFinite(date.getTime()) || typeof play.ItemId !== "string" ||
        !play.ItemId.trim() || typeof play.ItemName !== "string" ||
        !play.ItemName.trim() || typeof playDuration !== "number" ||
        !Number.isFinite(playDuration) || playDuration < 0
      ) {
        throw new JellyfinProxyError(
          `Offline playback row ${index + 1} is missing valid date, item, or duration data.`,
          400,
        );
      }

      return {
        ItemId: play.ItemId,
        ItemName: play.ItemName,
        DateCreated: date,
        UserId: user.id,
        ClientName: typeof play.ClientName === "string" &&
            play.ClientName.trim()
          ? play.ClientName
          : "Finamp",
        DeviceName: typeof play.DeviceName === "string" &&
            play.DeviceName.trim()
          ? play.DeviceName
          : "Unknown Device",
        PlaybackMethod: "OfflinePlay",
        PlayDuration: playDuration,
      };
    });
    const values = plays.map((play) =>
      `(${sqlString(play.DateCreated.toISOString().slice(0, 19).replace("T", " ") + ".0000000")}, ${sqlString(user.id)}, ${sqlString(play.ItemId)}, 'Audio', ${sqlString(play.ItemName)}, 'OfflinePlay', ${sqlString(play.ClientName ?? "Finamp")}, ${sqlString(play.DeviceName)}, ${play.PlayDuration})`
    ).join(",");
    const query =
      `INSERT INTO PlaybackActivity (DateCreated, UserId, ItemId, ItemType, ItemName, PlaybackMethod, ClientName, DeviceName, PlayDuration) VALUES ${values}`;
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
        `Offline playback import failed (${response.status}): ${await response.text()}`,
        502,
      );
    }

    const result: unknown = await response.json();
    if (
      !result || typeof result !== "object" || !("message" in result) ||
      typeof result.message !== "string" ||
      !result.message.toLowerCase().includes("query executed")
    ) {
      const message = result && typeof result === "object" &&
          "message" in result && typeof result.message === "string"
        ? result.message
        : "Playback Reporting did not confirm the offline import.";
      throw new JellyfinProxyError(message, 502);
    }

    return json({ message: result.message });
  } catch (error) {
    const status = error instanceof JellyfinProxyError ? error.status : 500;
    const message = error instanceof Error
      ? error.message
      : "Offline playback import failed.";
    console.error("[Playback Reporting] Offline import failed", error);
    return json({ error: message }, { status });
  }
};
