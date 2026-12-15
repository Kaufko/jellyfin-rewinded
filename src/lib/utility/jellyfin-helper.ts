import { decode as decodeBlurhash } from "blurhash";
import { dev } from "$app/env";
import jellyfin from "../jellyfin/index.ts";
import {
  PlaybackReportingIssueAction,
  type PlaybackReportingSetupCheckResult,
} from "../types.ts";

export function loadImage(
  elements: any[],
  imageInfo: { blurhash: any; primaryTag: any; parentItemId: any },
  type = `track`,
  isDarkMode = true,
) {
  if (!Array.isArray(elements)) {
    elements = [elements];
  }

  elements = elements.filter((element: any) => !!element);

  const blurhash = imageInfo?.blurhash;
  const primaryTag = imageInfo?.primaryTag;
  const parentItemId = imageInfo?.parentItemId;
  const resolution = 256;

  if (blurhash) {
    const dataUri = blurhashToDataURI(blurhash);
    elements.forEach((element: { src: string }) => {
      element.src = dataUri;
    });
  } else {
    console.warn(`No blurhash found for item`);
    elements.forEach((element: { src: string }) => {
      switch (type) {
        case `track`:
          element.src = `/media/TrackPlaceholder${
            isDarkMode ? `-dark` : ``
          }.png`;
          break;
        case `artist`:
          element.src = `/media/ArtistPlaceholder${
            isDarkMode ? `-dark` : ``
          }.png`;
          break;
        case `album`:
          element.src = `/media/AlbumPlaceholder${
            isDarkMode ? `-dark` : ``
          }.png`;
          break;

        default:
          break;
      }
    });
  }

  if (parentItemId || type === `user`) {
    let url =
      jellyfin.apiUrl(
        `Items/${parentItemId}/Images/Primary?MaxWidth=${resolution}&MaxHeight=${resolution}`,
      );

    if (type === `user`) {
      url =
        jellyfin.apiUrl(
          `Users/${parentItemId}/Images/Primary?MaxWidth=${resolution}&MaxHeight=${resolution}`,
        );
    }

    if (primaryTag) {
      url += `&tag=${primaryTag}`;
    }

    fetch(url, {
      method: `GET`,
      headers: {
        Authorization: jellyfin.header ?? "",
      },
    })
      .then((response) => {
        if (response.ok) {
          const contentType = response.headers.get(`content-type`);
          if (contentType && contentType.includes(`image`)) {
            return response.blob();
          }
        }
      })
      .then((blob) => {
        if (blob) {
          const objectUrl = URL.createObjectURL(blob);
          elements.forEach((element: { src: string }) => {
            element.src = objectUrl;
          });
        }
      });
  } else {
    console.warn(`No primary image found for item`);
    elements.forEach((element: { src: string }) => {
      switch (type) {
        case `track`:
          element.src = `/media/TrackPlaceholder${
            isDarkMode ? `-dark` : ``
          }.png`;
          break;
        case `artist`:
          element.src = `/media/ArtistPlaceholder${
            isDarkMode ? `-dark` : ``
          }.png`;
          break;
        case `album`:
          element.src = `/media/AlbumPlaceholder${
            isDarkMode ? `-dark` : ``
          }.png`;
          break;
        case `user`:
          element.src = `/media/ArtistPlaceholder${
            isDarkMode ? `-dark` : ``
          }.png`;
          break;

        default:
          break;
      }
    });
  }
}

