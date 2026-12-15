<script lang="ts">
  import { goto } from "$app/navigation";
  import JellyfinRewindLogo from "$lib/components/JellyfinRewindLogo.svelte";
  import LogoutOrInIcon from "$lib/components/icons/LogoutOrInIcon.svelte";
  import RocketIcon from "$lib/components/icons/RocketIcon.svelte";
  import { playbackReportingInspectionResult, year } from "$lib/globals";
  import jellyfin from "$lib/jellyfin";
  import { PlaybackReportingIssueAction } from "$lib/types";
  import { checkPlaybackReportingSetup } from "$lib/utility/jellyfin-helper";
  import { onMount } from "svelte";

  let loggedIn = $state(false);
  let sessionLoading = $state(true);
  let checkingSetup = $state(false);
  let setupError = $state("");

  onMount(async () => {
    await jellyfin.load();
    loggedIn = !!jellyfin.baseurl && !!jellyfin.user && !!jellyfin.userId;
    sessionLoading = false;
  });

  async function navigateAfterSetup(destination: "/importOfflinePlayback" | "/loading") {
    checkingSetup = true;
    setupError = "";
    try {
      playbackReportingInspectionResult.set(
        await checkPlaybackReportingSetup(),
      );
      if (
        $playbackReportingInspectionResult.issue !==
          PlaybackReportingIssueAction.CONFIGURED_CORRECTLY
      ) {
        await goto("/playbackReportingIssues");
      } else {
        await goto(destination);
      }
    } catch (error) {
      setupError = error instanceof Error
        ? error.message
        : "Could not check the Playback Reporting setup.";
    } finally {
      checkingSetup = false;
    }
  }
</script>

<svelte:head>
  <title>Jellyfin Rewind | Welcome</title>
</svelte:head>

<main
  class="min-h-screen bg-[linear-gradient(145deg,#10191d,#101315_58%,#171a18)] px-5 py-8 text-white sm:px-8 sm:py-12"
>
  <div class="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-5xl flex-col">
    <header class="flex items-center justify-between gap-6 border-b border-white/10 pb-6">
      <div class="flex items-center gap-4">
        <JellyfinRewindLogo />
        <div class="border-l border-white/20 pl-4">
          <p class="text-xs font-semibold uppercase tracking-[0.18em] text-white/50">
            Your listening year
          </p>
          <p class="mt-1 text-lg font-semibold">{year} Rewind</p>
        </div>
      </div>
      {#if loggedIn}
        <button
          class="flex items-center gap-2 text-sm text-white/65 transition hover:text-white"
          onclick={async () => {
            await jellyfin.terminateSession();
            loggedIn = false;
          }}
        >
          <span>Sign out</span>
          <LogoutOrInIcon />
        </button>
      {/if}
    </header>

    <div class="grid flex-1 items-center gap-12 py-12 md:grid-cols-[0.9fr_1.1fr] md:gap-16">
      <section class="max-w-md">
        <p class="text-sm font-bold uppercase tracking-[0.22em] text-[#61c7e8]">
          Jellyfin Rewind
        </p>
        <h1 class="mt-5 text-4xl font-semibold leading-tight sm:text-5xl">
          Where would you like to begin?
        </h1>
        <p class="mt-5 max-w-sm text-base leading-7 text-white/65">
          Revisit a past year, add your Finamp listening history, or build a new rewind.
        </p>

        {#if sessionLoading}
          <p class="mt-8 text-sm text-white/55">Checking your Jellyfin connection...</p>
        {:else if loggedIn}
          <p class="mt-8 text-sm text-white/55">
            Connected as <span class="font-semibold text-white/80">{jellyfin.user?.name}</span>
            <span class="text-white/35">on</span>
            <span class="font-mono text-white/70">{jellyfin.baseurl}</span>
          </p>
        {:else}
          <div class="mt-8 flex flex-wrap gap-3">
            <button
              class="rounded-md bg-[#00A4DC] px-5 py-3 font-semibold text-white transition hover:bg-[#0085B2]"
              onclick={() => goto("/login")}
            >
              Connect to Jellyfin
            </button>
            <button
              class="rounded-md border border-white/25 px-5 py-3 font-semibold text-white/80 transition hover:border-white/50 hover:text-white"
              onclick={() => goto("/quickConnect")}
            >
              Quick Connect
            </button>
          </div>
          <p class="mt-3 text-sm text-white/45">
            Connect your server to enable these options.
          </p>
        {/if}
      </section>

      <section aria-label="Rewind actions">
        <div class="mb-4 flex items-center justify-between">
          <h2 class="text-sm font-semibold uppercase tracking-[0.16em] text-white/50">
            Get started
          </h2>
          {#if checkingSetup}
            <span class="text-sm text-white/50">Checking server...</span>
          {/if}
        </div>

        <div class="flex flex-col gap-3">
          <button
            class="group flex min-h-20 items-center justify-between gap-5 rounded-md bg-[#00A4DC] px-5 py-4 text-left transition hover:bg-[#0085B2] disabled:cursor-not-allowed disabled:opacity-40"
            disabled={sessionLoading || !loggedIn || checkingSetup}
            onclick={() => navigateAfterSetup("/loading")}
          >
            <span>
              <span class="block text-lg font-semibold">Start a new rewind</span>
              <span class="mt-1 block text-sm text-white/75">Create this year's listening report</span>
            </span>
            <RocketIcon />
          </button>

          <button
            class="flex min-h-20 items-center justify-between gap-5 border-b border-white/10 px-5 py-4 text-left transition hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-40"
            disabled={sessionLoading || !loggedIn || checkingSetup}
            onclick={() => navigateAfterSetup("/importOfflinePlayback")}
          >
            <span>
              <span class="block text-lg font-semibold">Import from Finamp</span>
              <span class="mt-1 block text-sm text-white/55">Add offline playback history</span>
            </span>
            <img class="size-10" src="/media/finamp_cropped.svg" alt="" />
          </button>

          <button
            class="flex min-h-20 items-center justify-between gap-5 border-b border-white/10 px-5 py-4 text-left transition hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-40"
            disabled={sessionLoading || !loggedIn}
            onclick={() => goto("/oldRewinds")}
          >
            <span>
              <span class="block text-lg font-semibold">View old rewinds</span>
              <span class="mt-1 block text-sm text-white/55">Browse saved reports by year</span>
            </span>
            <span class="text-sm font-semibold uppercase tracking-widest text-[#f0b45b]">Archive</span>
          </button>
        </div>

        {#if setupError}
          <p class="mt-4 rounded-md border border-red-400/30 bg-red-950/40 p-3 text-sm text-red-200">
            {setupError}
          </p>
        {/if}
      </section>
    </div>

    <footer class="border-t border-white/10 pt-5 text-xs text-white/35">
      Your listening data stays between your browser and your Jellyfin server.
    </footer>
  </div>
</main>