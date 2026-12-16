import { JELLYFIN_REWIND_DATA_DIR } from "$app/env/private";
import { version } from "$app/env";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  CounterSources,
  Listen,
  type FullRewindReport,
  type JellyfinResponse_SystemInfoPublic,
  type LightRewindReport,
  type ListenQueryRow,
  type ProcessingResults,
  type RewindReport,
} from "$lib/types";
import { createProcessingState } from "$lib/jellyfin/queries/local/processing/values";
import {
  fetchAsJellyfinServer,
  getAuthenticatedUser,
  getJellyfinEndpoint,
  JellyfinProxyError,
} from "$lib/server/jellyfin";
import { getDayOfYear } from "$lib/utility/other";
import { processingResultToRewindReport } from "$lib/utility/convert";
import { normalizeArchivedReport } from "$lib/utility/rewindReportStorage";

type GenerateContext = {
  authorization: string;
  year: number;
  onProgress?: (progress: number, message: string) => void;
};

async function fetchJellyfin(
  authorization: string,
  path: string,
): Promise<unknown> {
  const response = await fetch(getJellyfinEndpoint(path), {
    headers: { Authorization: authorization },
  });
  if (!response.ok) {
    throw new JellyfinProxyError(
      `Jellyfin request failed (${response.status}).`,
      response.status === 401 ? 401 : 502,
    );
  }
  return await response.json();
}

async function getItemsBatched(
  authorization: string,
  route: (startIndex: number, limit: number) => string,
  batchSize = 200,
) {
  const items: unknown[] = [];
  let previousCount = 0;
  while (true) {
    const payload = await fetchJellyfin(
      authorization,
      route(previousCount, batchSize),
    );
    if (
      !payload ||
      typeof payload !== "object" ||
      !("Items" in payload) ||
      !Array.isArray(payload.Items)
    ) {
      throw new JellyfinProxyError(
        "Jellyfin returned an invalid library response.",
        502,
      );
    }
    const batch = payload.Items;
    items.push(...batch);
    if (batch.length === 0 || items.length === previousCount) break;
    previousCount = items.length;
  }
  return items;
}