export async function loadAudio(
  element: HTMLAudioElement,
  audioInfo: { id: string },
) {
  // check if audio element is already loaded/playing
  if (element.src) {
    element.pause();
    element.removeAttribute(`src`);
  }

  if (!jellyfin.userId || !jellyfin.token) {
    throw new Error("Sign in to Jellyfin before playing audio.");
  }

  const params = new URLSearchParams({
    "UserId": jellyfin.userId,
    "DeviceId": jellyfin.deviceProfile.deviceId,
    "api_key": jellyfin.token,
    "Container":
      `opus,webm|opus,mp3,aac,m4a|aac,m4b|aac,flac,webma,webm|webma,wav,ogg`, // limit to mp3 for best support
    "TranscodingContainer": `ts`,
    "TranscodingProtocol": `hls`,
    "AudioCodec": `aac`,
    "EnableRedirection": `true`,
    "EnableRemoteMedia": `true`,
  });

  const metadataLoaded = new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      element.removeEventListener(`loadedmetadata`, onLoadedMetadata);
      element.removeEventListener(`error`, onError);
    };
    const onLoadedMetadata = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error(`Unable to load audio metadata.`));
    };

    element.addEventListener(`loadedmetadata`, onLoadedMetadata, {
      once: true,
    });
    element.addEventListener(`error`, onError, { once: true });
  });

  element.src = `${jellyfin.apiUrl(`Audio/${encodeURIComponent(audioInfo.id)}/universal`)}?${params}`;
  element.load();
  await metadataLoaded;

  const startTime = element.duration * 0.25;
  if (!Number.isFinite(startTime) || startTime <= 0) {
    throw new Error(`Unable to determine audio duration for quarter-start playback.`);
  }

  await new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      element.removeEventListener(`seeked`, onSeeked);
      element.removeEventListener(`error`, onError);
    };
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error(`Unable to seek audio to its quarter point.`));
    };

    element.addEventListener(`seeked`, onSeeked, { once: true });
    element.addEventListener(`error`, onError, { once: true });
    try {
      element.currentTime = startTime;
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

// a "group" is something that doesn't reference a specific track, e.g. an album, artist, playlist, genre, etc.
export function loadTracksForGroup(
  groupId: string,
  groupType: `artist` | `album` | `genre` | `playlist`,
) {
  let url = ``;

  switch (groupType) {
    case `artist`:
      url =
        jellyfin.apiUrl(
          `Users/${jellyfin.userId}/Items?ArtistIds=${groupId}&Filters=IsNotFolder&Recursive=true&SortBy=PlayCount&MediaTypes=Audio&Limit=20&Fields=Chapters&ExcludeLocationTypes=Virtual&EnableTotalRecordCount=false&CollapseBoxSetItems=false`,
        );
      break;
    case `album`:
      url =
        jellyfin.apiUrl(
          `Users/${jellyfin.userId}/Items?ParentId=${groupId}&Filters=IsNotFolder&Recursive=true&SortBy=PlayCount&MediaTypes=Audio&Limit=20&Fields=Chapters&ExcludeLocationTypes=Virtual&EnableTotalRecordCount=false&CollapseBoxSetItems=false`,
        );
      break;
    case `genre`:
      url =
        jellyfin.apiUrl(
          `Users/${jellyfin.userId}/Items?GenreIds=${groupId}&Filters=IsNotFolder&Recursive=true&SortBy=PlayCount&MediaTypes=Audio&Limit=20&Fields=Chapters&ExcludeLocationTypes=Virtual&EnableTotalRecordCount=false&CollapseBoxSetItems=false`,
        );
      break;
    case `playlist`:
      url =
        jellyfin.apiUrl(
          `Users/${jellyfin.userId}/Items?ParentId=${groupId}&Filters=IsNotFolder&Recursive=true&SortBy=PlayCount&MediaTypes=Audio&Limit=20&Fields=Chapters&ExcludeLocationTypes=Virtual&EnableTotalRecordCount=false&CollapseBoxSetItems=false`,
        );
      break;

    default:
      break;
  }
  return fetch(url, {
    method: `GET`,
    headers: {
      Authorization: jellyfin.header ?? "",
    },
  })
    .then((response) => {
      if (response.ok) {
        return response.json();
      }
    })
    .then((json) => {
      return json.Items;
    });
}

export async function searchItemsByName(
  searchTerm: string,
  itemType: "Audio" | "MusicArtist",
): Promise<unknown[]> {
  if (!jellyfin.userId) {
    throw new Error("Sign in to Jellyfin before searching for monthly plays.");
  }

  const query = new URLSearchParams({
    SearchTerm: searchTerm,
    IncludeItemTypes: itemType,
    Recursive: "true",
    Limit: "50",
  });
  const response = await fetch(
    jellyfin.apiUrl(
      `Users/${encodeURIComponent(jellyfin.userId)}/Items?${query}`,
    ),
    {
      method: "GET",
      headers: { Authorization: jellyfin.header ?? "" },
    },
  );
  if (!response.ok) {
    throw new Error(`Jellyfin item search failed (${response.status}).`);
  }

  const result: unknown = await response.json();
  if (
    !result || typeof result !== "object" || !("Items" in result) ||
    !Array.isArray(result.Items)
  ) {
    throw new Error("Jellyfin returned an invalid item search result.");
  }
  return result.Items;
}

export async function checkIfPlaybackReportingInstalled(): Promise<
  PlaybackReportingSetupCheckResult["setup"]
> {
  const setup = await requestPlaybackReportingSetup();
  return setup.setup;
}

// requires administrator account
export async function installPlaybackReportingPlugin() {
  const response = await fetch(
    jellyfin.apiUrl(
      "Packages/Installed/Playback%20Reporting?AssemblyGuid=5c53438191a343cb907a35aa02eb9d2c",
    ),
    {
      method: `POST`,
      headers: {
        Authorization: jellyfin.header ?? "",
      },
    },
  );

  if (response.status === 204) {
    return true;
  } else {
    throw new Error(
      `Couldn't install Playback Reporting plugin! ${await response.text()}`,
    );
  }
}

// requires administrator account
export async function enablePlaybackReportingPlugin(
  setup: PlaybackReportingSetupCheckResult["setup"],
) {
  // TODO change these fallback values to the ones for Jellyfin 10.11
  const response = await fetch(
    jellyfin.apiUrl(`Plugins/${
      setup?.id ?? `5c53438191a343cb907a35aa02eb9d2c`
    }/${setup?.version ?? 16}/Enable`),
    {
      method: `POST`,
      headers: {
        Authorization: jellyfin.header ?? "",
      },
    },
  );

  if (response.status === 204) {
    return true;
  } else {
    throw new Error(
      `Couldn't enable Playback Reporting plugin! ${await response.text()}`,
    );
  }
}

// requires administrator account
export async function updatePlaybackReportingSettings(settings: any) {
  const response = await fetch(
    jellyfin.apiUrl("System/Configuration/playback_reporting"),
    {
      method: `POST`,
      headers: {
        Authorization: jellyfin.header ?? "",
        "Content-Type": `application/json`,
      },
      body: JSON.stringify(settings),
    },
  );
  return response.status === 204;
}

// requires admin permissions
export async function fetchDevices() {
  const response = await fetch(
    jellyfin.apiUrl("Devices"),
    {
      method: `GET`,
      headers: {
        Authorization: jellyfin.header ?? "",
        "Content-Type": `application/json`,
      },
    },
  );
  return await response.json();
}

// requires admin permissions
export async function shutdownServer() {
  const response = await fetch(
    jellyfin.apiUrl("System/Shutdown"),
    {
      method: `POST`,
      headers: {
        Authorization: jellyfin.header ?? "",
      },
    },
  );
  return response.ok;
}

// requires admin permissions
export async function restartServer() {
  const response = await fetch(
    jellyfin.apiUrl("System/Restart"),
    {
      method: `POST`,
      headers: {
        Authorization: jellyfin.header ?? "",
      },
    },
  );
  return response.ok;
}

export function blurhashToDataURI(blurhash: string) {
  const pixels = decodeBlurhash(blurhash, 256, 256);
  const ctx = document.createElement(`canvas`).getContext(`2d`);
  if (!ctx) {
    console.error(`Couldn't create canvas context for blurhash decoding`);
    return ``;
  }
  const imageData = ctx.createImageData(256, 256);
  imageData.data.set(pixels);
  ctx.putImageData(imageData, 0, 0);
  return ctx.canvas.toDataURL();
}

function inspectPlaybackReportingSetup(
  playbackReportingSetup: PlaybackReportingSetupCheckResult["setup"],
): PlaybackReportingIssueAction {
  if (!playbackReportingSetup?.installed) {
    return PlaybackReportingIssueAction.INSTALL_PLUGIN;
  } else if (playbackReportingSetup.restartRequired) {
    return PlaybackReportingIssueAction.RESTART_SERVER;
  } else if (playbackReportingSetup.disabled) {
    return PlaybackReportingIssueAction.ENABLE_PLUGIN;
  } else if (
    playbackReportingSetup.version &&
    (playbackReportingSetup?.version ?? 0) < 16
  ) {
    return PlaybackReportingIssueAction.UPDATE_PLUGIN;
  } else if (
    Number(playbackReportingSetup.settings?.retentionInterval) !== -1 &&
    Number(playbackReportingSetup.settings?.retentionInterval) < 24
  ) {
    return PlaybackReportingIssueAction.RETENTION_SHORT;
  } else if (
    playbackReportingSetup.ignoredUsers?.some((user: { id: string }) =>
      user.id === jellyfin.userId
    )
  ) {
    return PlaybackReportingIssueAction.USER_IGNORED;
  }

  return PlaybackReportingIssueAction.CONFIGURED_CORRECTLY;

  // return inspection;
}

export async function checkPlaybackReportingSetup(
  previousResult?: PlaybackReportingSetupCheckResult,
) {
  let result: PlaybackReportingSetupCheckResult = {
    checked: false,
    issue: PlaybackReportingIssueAction.CONFIGURED_CORRECTLY,
    setup: undefined,
    checkAttempts: previousResult?.checkAttempts ?? 0,
  };
  try {
    const setupResult = await requestPlaybackReportingSetup();
    result.setup = setupResult.setup;
    result.offlineImportAvailable = setupResult.offlinePlaybackAvailable;
    result.issue = inspectPlaybackReportingSetup(setupResult.setup);
    result.checked = true;
    if (dev) {
      console.info(`[Playback Reporting] Setup result:`, setupResult);
    }
  } catch (err) {
    console.error(
      `Failed to check the playback reporting setup: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
    result.checkAttempts++;
    if (result.checkAttempts <= 5) {
      return await new Promise<PlaybackReportingSetupCheckResult>((resolve) => {
        setTimeout(
          async () => resolve(await checkPlaybackReportingSetup(result)),
          5000,
        );
      });
    }
  }
  return result;
}

async function requestPlaybackReportingSetup(): Promise<{
  setup: PlaybackReportingSetupCheckResult["setup"];
  offlinePlaybackAvailable: boolean;
}> {
  const response = await fetch("/api/playback-reporting/setup", {
    headers: {
      Authorization: jellyfin.header ?? "",
    },
  });
  const result: unknown = await response.json();
  if (!response.ok) {
    const message = result && typeof result === "object" && "error" in result &&
        typeof result.error === "string"
      ? result.error
      : `Playback Reporting setup request failed (${response.status}).`;
    throw new Error(message);
  }
  if (
    !result || typeof result !== "object" || !("setup" in result) ||
    !("offlinePlaybackAvailable" in result)
  ) {
    throw new Error("The server returned an invalid Playback Reporting setup.");
  }

  return {
    setup: result.setup as PlaybackReportingSetupCheckResult["setup"],
    offlinePlaybackAvailable: result.offlinePlaybackAvailable === true,
  };
}
