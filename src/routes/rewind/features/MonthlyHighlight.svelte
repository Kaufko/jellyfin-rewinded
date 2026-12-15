<script lang="ts">
  import { onMount } from "svelte";
  import { processingResult, rewindReport } from "$lib/globals";
  import type { FeatureProps, ProcessingResults } from "$lib/types";
  import { formatArtists } from "$lib/utility/format";
  import {
    loadImage,
    loadTracksForGroup,
    searchItemsByName,
  } from "$lib/utility/jellyfin-helper";

  const {
    monthIndex,
    monthlyHighlightType = "track",
    fadeToNextTrack,
  }: FeatureProps = $props();

  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];

  type MonthlyHighlightData = {
    trackName: string;
    trackArtists: string[];
    trackPlayCount: number;
    artistName: string;
    artistPlayCount: number;
    trackId?: string;
    artistId?: string;
    trackImage?: {
      parentItemId: string;
      primaryTag: string;
      blurhash: string;
    };
    artistImage?: {
      parentItemId: string;
      primaryTag: string;
      blurhash: string;
    };
  };

  type JellyfinTrack = {
    Id: string;
    Name: string;
    Artists: string[];
  };

  type JellyfinLibraryItem = {
    Id: string;
    Name: string;
    Artists?: string[];
  };

  let highlight = $state<MonthlyHighlightData | undefined>();
  let highlightImage = $state<HTMLImageElement | undefined>();
  let currentlyPlaying = $state<JellyfinTrack | undefined>();
  let playbackError = $state("");
  let metadataError = $state("");
  let metadataResolution: Promise<void> | undefined;

  function isJellyfinTrack(track: unknown): track is JellyfinTrack {
    return isJellyfinLibraryItem(track) && Array.isArray(track.Artists);
  }

  function isJellyfinLibraryItem(item: unknown): item is JellyfinLibraryItem {
    return typeof item === "object" && item !== null &&
      "Id" in item && typeof item.Id === "string" &&
      "Name" in item && typeof item.Name === "string" &&
      (!("Artists" in item) ||
        (Array.isArray(item.Artists) &&
          item.Artists.every((artist) => typeof artist === "string")));
  }

  function resolveMissingItemIds(): Promise<void> {
    if (metadataResolution) return metadataResolution;

    metadataResolution = (async () => {
      if (!highlight) return;

      if (monthlyHighlightType === "track" && !highlight.trackId) {
        const items = (await searchItemsByName(
          highlight.trackName,
          "Audio",
        )).filter(isJellyfinLibraryItem);
        const expectedArtists = new Set(
          highlight.trackArtists.map((artist) => artist.toLocaleLowerCase()),
        );
        const matchingTracks = items.filter((item) =>
          item.Name.toLocaleLowerCase() === highlight?.trackName
            .toLocaleLowerCase()
        );
        const track = matchingTracks.find((item) =>
          item.Artists?.some((artist) =>
            expectedArtists.has(artist.toLocaleLowerCase())
          )
        ) ?? matchingTracks[0];
        if (!track) {
          throw new Error(
            `Couldn't find "${highlight.trackName}" in the Jellyfin library.`,
          );
        }

        highlight = {
          ...highlight,
          trackId: track.Id,
          trackImage: {
            parentItemId: track.Id,
            primaryTag: "",
            blurhash: "",
          },
        };
      }

      if (monthlyHighlightType === "artist" && !highlight.artistId) {
        const items = (await searchItemsByName(
          highlight.artistName,
          "MusicArtist",
        )).filter(isJellyfinLibraryItem);
        const artist = items.find((item) =>
          item.Name.toLocaleLowerCase() === highlight?.artistName
            .toLocaleLowerCase()
        );
        if (!artist) {
          throw new Error(
            `Couldn't find "${highlight.artistName}" in the Jellyfin library.`,
          );
        }

        highlight = {
          ...highlight,
          artistId: artist.Id,
          artistImage: {
            parentItemId: artist.Id,
            primaryTag: "",
            blurhash: "",
          },
        };
      }
    })().catch((error: unknown) => {
      metadataError = error instanceof Error
        ? error.message
        : "Unable to resolve the saved monthly play in Jellyfin.";
      console.error("Unable to resolve monthly play metadata:", error);
    });

    return metadataResolution;
  }

  async function playHighlight() {
    if (!highlight) return;
    playbackError = "";
    currentlyPlaying = undefined;

    try {
      await resolveMissingItemIds();
      if (monthlyHighlightType === "track") {
        if (!highlight.trackId) {
          throw new Error("This saved monthly highlight has no track ID.");
        }
        await fadeToNextTrack({ id: highlight.trackId });
        return;
      }

      if (!highlight.artistId) {
        throw new Error("This saved monthly highlight has no artist ID.");
      }
      const tracks: unknown = await loadTracksForGroup(
        highlight.artistId,
        "artist",
      );
      if (!Array.isArray(tracks)) {
        throw new Error("Unable to load tracks for this artist.");
      }
      const playableTracks = tracks.filter(isJellyfinTrack);
      if (playableTracks.length === 0) {
        throw new Error("No playable tracks were found for this artist.");
      }

      const randomTrack = playableTracks[
        Math.floor(Math.random() * playableTracks.length)
      ];
      currentlyPlaying = randomTrack;
      await fadeToNextTrack({ id: randomTrack.Id });
    } catch (error) {
      playbackError = error instanceof Error
        ? error.message
        : "Unable to play this monthly highlight.";
      console.error("Unable to play monthly highlight:", error);
    }
  }

  export function onEnter() {
    void playHighlight();
  }

  export function onExit() {}

  $effect(() => {
    if (!highlightImage) return;
    const imageInfo = monthlyHighlightType === "track"
      ? highlight?.trackImage
      : highlight?.artistImage;
    const itemId = monthlyHighlightType === "track"
      ? highlight?.trackId
      : highlight?.artistId;
    loadImage(
      [highlightImage],
      {
        parentItemId: itemId ?? imageInfo?.parentItemId ?? "",
        primaryTag: imageInfo?.primaryTag ?? "",
        blurhash: imageInfo?.blurhash ?? "",
      },
      monthlyHighlightType,
    );
  });

  function getHighlightFromProcessingResult(
    result: ProcessingResults,
    reportYear: number,
  ): MonthlyHighlightData | undefined {
    if (monthIndex === undefined) return;

    const trackCounts = new Map<string, number>();
    const artistCounts = new Map<string, number>();

    for (const [, entry] of result.listensCache.entries) {
      const listen = entry.data;
      if (
        listen.dateCreated.getFullYear() !== reportYear ||
        listen.dateCreated.getMonth() !== monthIndex
      ) {
        continue;
      }

      const playCount = entry.counters.playbackReporting.fullPlays +
        entry.counters.playbackReporting.partialSkips;
      if (playCount === 0) continue;

      trackCounts.set(
        listen.itemId,
        (trackCounts.get(listen.itemId) ?? 0) + playCount,
      );

      const track = result.tracksCache.get(listen.itemId);
      if (!track) continue;
      for (const artistId of new Set([...track.artists, ...track.albumArtists])) {
        artistCounts.set(artistId, (artistCounts.get(artistId) ?? 0) + playCount);
      }
    }

    const topEntry = (counts: Map<string, number>) =>
      [...counts.entries()].sort((first, second) => second[1] - first[1])[0];
    const topTrack = topEntry(trackCounts);
    const topArtist = topEntry(artistCounts);
    if (!topTrack || !topArtist) return;

    const track = result.tracksCache.get(topTrack[0]);
    const artist = result.artistCache.get(topArtist[0]);
    if (!track || !artist) return;

    return {
      trackName: track.name,
      trackArtists: [...new Set([...track.artists, ...track.albumArtists])]
        .map((artistId) => result.artistCache.get(artistId)?.name)
        .filter((name): name is string => !!name),
      trackPlayCount: topTrack[1],
      artistName: artist.name,
      artistPlayCount: topArtist[1],
      trackId: topTrack[0],
      artistId: topArtist[0],
      trackImage: {
        parentItemId: topTrack[0],
        primaryTag: track.imageTag ?? "",
        blurhash: track.imageBlur ?? "",
      },
      artistImage: {
        parentItemId: topArtist[0],
        primaryTag: artist.imageTag ?? "",
        blurhash: artist.imageBlur ?? "",
      },
    };
  }

  onMount(() => {
    const result = $processingResult;
    const report = $rewindReport?.jellyfinRewindReport;
    const savedHighlight = report?.generalStats.monthlyHighlights?.find(
      (entry) => entry.month === monthIndex,
    );
    const resultHighlight = result && report?.year !== undefined
      ? getHighlightFromProcessingResult(result, report.year)
      : undefined;

    if (savedHighlight) {
      highlight = {
        ...savedHighlight,
        trackId: savedHighlight.trackId ?? resultHighlight?.trackId,
        artistId: savedHighlight.artistId ?? resultHighlight?.artistId,
        trackImage: savedHighlight.trackImage?.parentItemId
          ? savedHighlight.trackImage
          : resultHighlight?.trackImage ?? savedHighlight.trackImage,
        artistImage: savedHighlight.artistImage?.parentItemId
          ? savedHighlight.artistImage
          : resultHighlight?.artistImage ?? savedHighlight.artistImage,
      };
      void resolveMissingItemIds();
      return;
    }

    highlight = resultHighlight;
    void resolveMissingItemIds();
  });
