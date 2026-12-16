<script lang="ts">
  import { goto } from "$app/navigation";
  import jellyfin from "$lib/jellyfin";
  import type { PageProps } from "./$types";
  import { processingResult, rewindReport } from "$lib/globals";
  import type { RewindFeatureId } from "$lib/rewindFeatureConfig";
  import {
    type FeatureEvents,
    type FeatureProps,
    InformationSource,
  } from "$lib/types";
  import { type Component } from "svelte";
  import TotalPlaytime from "./features/TotalPlaytime.svelte";
  import TopTrack from "./features/TopTrack.svelte";
  import TopTracks from "./features/TopTracks.svelte";
  import DaysListened from "./features/DaysListened.svelte";
  import TopArtist from "./features/TopArtist.svelte";
  import TopArtists from "./features/TopArtists.svelte";
  import LibraryStats from "./features/LibraryStats.svelte";
  import TopAlbum from "./features/TopAlbum.svelte";
  import TopAlbums from "./features/TopAlbums.svelte";
  import TopGenres from "./features/TopGenres.svelte";
  import LeastSkipped from "./features/LeastSkipped.svelte";
  import MostSkipped from "./features/MostSkipped.svelte";
  import Summary from "./features/Summary.svelte";
  import Outro from "./features/Outro.svelte";
  import Intro from "./features/Intro.svelte";
  import FeatureDelta from "./features/FeatureDelta.svelte";
  import ForgottenFavorites from "./features/ForgottenFavorites.svelte";
  import { loadAudio } from "$lib/utility/jellyfin-helper";
  import JellyfinSourceDisclaimer from "./features/JellyfinSourceDisclaimer.svelte";
  import MonthlyHighlight from "./features/MonthlyHighlight.svelte";
  import { onMount } from "svelte";

  let { data }: PageProps = $props();

  if (!$rewindReport?.jellyfinRewindReport) {
    console.warn(`No $rewindReport found, redirecting to /welcome...`);
    goto("/welcome");
  }

  let optimalDataSource: InformationSource = $derived.by(() => {
    if ($rewindReport?.jellyfinRewindReport?.playbackReportAvailable) {
      if (!$rewindReport?.jellyfinRewindReport?.playbackReportDataMissing) {
        if ($rewindReport?.jellyfinRewindReport?.playbackReportComplete) {
          return InformationSource.PLAYBACK_REPORTING;
        } else {
          return InformationSource.AVERAGE;
        }
      } else {
        return InformationSource.JELLYFIN;
      }
    } else {
      return InformationSource.JELLYFIN;
    }
  });
  // svelte-ignore state_referenced_locally
  console.log(`optimalDataSource:`, optimalDataSource);

  let informationSource: FeatureProps["informationSource"] =
    // svelte-ignore state_referenced_locally
    $state(optimalDataSource);
  console.log(`informationSource:`, informationSource);

  let rankingMetric: FeatureProps["rankingMetric"] = $state("playCount");

  let monthlyHighlightMonthIndices: number[] | undefined;
  function getMonthlyHighlightMonthIndices() {
    if (monthlyHighlightMonthIndices) return monthlyHighlightMonthIndices;
    const report = $rewindReport?.jellyfinRewindReport;
    if (!report) return [];

    const savedMonths = report.generalStats.monthlyHighlights?.map(
      ({ month }) => month,
    );
    if (savedMonths?.length) {
      const shuffledSavedMonths = [...savedMonths];
      for (let index = shuffledSavedMonths.length - 1; index > 0; index--) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [shuffledSavedMonths[index], shuffledSavedMonths[swapIndex]] = [
          shuffledSavedMonths[swapIndex],
          shuffledSavedMonths[index],
        ];
      }
      monthlyHighlightMonthIndices = shuffledSavedMonths.slice(0, 3);
      return monthlyHighlightMonthIndices;
    }

    const availableMonths = new Set<number>();
    if ($processingResult) {
      for (const [, entry] of $processingResult.listensCache.entries) {
        const listen = entry.data;
        const playCount = entry.counters.playbackReporting.fullPlays +
          entry.counters.playbackReporting.partialSkips;
        if (listen.dateCreated.getFullYear() === report.year && playCount > 0) {
          availableMonths.add(listen.dateCreated.getMonth());
        }
      }
    } else {
      for (const [month, duration] of Object.entries(
        report.generalStats.totalPlaybackDurationByMonth,
      )) {
        if (duration > 0) availableMonths.add(Number(month));
      }
    }

    const shuffledMonths = [...availableMonths];
    for (let index = shuffledMonths.length - 1; index > 0; index--) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [shuffledMonths[index], shuffledMonths[swapIndex]] = [
        shuffledMonths[swapIndex],
        shuffledMonths[index],
      ];
    }
    monthlyHighlightMonthIndices = shuffledMonths.slice(0, 3);
    return monthlyHighlightMonthIndices;
  }

  let extraFeatures: FeatureProps["extraFeatures"] = $derived(() => {
    if (!$rewindReport?.jellyfinRewindReport) {
      return {
        fullReport: false,
        totalPlaytimeGraph: false,
        leastSkippedTracks: false,
        mostSkippedTracks: false,
        totalMusicDays: false,
        mostSuccessivePlays: false,
        listeningActivityDifference: false,
      };
    }
    return {
      //@ts-ignore: compatibility with the full report
      fullReport: $rewindReport?.jellyfinRewindReport?.type === `full`,
      totalPlaytimeGraph:
        $rewindReport?.jellyfinRewindReport?.playbackReportAvailable &&
        !$rewindReport?.jellyfinRewindReport?.playbackReportDataMissing,
      leastSkippedTracks:
        $rewindReport?.jellyfinRewindReport?.playbackReportAvailable &&
        !$rewindReport?.jellyfinRewindReport?.playbackReportDataMissing,
      mostSkippedTracks:
        $rewindReport?.jellyfinRewindReport?.playbackReportAvailable &&
        !$rewindReport?.jellyfinRewindReport?.playbackReportDataMissing,
      totalMusicDays:
        $rewindReport?.jellyfinRewindReport?.playbackReportAvailable &&
        !$rewindReport?.jellyfinRewindReport?.playbackReportDataMissing,
      mostSuccessivePlays: !!$rewindReport?.jellyfinRewindReport
        ?.generalStats.mostSuccessivePlays,
      listeningActivityDifference: !!$rewindReport?.jellyfinRewindReport
        ?.featureDelta,
    };
  });

  let currentFeatureIndex = $state(0);
  type FeatureDefinition = {
    id: RewindFeatureId;
    component: Component<FeatureProps, FeatureEvents>;
    props?: Pick<FeatureProps, "monthIndex" | "monthlyHighlightType">;
    available?: boolean;
  };
  let features = () => {
    const monthlyHighlightMonths = getMonthlyHighlightMonthIndices();
    const allFeatures: FeatureDefinition[] = [
      { id: "intro", component: Intro },
      {
        id: "sourceDisclaimer",
        component: JellyfinSourceDisclaimer,
        available: informationSource === InformationSource.JELLYFIN,
      },
      { id: "totalPlaytime", component: TotalPlaytime },
      { id: "topTrack", component: TopTrack },
      { id: "topTracks", component: TopTracks },
      { id: "daysListened", component: DaysListened },
      {
        id: "monthlyHighlight1",
        component: MonthlyHighlight,
        props: {
          monthIndex: monthlyHighlightMonths[0],
          monthlyHighlightType: "track",
        },
        available: monthlyHighlightMonths.length > 0,
      },
      {
        id: "monthlyHighlight1",
        component: MonthlyHighlight,
        props: {
          monthIndex: monthlyHighlightMonths[0],
          monthlyHighlightType: "artist",
        },
        available: monthlyHighlightMonths.length > 0,
      },
      {
        id: "monthlyHighlight2",
        component: MonthlyHighlight,
        props: {
          monthIndex: monthlyHighlightMonths[1],
          monthlyHighlightType: "track",
        },
        available: monthlyHighlightMonths.length > 1,
      },
      {
        id: "monthlyHighlight2",
        component: MonthlyHighlight,
        props: {
          monthIndex: monthlyHighlightMonths[1],
          monthlyHighlightType: "artist",
        },
        available: monthlyHighlightMonths.length > 1,
      },
      {
        id: "monthlyHighlight3",
        component: MonthlyHighlight,
        props: {
          monthIndex: monthlyHighlightMonths[2],
          monthlyHighlightType: "track",
        },
        available: monthlyHighlightMonths.length > 2,
      },
      {
        id: "monthlyHighlight3",
        component: MonthlyHighlight,
        props: {
          monthIndex: monthlyHighlightMonths[2],
          monthlyHighlightType: "artist",
        },
        available: monthlyHighlightMonths.length > 2,
      },
      { id: "topArtist", component: TopArtist },
      { id: "topArtists", component: TopArtists },
      { id: "libraryStats", component: LibraryStats },
      { id: "topAlbum", component: TopAlbum },
      { id: "topAlbums", component: TopAlbums },
      { id: "featureDelta", component: FeatureDelta },
      {
        id: "forgottenFavorites",
        component: ForgottenFavorites,
        available: !!$rewindReport?.jellyfinRewindReport?.tracks
          ?.forgottenFavoriteTracks[informationSource]?.length,
      },
      { id: "topGenres", component: TopGenres },
      {
        id: "leastSkippedTracks",
        component: LeastSkipped,
        available: !!$rewindReport?.jellyfinRewindReport?.tracks?.leastSkipped[
          informationSource
        ]?.length,
      },
      { id: "mostSkippedTracks", component: MostSkipped },
      { id: "summary", component: Summary },
      { id: "outro", component: Outro },
    ];

    return allFeatures
      .filter(({ id, available = true }) =>
        data.rewindFeatureConfig[id] && available
      )
      .map(({ component, props }) => ({ component, props }));
  };

  let lastScrollTime = 0;
  const DEBOUNCE_DELAY = 0;

  // Touch gesture handling
  let touchStartY = 0;
  let touchStartX = 0;
  let touchStartTime = 0;
  const SWIPE_THRESHOLD = 50; // minimum distance for a swipe
  const SWIPE_MAX_TIME = 500; // maximum time for a swipe gesture
  const SWIPE_MAX_HORIZONTAL_DRIFT = 100; // maximum horizontal movement allowed

  function isVolumeControlTarget(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest("#volumeToggle") !== null;
  }

  function handleTouchStart(event: TouchEvent) {
    if (isVolumeControlTarget(event.target)) return;
    touchStartY = event.touches[0].clientY;
    touchStartX = event.touches[0].clientX;
    touchStartTime = Date.now();
  }

  function handleTouchMove(event: TouchEvent) {
    // Prevent default scrolling behavior during swipe
    event.preventDefault();
  }

  function handleTouchEnd(event: TouchEvent) {
    if (isVolumeControlTarget(event.target)) return;
    const touchEndY = event.changedTouches[0].clientY;
    const touchEndX = event.changedTouches[0].clientX;
    const touchEndTime = Date.now();

    const deltaY = touchStartY - touchEndY;
    const deltaX = Math.abs(touchStartX - touchEndX);
    const deltaTime = touchEndTime - touchStartTime;

    // Check if it's a valid swipe gesture (vertical, within time limit, minimal horizontal drift)
    if (
      deltaTime < SWIPE_MAX_TIME &&
      Math.abs(deltaY) > SWIPE_THRESHOLD &&
      deltaX < SWIPE_MAX_HORIZONTAL_DRIFT
    ) {
      if (deltaY > 0) {
        // Swiped up - go to next feature
        nextFeature();
      } else {
        // Swiped down - go to previous feature
        prevFeature();
      }
    }
  }

  function handleClick(event: MouseEvent) {
    if (isVolumeControlTarget(event.target)) return;
    if (event.clientY < window.innerHeight / 3) {
      prevFeature();
    } else {
      nextFeature();
    }
  }

  function handleWheel(event: WheelEvent) {
    if (isVolumeControlTarget(event.target)) return;
    const now = Date.now();
    if (now - lastScrollTime < DEBOUNCE_DELAY) return;
    lastScrollTime = now;

    if (event.deltaY > 0) {
      nextFeature();
    } else if (event.deltaY < 0) {
      prevFeature();
    }
  }

  let featureInstances: Record<number, FeatureEvents> = {};

  function scrollToActive() {
    const element = document.getElementById(
      `feature-${currentFeatureIndex}`,
    );
    element?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "start",
    });
  }

  function nextFeature() {
    const oldPage = currentFeatureIndex;
    if (currentFeatureIndex < features().length - 1) {
      currentFeatureIndex += 1;
    }
    featureInstances[currentFeatureIndex]?.onEnter?.();
    featureInstances[oldPage]?.onExit?.();
    scrollToActive();
  }
  function prevFeature() {
    const oldPage = currentFeatureIndex;
    if (currentFeatureIndex > 0) {
      currentFeatureIndex -= 1;
    }
    featureInstances[currentFeatureIndex]?.onEnter?.();
    featureInstances[oldPage]?.onExit?.();
    scrollToActive();
  }

  let musicVolume = $state(0.5);
  let volumeStorageKey: string | undefined;

  onMount(() => {
    if (!jellyfin.userId) return;

    volumeStorageKey = `jellyfin-rewind-volume:${jellyfin.userId}`;
    const storedVolume = localStorage.getItem(volumeStorageKey);
    if (storedVolume === null) return;

    const parsedVolume = Number(storedVolume);
    if (
      Number.isFinite(parsedVolume) && parsedVolume >= 0 && parsedVolume <= 1
    ) {
      setMusicVolume(parsedVolume);
    }
  });

  function setMusicVolume(volume: number) {
    const previousVolume = musicVolume;
    musicVolume = Math.max(0, Math.min(1, volume));
    if (volumeStorageKey) {
      localStorage.setItem(volumeStorageKey, String(musicVolume));
    }

    const players = [
      document.querySelector<HTMLAudioElement>(`#audio-player-1`),
      document.querySelector<HTMLAudioElement>(`#audio-player-2`),
    ];

    for (const player of players) {
      if (!player || player.paused) continue;

      if (previousVolume > 0) {
        player.volume = Math.min(
          1,
          player.volume * musicVolume / previousVolume,
        );
      } else {
        player.volume = player.getAttribute(`data-active`) === `true`
          ? musicVolume
          : 0;
      }
    }
  }

  // fade between two tracks over 1000ms
  async function fadeToNextTrack(trackInfo: { id: any }) {
    const player1: HTMLAudioElement | null = document.querySelector(
      `#audio-player-1`,
    );
    const player2: HTMLAudioElement | null = document.querySelector(
      `#audio-player-2`,
    );
    console.log(`player1:`, player1);
    console.log(`player2:`, player2);

    if (!player1 || !player2) {
      return;
    }

    // mark the currently active player as inactive, and the other as active
    let activePlayer, inactivePlayer;
    if (player1.paused) {
      activePlayer = player2;
      inactivePlayer = player1;
    } else {
      activePlayer = player1;
      inactivePlayer = player2;
    }
    activePlayer.setAttribute(`data-active`, `false`);
    inactivePlayer.setAttribute(`data-active`, `true`);
    await loadAudio(inactivePlayer, trackInfo);

    inactivePlayer.volume = 0;
    activePlayer.volume = musicVolume;
    inactivePlayer.play();

    const fadeStepCount = 30;
    const fadeDuration = 1000;
    const doFade = (stepIndex: number) => () => {
      try {
        const progress = stepIndex / (fadeStepCount - 1);
        inactivePlayer.volume = Number((progress * musicVolume).toFixed(2));
        activePlayer.volume = Number(
          ((1 - progress) * musicVolume).toFixed(2),
        );
        if (stepIndex === fadeStepCount - 1) {
          activePlayer.pause();
          activePlayer.currentTime = 0;
        } else {
          setTimeout(
            doFade(stepIndex + 1),
            fadeDuration / fadeStepCount,
          );
        }
      } catch (err) {
        console.error(`Error while fading tracks:`, err);
        inactivePlayer.volume = musicVolume;
        activePlayer.volume = 0;
        activePlayer.pause();
      }
    };

    doFade(0)();
  }

  // fade both tracks out over 1000ms
  function pausePlayback() {
    const player1: HTMLAudioElement | null = document.querySelector(
      `#audio-player-1`,
    );
    const player2: HTMLAudioElement | null = document.querySelector(
      `#audio-player-2`,
    );
    console.log(`player1:`, player1);
    console.log(`player2:`, player2);

    if (!player1 || !player2) {
      return;
    }

    // mark the currently active player for later
    let activePlayer, inactivePlayer;
    if (player1.paused) {
      activePlayer = player2;
      inactivePlayer = player1;
    } else {
      activePlayer = player1;
      inactivePlayer = player2;
    }
    activePlayer.setAttribute(`data-active`, `true`);
    inactivePlayer.setAttribute(`data-active`, `false`);

    const fadeStepCount = 20;
    const fadeDuration = 750;

    const doFade = (stepIndex: number) => () => {
      try {
        const volume = 1 - stepIndex / (fadeStepCount - 1);
        player1.volume = Number((volume * musicVolume).toFixed(2));
        player2.volume = Number((volume * musicVolume).toFixed(2));
        if (stepIndex === fadeStepCount - 1) {
          // stop the active player
          player1.pause();
          player2.pause();
          //!!! don't reset currentTime, otherwise the track will start from the beginning when resuming playback
        } else {
          setTimeout(
            doFade(stepIndex + 1),
            fadeDuration / fadeStepCount,
          );
        }
      } catch (err) {
        console.error(`Error while fading tracks:`, err);
        player1.volume = 0;
        player2.volume = 0;
        player1.pause();
        player2.pause();
      }
    };

    // fade
    doFade(0)();
  }

  // uses the tag data to determine the previously active player and resumes playback by fading it in
  function resumePlayback() {
    const player1: HTMLAudioElement | null = document.querySelector(
      `#audio-player-1`,
    );
    const player2: HTMLAudioElement | null = document.querySelector(
      `#audio-player-2`,
    );
    console.log(`player1:`, player1);
    console.log(`player2:`, player2);

    if (!player1 || !player2) {
      return;
    }

    let activePlayer;
    if (player1.getAttribute(`data-active`) === `true`) {
      activePlayer = player1;
    } else {
      activePlayer = player2;
    }

    activePlayer.volume = 0;
    activePlayer.play();

    const fadeStepCount = 20;
    const fadeDuration = 750;

    const doFade = (stepIndex: number) => () => {
      try {
        const volume = stepIndex / (fadeStepCount - 1);
        activePlayer.volume = Number((volume * musicVolume).toFixed(2));

        if (stepIndex !== fadeStepCount - 1) {
          setTimeout(
            doFade(stepIndex + 1),
            fadeDuration / fadeStepCount,
          );
        }
      } catch (err) {
        console.error(`Error while fading tracks:`, err);
        activePlayer.volume = musicVolume;
      }
    };

    // fade
    doFade(0)();
  }