async function queryPlaybackReporting(
  userId: string,
  year: number,
): Promise<ListenQueryRow[]> {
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
  const startDate = `${year}-01-01`;
  const endDate = `${year + 1}-01-01`;
  const query =
    `SELECT ${columns.join(", ")} FROM PlaybackActivity WHERE DateCreated >= '${startDate}' AND DateCreated < '${endDate}' AND UserId = '${userId}' AND ItemType='Audio'`;

  try {
    const response = await fetchAsJellyfinServer(
      `user_usage_stats/submit_custom_query?stamp=${Date.now()}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ CustomQueryString: query }),
      },
    );
    if (!response.ok) return [];
    const payload: unknown = await response.json();
    if (
      !payload ||
      typeof payload !== "object" ||
      !("results" in payload) ||
      !Array.isArray(payload.results)
    ) {
      return [];
    }
    const resultColumns =
      "colums" in payload && Array.isArray(payload.colums)
        ? payload.colums
        : "columns" in payload && Array.isArray(payload.columns)
        ? payload.columns
        : undefined;
    if (!resultColumns) return [];

    return payload.results.flatMap((row) => {
      if (!Array.isArray(row)) return [];
      const item: Record<string, unknown> = {};
      resultColumns.forEach((column, index) => {
        if (typeof column !== "string") return;
        const cell: unknown = row[index];
        item[column] =
          column === "PlayDuration"
            ? Number(cell)
            : column === "DateCreated" && typeof cell === "string"
            ? new Date(`${cell.replace(" ", "T")}Z`)
            : cell;
      });
      if (typeof item.rowid !== "string" && typeof item.rowid !== "number") {
        return [];
      }
      return [{
        rowid: String(item.rowid),
        ItemId: String(item.ItemId ?? ""),
        UserId: userId,
        ItemName: String(item.ItemName ?? ""),
        DateCreated: item.DateCreated instanceof Date
          ? item.DateCreated
          : new Date(String(item.DateCreated)),
        PlayDuration: Number(item.PlayDuration ?? 0),
        DeviceName: String(item.DeviceName ?? ""),
        ClientName: String(item.ClientName ?? ""),
        PlaybackMethod: String(item.PlaybackMethod ?? ""),
      }];
    });
  } catch (error) {
    console.warn("[Server Rewind] Playback Reporting query unavailable", error);
    return [];
  }
}

function increaseListenTime(
  state: ReturnType<typeof createProcessingState>,
  listen: Listen,
) {
  const month = listen.dateCreated.getMonth().toString();
  const dayOfMonth = listen.dateCreated.getDate().toString();
  const dayOfWeek = listen.dateCreated.getDay().toString();
  const hour = listen.dateCreated.getHours().toString();
  const dayOfYear = getDayOfYear(listen.dateCreated).toString();
  const delta = {
    fullPlays: listen.isFullPlay ? 1 : 0,
    partialSkips: listen.isPartialSkip ? 1 : 0,
    fullSkips: listen.isSkip ? 1 : 0,
    listenDuration: listen.playDuration,
    listens: new Set([listen.rowId ?? ""]),
  };

  for (const [cache, key] of [
    [state.monthOfYearCache, month],
    [state.dayOfWeekCache, dayOfWeek],
    [state.dayOfMonthCache, dayOfMonth],
    [state.hourOfDayCache, hour],
    [state.dayOfYearCache, dayOfYear],
  ] as const) {
    cache.setAndGetKey(key, () => null);
    cache.count(key, CounterSources.PLAYBACK_REPORTING, delta);
  }
}

function jellyfinPlayCount(item: unknown, year: number) {
  if (!item || typeof item !== "object") return 0;
  const record = item as Record<string, unknown>;
  const userData =
    record.UserData && typeof record.UserData === "object"
      ? record.UserData as Record<string, unknown>
      : undefined;
  const lastPlayed = userData?.LastPlayedDate;
  const count = typeof userData?.PlayCount === "number"
    ? userData.PlayCount
    : 0;
  if (
    typeof lastPlayed === "string" &&
    new Date(lastPlayed).getFullYear() < year
  ) {
    return count;
  }
  return 0;
}

function getReportDirectory() {
  return resolve(JELLYFIN_REWIND_DATA_DIR?.trim() || "data/rewind-reports");
}

async function loadPreviousReport(
  userId: string,
  year: number,
): Promise<FullRewindReport | LightRewindReport | undefined> {
  const safeUserId = userId.toLowerCase().replace(/[^a-f0-9]/g, "");
  const path = resolve(getReportDirectory(), `${safeUserId}-${year}.json`);
  try {
    const report = JSON.parse(await readFile(path, "utf8")) as unknown;
    if (
      report &&
      typeof report === "object" &&
      "year" in report &&
      "user" in report &&
      typeof report.user === "object" &&
      report.user &&
      "id" in report.user
    ) {
      const normalized = normalizeArchivedReport(
        report as FullRewindReport["jellyfinRewindReport"] |
          LightRewindReport["jellyfinRewindReport"],
      );
      return {
        jellyfinRewindReport: normalized,
      } as unknown as FullRewindReport | LightRewindReport;
    }
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
      console.warn("[Server Rewind] Could not load previous report", error);
    }
  }
  return undefined;
}

export async function generateServerRewind(
  context: GenerateContext,
): Promise<RewindReport> {
  context.onProgress?.(5, "Validating Jellyfin session");
  const user = await getAuthenticatedUser(context.authorization);
  const state = createProcessingState();

  context.onProgress?.(10, "Fetching server information");
  const serverPayload = await fetchJellyfin(
    context.authorization,
    "System/Info/Public",
  ) as JellyfinResponse_SystemInfoPublic;

  const librariesPayload = await fetchJellyfin(
    context.authorization,
    `UserViews?userId=${encodeURIComponent(user.id)}`,
  );
  if (
    !librariesPayload ||
    typeof librariesPayload !== "object" ||
    !("Items" in librariesPayload) ||
    !Array.isArray(librariesPayload.Items)
  ) {
    throw new JellyfinProxyError(
      "Jellyfin returned an invalid library response.",
      502,
    );
  }
  const libraries = librariesPayload.Items.filter((library) =>
    library && typeof library === "object" &&
    "CollectionType" in library &&
    library.CollectionType === "music" &&
    "Id" in library &&
    typeof library.Id === "string"
  ) as Array<{ Id: string; Name: string }>;
  if (libraries.length === 0) {
    throw new JellyfinProxyError(
      "No music libraries are visible to the signed-in user.",
      404,
    );
  }

  context.onProgress?.(15, "Fetching music library data");
  let libraryIndex = 0;
  for (const library of libraries) {
    libraryIndex++;
    context.onProgress?.(
      15 + Math.round((libraryIndex - 1) / libraries.length * 25),
      `Fetching library ${libraryIndex} of ${libraries.length}`,
    );
    const tracks = await getItemsBatched(
      context.authorization,
      (start, limit) =>
        `Users/${encodeURIComponent(user.id)}/Items?ParentId=${encodeURIComponent(library.Id)}&includeItemTypes=Audio&recursive=true&fields=Genres,AudioInfo,ParentId,Ak&enableImageTypes=Primary&startIndex=${start}&limit=${limit}`,
    ) as Array<Record<string, unknown>>;
    const albums = await getItemsBatched(
      context.authorization,
      (start, limit) =>
        `Users/${encodeURIComponent(user.id)}/Items?ParentId=${encodeURIComponent(library.Id)}&includeItemTypes=MusicAlbum&recursive=true&fields=Genres,AudioInfo,ParentId,Ak&enableImageTypes=Primary&startIndex=${start}&limit=${limit}`,
    ) as Array<Record<string, unknown>>;
    const artists = await getItemsBatched(
      context.authorization,
      (start, limit) =>
        `Users/${encodeURIComponent(user.id)}/Items?ParentId=${encodeURIComponent(library.Id)}&includeItemTypes=MusicArtist&recursive=true&fields=Genres,AudioInfo,ParentId,Ak&enableImageTypes=Primary&startIndex=${start}&limit=${limit}`,
    ) as Array<Record<string, unknown>>;
    const performingArtists = await getItemsBatched(
      context.authorization,
      (start, limit) =>
        `Artists?parentId=${encodeURIComponent(library.Id)}&userId=${encodeURIComponent(user.id)}&fields=BasicSyncInfo,Genres&enableImageTypes=Primary,Backdrop,Banner,Thumb&recursive=true&startIndex=${start}&limit=${limit}`,
    ) as Array<Record<string, unknown>>;
    const albumArtists = await getItemsBatched(
      context.authorization,
      (start, limit) =>
        `Artists/AlbumArtists?userId=${encodeURIComponent(user.id)}&fields=BasicSyncInfo,Genres&enableImageTypes=Primary,Backdrop,Banner,Thumb&recursive=true&startIndex=${start}&limit=${limit}`,
    ) as Array<Record<string, unknown>>;
    const genres = await getItemsBatched(
      context.authorization,
      (start, limit) =>
        `Genres?parentId=${encodeURIComponent(library.Id)}&userId=${encodeURIComponent(user.id)}&fields=ItemCounts&recursive=true&enableImageTypes=Primary&startIndex=${start}&limit=${limit}`,
    ) as Array<Record<string, unknown>>;

    for (const album of albums) {
      const id = String(album.Id ?? "");
      if (!id) continue;
      state.albumsCache.setAndGetKey(id, () => ({
        id,
        name: String(album.Name ?? "Unknown Album"),
        year: typeof album.PremiereDate === "string"
          ? new Date(album.PremiereDate).getFullYear()
          : null,
        artists: Array.isArray(album.ArtistItems)
          ? album.ArtistItems.flatMap((artist) =>
            artist && typeof artist === "object" && "Id" in artist
              ? [String(artist.Id)]
              : []
          )
          : [],
        albumArtists: Array.isArray(album.AlbumArtists)
          ? album.AlbumArtists.flatMap((artist) =>
            artist && typeof artist === "object" && "Id" in artist
              ? [String(artist.Id)]
              : []
          )
          : [],
        imageTag: String(
          album.ImageTags && typeof album.ImageTags === "object" &&
              "Primary" in album.ImageTags
            ? album.ImageTags.Primary ?? ""
            : "",
        ),
        imageBlur: undefined,
        lastPlayed: typeof album.UserData === "object" &&
            album.UserData &&
            "LastPlayedDate" in album.UserData &&
            typeof album.UserData.LastPlayedDate === "string"
          ? new Date(album.UserData.LastPlayedDate)
          : null,
      }));
      const playCount = jellyfinPlayCount(album, context.year);
      state.albumsCache.count(id, CounterSources.JELLYFIN, {
        fullPlays: playCount,
        listenDuration: 0,
      });
    }

    for (const artist of [...artists, ...performingArtists, ...albumArtists]) {
      const id = String(artist.Id ?? "");
      if (!id) continue;
      state.artistCache.setAndGetKey(id, () => ({
        id,
        name: String(artist.Name ?? "Unknown Artist"),
        imageTag: String(
          artist.ImageTags && typeof artist.ImageTags === "object" &&
              "Primary" in artist.ImageTags
            ? artist.ImageTags.Primary ?? ""
            : "",
        ),
        imageBlur: undefined,
        backdropTag: undefined,
        backdropBlur: undefined,
        lastPlayed: typeof artist.UserData === "object" &&
            artist.UserData &&
            "LastPlayedDate" in artist.UserData &&
            typeof artist.UserData.LastPlayedDate === "string"
          ? new Date(artist.UserData.LastPlayedDate)
          : null,
      }));
      state.artistCache.count(id, CounterSources.JELLYFIN, {
        fullPlays: jellyfinPlayCount(artist, context.year),
      });
    }

    for (const genre of genres) {
      const id = String(genre.Id ?? "");
      if (!id) continue;
      state.genresCache.setAndGetKey(id, () => ({
        id,
        name: String(genre.Name ?? "Unknown Genre"),
      }));
      state.genresCache.count(id, CounterSources.JELLYFIN, {
        fullPlays: jellyfinPlayCount(genre, context.year),
      });
    }

    for (const track of tracks) {
      const id = String(track.Id ?? "");
      if (!id) continue;
      const artistItems = Array.isArray(track.ArtistItems)
        ? track.ArtistItems
        : [];
      const albumArtistItems = Array.isArray(track.AlbumArtists)
        ? track.AlbumArtists
        : [];
      const genreItems = Array.isArray(track.GenreItems)
        ? track.GenreItems
        : [];
      const userData =
        track.UserData && typeof track.UserData === "object"
          ? track.UserData as Record<string, unknown>
          : {};
      if (userData.IsFavorite === true) state.favorites.v++;
      const duration = typeof track.RunTimeTicks === "number"
        ? Math.ceil(track.RunTimeTicks / 10_000_000)
        : 0;
      const processedTrack = {
        id,
        name: String(track.Name ?? "Unknown Track"),
        year: typeof track.PremiereDate === "string"
          ? new Date(track.PremiereDate).getFullYear()
          : null,
        albumId: typeof track.AlbumId === "string"
          ? track.AlbumId
          : undefined,
        artists: artistItems.flatMap((artist) =>
          artist && typeof artist === "object" && "Id" in artist
            ? [String(artist.Id)]
            : []
        ),
        albumArtists: albumArtistItems.flatMap((artist) =>
          artist && typeof artist === "object" && "Id" in artist
            ? [String(artist.Id)]
            : []
        ),
        duration,
        favorite: userData.IsFavorite === true,
        lastPlayed: typeof userData.LastPlayedDate === "string"
          ? new Date(userData.LastPlayedDate)
          : null,
        genres: genreItems.flatMap((genre) =>
          genre && typeof genre === "object" && "Id" in genre
            ? [String(genre.Id)]
            : []
        ),
        imageTag: String(
          track.ImageTags && typeof track.ImageTags === "object" &&
              "Primary" in track.ImageTags
            ? track.ImageTags.Primary ?? ""
            : "",
        ),
        imageBlur: undefined,
      };
      state.tracksCache.setAndGetValue(id, () => processedTrack);

      const playCount = jellyfinPlayCount(track, context.year);
      const delta = {
        fullPlays: playCount,
        listenDuration: duration * playCount,
      };
      state.generalCounter.v.applyDelta(CounterSources.JELLYFIN, delta);
      state.tracksCache.count(id, CounterSources.JELLYFIN, delta);
      if (processedTrack.albumId) {
        state.albumsCache.count(
          processedTrack.albumId,
          CounterSources.JELLYFIN,
          delta,
        );
      }
      for (
        const artistId of new Set([
          ...processedTrack.artists,
          ...processedTrack.albumArtists,
        ])
      ) {
        state.artistCache.count(
          artistId,
          CounterSources.JELLYFIN,
          delta,
        );
      }
      for (const genreId of processedTrack.genres) {
        state.genresCache.count(
          genreId,
          CounterSources.JELLYFIN,
          delta,
        );
      }
    }
  }

  context.onProgress?.(45, "Processing playback history");
  const listens = await queryPlaybackReporting(user.id, context.year);
  let matchedListenCount = 0;
  for (let listenIndex = 0; listenIndex < listens.length; listenIndex++) {
    const rawListen = listens[listenIndex];
    if (listenIndex % 250 === 0) {
      context.onProgress?.(
        45 + Math.round(listens.length > 0
          ? listenIndex / listens.length * 35
          : 35),
        `Processing listening history (${listenIndex} of ${listens.length})`,
      );
    }
    const track = state.tracksCache.get(rawListen.ItemId);
    if (!track) {
      state.skipped.v++;
      continue;
    }
    const listen = state.listensCache.setAndGetValue(
      rawListen.rowid ?? "",
      () => new Listen(rawListen, track),
    ) as unknown as Listen;
    const delta = {
      fullPlays: listen.isFullPlay ? 1 : 0,
      partialSkips: listen.isPartialSkip ? 1 : 0,
      fullSkips: listen.isSkip ? 1 : 0,
      listenDuration: listen.playDuration,
      listens: new Set([listen.rowId ?? ""]),
    };
    state.generalCounter.v.applyDelta(
      CounterSources.PLAYBACK_REPORTING,
      delta,
    );
    state.tracksCache.count(
      track.id,
      CounterSources.PLAYBACK_REPORTING,
      delta,
    );
    if (track.albumId) {
      state.albumsCache.count(
        track.albumId,
        CounterSources.PLAYBACK_REPORTING,
        delta,
      );
    }
    for (const artistId of new Set([...track.artists, ...track.albumArtists])) {
      state.artistCache.count(
        artistId,
        CounterSources.PLAYBACK_REPORTING,
        delta,
      );
    }
    for (const genreId of track.genres) {
      state.genresCache.count(
        genreId,
        CounterSources.PLAYBACK_REPORTING,
        delta,
      );
    }
    state.deviceCache.setAndGetKey(listen.deviceName, () => null);
    state.deviceCache.count(
      listen.deviceName,
      CounterSources.PLAYBACK_REPORTING,
      delta,
    );
    state.clientCache.setAndGetKey(listen.clientName, () => null);
    state.clientCache.count(
      listen.clientName,
      CounterSources.PLAYBACK_REPORTING,
      delta,
    );
    const combinedKey = `${listen.deviceName} - ${listen.clientName}`;
    state.combinedDeviceClientCache.setAndGetKey(combinedKey, () => ({
      device: listen.deviceName,
      client: listen.clientName,
    }));
    state.combinedDeviceClientCache.count(
      combinedKey,
      CounterSources.PLAYBACK_REPORTING,
      delta,
    );
    const playbackMethodKey = listen.playbackMethod === "DirectPlay"
      ? "directPlay"
      : /Transcode/.test(listen.playbackMethod)
      ? "transcode"
      : "directStream";
    state.playbackCache.setAndGetKey(playbackMethodKey, () => null);
    state.playbackCache.count(
      playbackMethodKey,
      CounterSources.PLAYBACK_REPORTING,
      delta,
    );
    state.listensCache.count(listen.rowId ?? "", CounterSources.PLAYBACK_REPORTING, {
      ...delta,
      listens: undefined,
    });
    increaseListenTime(state, listen);
    if (!track.lastPlayed || track.lastPlayed < listen.dateCreated) {
      track.lastPlayed = listen.dateCreated;
      state.tracksCache.updateData(track.id, () => track);
    }
    matchedListenCount++;
  }

  context.onProgress?.(82, "Preparing rewind rankings");
  const processingResult: ProcessingResults = {
    generalCounter: state.generalCounter.v,
    dayOfMonth: state.dayOfMonthCache,
    monthOfYear: state.monthOfYearCache,
    dayOfWeek: state.dayOfWeekCache,
    hourOfDay: state.hourOfDayCache,
    dayOfYear: state.dayOfYearCache,
    favorites: state.favorites.v,
    skipped: state.skipped.v,
    artistCache: state.artistCache,
    tracksCache: state.tracksCache,
    albumsCache: state.albumsCache,
    genresCache: state.genresCache,
    listensCache: state.listensCache,
    deviceCache: state.deviceCache,
    clientCache: state.clientCache,
    combinedDeviceClientCache: state.combinedDeviceClientCache,
    playbackCache: state.playbackCache,
  };

  const previousReport = await loadPreviousReport(
    user.id,
    context.year - 1,
  );
  context.onProgress?.(90, "Generating your rewind report");
  const conversion = await processingResultToRewindReport(
    processingResult,
    {
      year: context.year,
      playbackReportingAvailable: matchedListenCount > 0,
      oldReport: previousReport,
      user,
      serverInfo: serverPayload,
      publicAddress: getJellyfinEndpoint("").origin,
      commit: version,
    },
  );
  if (!conversion.success) {
    throw new JellyfinProxyError(
      conversion.reason,
      500,
    );
  }
  context.onProgress?.(98, "Saving rewind report");
  return conversion.data;
}