</script>

{#if monthIndex !== undefined && highlight}
  <div class="flex h-full flex-col items-center justify-center px-6 text-center text-white">
    <div>
      <h2 class="text-4xl font-extrabold tracking-wide text-white drop-shadow-lg">
        {months[monthIndex]}
      </h2>
      <p class="mt-1 text-sm font-semibold uppercase tracking-[0.2em] text-white/75">
        Monthly plays
      </p>
    </div>

    <img
      bind:this={highlightImage}
      class="mt-8 size-[30vh] rounded-2xl object-cover drop-shadow-[0_35px_35px_rgba(255,255,255,0.25)]"
      alt={monthlyHighlightType === "track"
        ? `Album art for ${highlight.trackName}`
        : `Artist photo for ${highlight.artistName}`}
    />

    {#if monthlyHighlightType === "track"}
      <h2 class="mt-8 text-3xl font-bold">Most played track</h2>
      <h3 class="mt-3 text-2xl font-semibold">{highlight.trackName}</h3>
      <p class="mt-2 text-white/75">{formatArtists(highlight.trackArtists)}</p>
      <p class="mt-4 text-lg">{highlight.trackPlayCount} plays</p>
    {:else}
      <h2 class="mt-8 text-3xl font-bold">Top artist</h2>
      <h3 class="mt-3 text-2xl font-semibold">{highlight.artistName}</h3>
      <p class="mt-4 text-lg">{highlight.artistPlayCount} plays</p>
      {#if currentlyPlaying}
        <p class="mt-3 text-sm text-white/70">
          Playing: {currentlyPlaying.Name} — {formatArtists(currentlyPlaying.Artists)}
        </p>
      {/if}
    {/if}

    {#if playbackError || metadataError}
      <p class="mt-4 max-w-lg text-sm text-red-300" role="status">
        {playbackError || metadataError}
      </p>
    {/if}
  </div>
{:else if monthIndex !== undefined}
  <div class="flex h-full flex-col items-center justify-center px-6 text-center text-white">
    <div>
      <h2 class="text-4xl font-extrabold tracking-wide text-white drop-shadow-lg">
        {months[monthIndex]}
      </h2>
      <p class="mt-1 text-sm font-semibold uppercase tracking-[0.2em] text-white/75">
        Monthly plays
      </p>
    </div>
    <p class="mt-8 max-w-lg text-white/70">
      {#if !$processingResult}
        This saved report doesn't include monthly rankings. Generate a new rewind to see them.
      {:else}
        Monthly playback details are unavailable.
      {/if}
    </p>
  </div>
{/if}