</script>

<svelte:body class:noScrollBar={true} />
<svelte:document
  on:click={handleClick}
  on:wheel={handleWheel}
  on:touchstart={handleTouchStart}
  on:touchmove|passive={handleTouchMove}
  on:touchend={handleTouchEnd}
  on:scroll|preventDefault
/>
<svelte:window
  on:resize={scrollToActive}
  on:focus={scrollToActive}
  on:blur={scrollToActive}
  on:scroll={scrollToActive}
/>

{#snippet renderFeature(
  index: number,
  Feature: Component<FeatureProps, FeatureEvents>,
  featureProps?: Pick<FeatureProps, "monthIndex" | "monthlyHighlightType">,
)}
  <div class="relative h-screen" id="feature-{index}">
    <Feature
      bind:this={featureInstances[index]}
      {informationSource}
      {rankingMetric}
      monthIndex={featureProps?.monthIndex}
      monthlyHighlightType={featureProps?.monthlyHighlightType}
      {extraFeatures}
      onNextFeature={() => {
        nextFeature();
      }}
      onPreviousFeature={() => {
        prevFeature();
      }}
      {fadeToNextTrack}
      {pausePlayback}
      {resumePlayback}
    />
  </div>
{/snippet}

<div>
  {#if $rewindReport?.jellyfinRewindReport}
    {#each features() as feat, index}
      {@render renderFeature(index, feat.component, feat.props)}
    {/each}
  {/if}
</div>

<audio id="audio-player-1" loop></audio>
<audio id="audio-player-2" loop></audio>

<div id="volumeToggle" class="fixed top-0 right-0 z-10 px-6 py-5">
  <label class="flex items-center gap-3 rounded-full bg-gray-900/70 px-4 py-2">
    <span class="sr-only">Music volume</span>
    <input
      aria-label="Music volume"
      class="w-28 accent-[#00A4DC]"
      type="range"
      min="0"
      max="1"
      step="0.01"
      value={musicVolume}
      oninput={(event) => setMusicVolume(Number(event.currentTarget.value))}
    />
    <span class="min-w-10 text-right text-sm text-white">
      {Math.round(musicVolume * 100)}%
    </span>
  </label>
</div>

<div id="oldReportToggle" class="fixed bottom-4 left-4 z-10">
  <button
    class="px-3 py-2 rounded-lg text-sm border-2 border-gray-600 hover:border-gray-400 hover:bg-gray-800 font-medium text-gray-400 hover:text-white flex flex-row gap-2 items-center"
    onclick={() => goto("/oldRewinds")}
    type="button"
  >
    <span>📂 Old Rewind Reports</span>
  </button>
</div>

<style lang="scss">
  .volumeBox {
    position: fixed;
    bottom: 0;
    width: 100%;
    display: flex;
    justify-content: center;
    translate: 0 25%;
    opacity: 0.5;
    transition: 250ms ease-out;
    &:hover {
      translate: 0 -10%;
      opacity: 1;
    }
    div {
      background-color: rgba(255, 255, 255, 0.2);
      backdrop-filter: blur(60px);
      padding-right: 1.7rem;
      padding-left: 1.7rem;
      padding-top: 0.8rem;
      padding-bottom: 0.5rem;
      border-top-left-radius: 1.5rem;
      border-top-right-radius: 1.5rem;
      border-bottom-left-radius: 0.5rem;
      border-bottom-right-radius: 0.5rem;
      display: flex;
      align-items: center;
      column-gap: 1rem;
      input {
        $accent: rgb(241, 181, 57);
        accent-color: $accent;
        padding: 0;
      }
    }
  }
</style>
