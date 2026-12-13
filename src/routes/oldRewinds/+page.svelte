<script lang="ts">
  import { goto } from "$app/navigation";
  import { onMount } from "svelte";
  import Header from "$lib/components/Header.svelte";
  import jellyfin from "$lib/jellyfin";
  import { rewindReport, year } from "$lib/globals";
  import type { FullRewindReport, LightRewindReport } from "$lib/types";
  import { normalizeArchivedReport } from "$lib/utility/rewindReportStorage";

  let reports = $state<Array<{ year: number; timestamp: string; fileName: string }>>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let selectedReport: FullRewindReport["jellyfinRewindReport"] | LightRewindReport["jellyfinRewindReport"] | null = $state(null);
  let loadingReport = $state(false);

  onMount(async () => {
    try {
      const response = await fetch("/api/rewind-reports?list=1", {
        headers: { Authorization: jellyfin.header ?? "" },
      });
      if (!response.ok) {
        throw new Error(`Failed to list reports: ${response.status}`);
      }
      const data = await response.json();
      reports = data.reports ?? [];
    } catch (err) {
      error = err instanceof Error ? err.message : "Unknown error";
    } finally {
      loading = false;
    }
  });

  async function loadReport(year: number) {
    loadingReport = true;
    try {
      const response = await fetch(`/api/rewind-reports?year=${year}`, {
        headers: { Authorization: jellyfin.header ?? "" },
      });
      if (response.status === 404) {
        error = `No report found for ${year}.`;
        return;
      }
      if (!response.ok) {
        throw new Error(`Failed to load report: ${response.status}`);
      }
      const data = await response.json();
      selectedReport = data.jellyfinRewindReport;
    } catch (err) {
      error = err instanceof Error ? err.message : "Unknown error";
    } finally {
      loadingReport = false;
    }
  }

  function formatDuration(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const mins = Math.round(minutes % 60);
    return `${hours}h ${mins}m`;
  }

  function formatPlays(count: number): string {
    return count.toLocaleString();
  }

  function viewFullReport() {
    if (!selectedReport) {
      error = "Load a rewind report before opening it.";
      return;
    }

    rewindReport.set({
      jellyfinRewindReport: normalizeArchivedReport(selectedReport),
    });
    goto(`/rewind?year=${selectedReport.year}`);
  }
</script>

<div class="p-4 pb-20">
  <Header />

  <div class="max-w-2xl mx-auto mt-6">
    <h1 class="text-2xl font-bold text-white mb-2">Your Old Rewind Reports</h1>
    <p class="text-gray-400 mb-8">
      Browse and view your previously generated Jellyfin Rewind reports.
    </p>

    {#if loading}
      <div class="flex items-center justify-center py-20">
        <p class="text-gray-400">Loading reports...</p>
      </div>
    {:else if error && !selectedReport}
      <div class="bg-red-900/30 border border-red-700 text-red-300 rounded-lg p-4 mb-6">
        {error}
      </div>
      <button
        class="px-4 py-2 rounded-lg border border-gray-600 text-gray-300 hover:bg-gray-800 hover:text-white"
        onclick={() => { error = null; loading = true; loadReport(year); }}
      >
        Retry
      </button>
    {:else if reports.length === 0}
      <div class="bg-gray-800/50 rounded-lg p-8 text-center">
        <p class="text-gray-400 mb-4">No saved rewind reports yet.</p>
        <button
          class="px-4 py-2 rounded-lg bg-[#00A4DC] hover:bg-[#0085B2] text-white font-semibold"
          onclick={() => goto("/loading")}
        >
          Generate Your First Report
        </button>
      </div>
    {:else}
      <div class="flex flex-col gap-3">
        {#each reports as report (report.year)}
          <button
            class="w-full text-left bg-gray-800 hover:bg-gray-700 rounded-lg p-4 flex flex-row justify-between items-center border border-gray-700 hover:border-gray-500 transition-colors"
            onclick={() => loadReport(report.year)}
          >
            <div>
              <span class="text-xl font-bold text-white">Rewind {report.year}</span>
              {#if report.timestamp}
                <span class="block text-sm text-gray-400 mt-1">
                  Generated {new Date(report.timestamp).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              {/if}
            </div>
            <svg class="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        {/each}
      </div>
    {/if}

    {#if selectedReport}
      <div class="mt-8 bg-gray-800/50 rounded-lg p-6 border border-gray-700">
        <div class="flex flex-row justify-between items-center mb-6">
          <h2 class="text-xl font-bold text-white">
            Rewind {selectedReport?.year}
          </h2>
          <button
            class="px-3 py-1 rounded-lg border border-gray-600 text-gray-300 hover:bg-gray-700 hover:text-white text-sm"
            onclick={() => { selectedReport = null; }}
          >
            Close
          </button>
        </div>

        {#if loadingReport}
          <div class="flex items-center justify-center py-12">
            <p class="text-gray-400">Loading report...</p>
          </div>
        {:else if selectedReport}
          <div class="grid grid-cols-2 gap-4 mb-6">
            <div class="bg-gray-900/50 rounded-lg p-4">
              <p class="text-sm text-gray-400">Total Plays</p>
              <p class="text-2xl font-bold text-white">
                {formatPlays(selectedReport!.generalStats.totalPlays.playbackReport ?? selectedReport!.generalStats.totalPlays.jellyfin ?? 0)}
              </p>
            </div>
            <div class="bg-gray-900/50 rounded-lg p-4">
              <p class="text-sm text-gray-400">Total Time</p>
              <p class="text-2xl font-bold text-white">
                {formatDuration(selectedReport!.generalStats.totalPlaybackDurationMinutes.playbackReport ?? selectedReport!.generalStats.totalPlaybackDurationMinutes.jellyfin ?? 0)}
              </p>
            </div>
            <div class="bg-gray-900/50 rounded-lg p-4">
              <p class="text-sm text-gray-400">Unique Artists</p>
              <p class="text-2xl font-bold text-white">
                {selectedReport!.generalStats.uniqueArtistsPlayed.toLocaleString()}
              </p>
            </div>
            <div class="bg-gray-900/50 rounded-lg p-4">
              <p class="text-sm text-gray-400">Unique Tracks</p>
              <p class="text-2xl font-bold text-white">
                {selectedReport!.generalStats.uniqueTracksPlayed.toLocaleString()}
              </p>
            </div>
          </div>

          <div class="flex flex-col gap-3">
            <button
              class="w-full px-4 py-3 rounded-lg bg-[#00A4DC] hover:bg-[#0085B2] text-white font-semibold text-center"
              onclick={viewFullReport}
            >
              View Full Report
            </button>
            <button
              class="w-full px-4 py-2 rounded-lg border border-gray-600 text-gray-300 hover:bg-gray-700 hover:text-white text-sm"
              onclick={() => {
                const blob = new Blob([JSON.stringify(selectedReport, null, 2)], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `rewind-${selectedReport!.year}.json`;
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              Download Report
            </button>
          </div>
        {/if}
      </div>
    {/if}

    <div class="mt-8 text-center">
      <button
        class="px-4 py-2 rounded-lg border border-gray-600 text-gray-300 hover:bg-gray-800 hover:text-white"
        onclick={() => goto("/rewind")}
      >
        ← Back to Current Rewind
      </button>
    </div>
  </div>
</div>
