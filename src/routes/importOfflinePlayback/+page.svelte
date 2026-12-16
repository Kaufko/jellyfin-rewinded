<script lang="ts">
  import { goto } from "$app/navigation";
  import Header from "$lib/components/Header.svelte";
  import { importOfflinePlayback } from "$lib/utility/offlineImport";
  import { uploadOfflinePlaybackBatched } from "$lib/jellyfin/queries/api/playbackReporting";
  import ShareIcon from "$lib/components/icons/ShareIcon.svelte";

  let importingOfflinePlayback = $state(false);
  let finampOfflineExportDialogOpen = $state(false);
  let importError = $state("");
  let importSuccess = $state(false);
  let offlinePlayback;
</script>

<div class="p-4 pb-20">
  <Header />

  <div
    class="flex flex-col gap-4 text-lg font-medium leading-6 text-gray-400 mt-4 w-full mx-auto text-balance text-center"
  >
    <p class="">Are you using Finamp's beta version to listen to music?</p>
    <p class="">
      Finamp keeps track of your playback history even when you're not connected
      to your server, and you can now import that history!
    </p>
    <p class="">
      Imported plays will only be added to the Playback Reporting addon's
      database, but can then used to generate a more accurate Rewind report for
      you in the following steps.
    </p>
  </div>
  <!-- 
  <button
    class="px-2 py-1 rounded-lg text-sm border-2 border-gray-400 hover:bg-gray-300 font-medium text-gray-200 mt-4 flex flex-row gap-4 items-center mx-auto hover:text-white"
    on:click={() => (finampOfflineExportDialogOpen = true)}
  >
    <span>How can I import my offline plays?</span>
  </button> -->

  <div class="w-full flex flex-col gap-4 items-center text-center mt-8">
      <a
        class="px-3 py-3 rounded-lg text-md border-[#00A4DC] border-2 hover:bg-[#0085B2] font-medium text-gray-200 mt-2 flex flex-row gap-2 items-center mx-auto hover:text-white"
        href="finamp://internal/playbackhistory"
      >
        <img class="size-8" src="/media/finamp_cropped.svg" alt="Finamp Logo" />
        <span>Open Finamp's Playback History</span>
      </a>
      <div class="flex flex-col gap-0.5">
        <span>Export & save Offline Plays</span><span
          class="flex flex-row gap-1.5"
        >by clicking the <ShareIcon />icon, then</span>
      </div>

      <button
        class={`px-4 py-3 rounded-xl text-[1.4rem] bg-[#00A4DC] hover:bg-[#0085B2] text-white font-semibold flex flex-col gap-1 items-center mx-auto ${
          importingOfflinePlayback ? `saturation-50` : ``
        }`}
        onclick={() => document.getElementById("import-file")?.click()}
      >
        <span>Import Offline Playback History</span>
        <span class="font-bold text-[1.1rem] text-orange-800">
          Only import once per Finamp install!
        </span>
      </button>
      <!-- svelte-ignore event_directive_deprecated -->
      <input
        type="file"
        id="import-file"
        class="hidden"
        accept=".txt,.json,.jsonl"
        onchange={async (e) => {
          console.info(`Importing offline playback...`);
          const input = e.target;
          if (!input) {
            console.error(`No input element found.`);
            return;
          }
          try {
            importingOfflinePlayback = true;
            importError = "";
            importSuccess = false;
            //@ts-ignore
            input.disabled = true;
            offlinePlayback = await importOfflinePlayback(
              //@ts-ignore
              e.target.files[0],
            );
            if (!offlinePlayback || offlinePlayback.length === 0) {
              importError = `No offline playback data found in the selected file. Make sure you exported from Finamp's Playback History screen.`;
              console.error(`No offline playback data found after import.`);
              //@ts-ignore
              input.disabled = false;
              importingOfflinePlayback = false;
              return;
            }
            console.log(`offlinePlayback:`, offlinePlayback);
            console.log(
              `missing playDurations:`,
              offlinePlayback.filter((x) => !x.PlayDuration),
            );

            // import plays to server
            await uploadOfflinePlaybackBatched(offlinePlayback);
            importSuccess = true;

            goto("/importLastYearsReport");
          } catch (err) {
            importError = err instanceof Error
              ? err.message
              : "Error while importing offline playback data.";
            console.error(
              `Error while importing offline playback data:`,
              err,
            );
          }
          //@ts-ignore
          input.disabled = false;
          importingOfflinePlayback = false;
        }}
      />

      {#if importError}
        <p class="mt-4 px-10 text-lg text-balance font-semibold text-red-400 bg-red-900/30 rounded-lg p-4">
          {importError}
        </p>
      {:else if importSuccess}
        <p class="mt-4 px-10 text-lg text-balance font-semibold text-green-400 bg-green-900/30 rounded-lg p-4">
          Offline playback imported successfully!
        </p>
      {/if}

      {#if importingOfflinePlayback}
        <p class="mt-8 px-10 text-xl text-balance font-semibold text-gray-300">
          Importing, please wait a few seconds...
        </p>
      {:else}
        <div>
          <button
            class="px-2 py-1 rounded-lg mt-4 text-sm border-gray-400 hover:bg-gray-300 border-2 hover:bg-[#0085B2] font-medium text-gray-200 flex flex-row gap-4 items-center mx-auto hover:text-white"
            onclick={() => goto("/importLastYearsReport")}
          >
            <span>Continue without importing</span>
          </button>
        </div>

        <div class="mt-4">
          <button
            class="px-2 py-1 rounded-lg text-sm border-gray-400 hover:bg-gray-300 border-2 hover:bg-[#0085B2] font-medium text-gray-200 flex flex-row gap-2 items-center mx-auto hover:text-white"
            onclick={() => goto("/oldRewinds")}
          >
            <span>Browse old rewind reports</span>
          </button>
        </div>
      {/if}
  </div>

  <!-- Help dialog -->
  {#if finampOfflineExportDialogOpen}
    <div
      class="fixed top-0 left-0 w-full h-full px-6 py-32 md:py-24 lg:py-28 xl:py-32 z-50"
    >
      <div
        role="button"
        tabindex="0"
        class="absolute top-0 left-0 w-full h-full bg-black/60"
        onclick={() => finampOfflineExportDialogOpen = false}
        onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); finampOfflineExportDialogOpen = false; } }}
      ></div>
      <div
        class="relative w-full max-w-lg mx-auto bg-gray-900 text-white pb-6 backdrop-blur rounded-xl shadow-xl"
      >
        <div
          class="flex flex-row justify-between items-center px-4 pt-4 pb-2 border-b border-gray-700"
        >
          <h3 class="text-lg font-medium text-[#00A4DC]">
            How to import offline plays from Finamp
          </h3>
          <button
            type="button"
            class="text-gray-400 hover:text-white text-xl"
            onclick={() => finampOfflineExportDialogOpen = false}
          >
            ✕
          </button>
        </div>
        <div class="p-4 overflow-y-auto" style="max-height: 60vh;">
          <ol class="flex flex-col gap-3 list-decimal list-inside text-gray-300">
            <li>Open Finamp</li>
            <li>Open the side menu / drawer</li>
            <li>Go to the <strong class="text-white">"Playback History"</strong> screen</li>
            <li>Tap the <strong class="text-white">Share icon</strong> (top right)</li>
            <li>Save the exported file (e.g. share to Files, email, or cloud storage)</li>
          </ol>
          <p class="mt-4 text-gray-400 text-sm">
            Once you have the file, come back here and tap <strong class="text-white">"Import Offline Playback History"</strong> above.
          </p>
        </div>
      </div>
    </div>
  {/if}
</div>
