import jellyfin from "$lib/jellyfin/index.ts";
import type { ListenQueryRow, Result } from "$lib/types.ts";
export default async () =>
  (await jellyfin.queryPlaybackReporting()) as Result<ListenQueryRow[]>;

// GROUP BY ItemId -- don't group so that we can filter out wrong durations
// LIMIT 200

export async function uploadOfflinePlaybackBatched(
  offlinePlays: ListenQueryRow[],
) {
  console.info(`Importing offline playback to server`);

  const userIds = [...new Set(offlinePlays.map((play) => play.UserId))];
  const validationResponse = await fetch("/api/playback-reporting/offline-import", {
    method: "POST",
    headers: {
      Authorization: jellyfin.header ?? "",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ userIds }),
  });
  if (!validationResponse.ok) {
    throw new Error(
      `Offline playback import rejected: ${
        await getOfflineImportError(validationResponse)
      }`,
    );
  }

  const batchSize = 100;
  for (
    let batchIndex = 0;
    batchIndex < Math.ceil(offlinePlays.length / batchSize);
    batchIndex++
  ) {
    console.info(`Importing batch`);
    await uploadOfflinePlayback(
      offlinePlays.slice(batchSize * batchIndex, batchSize * (batchIndex + 1)),
    );
  }
}

async function getOfflineImportError(response: Response) {
  const result: unknown = await response.json();
  return result && typeof result === "object" && "error" in result &&
      typeof result.error === "string"
    ? result.error
    : `Offline playback import failed (${response.status}).`;
}

async function uploadOfflinePlayback(offlinePlays: ListenQueryRow[]) {
  const response = await fetch("/api/playback-reporting/offline-import", {
    method: "POST",
    headers: {
      Authorization: jellyfin.header ?? "",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ plays: offlinePlays }),
  });
  if (!response.ok) {
    const message = await getOfflineImportError(response);
    console.error(
      `Error while importing offline playback to server:`,
      message,
    );
    throw new Error(
      `Error while importing offline playback to server: ${message}`,
    );
  }

  const result: { message?: string } = await response.json();
  if (result.message?.toLowerCase().includes("query executed")) {
    console.info(`Successfully imported offline playback to server`);
    return result;
  } else {
    console.error(
      `Error while importing offline playback to server:`,
      result.message,
    );
    throw new Error(
      `Error while importing offline playback to server: ${result.message ??
        "Playback Reporting did not confirm the import"}`,
    );
  }
}
