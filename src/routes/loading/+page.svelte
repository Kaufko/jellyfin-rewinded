<script lang="ts">
  import { onMount } from "svelte";
  import Loading from "$lib/components/Loading.svelte";
  import { goto } from "$app/navigation";
  import {
    downloadingProgress,
    generatingProgress,
    processingListensProgress,
    processingProgress,
    rewindReport,
    rewindReportSaveError,
    year,
  } from "$lib/globals";
  import JellyfinRewindLogo from "$lib/components/JellyfinRewindLogo.svelte";
  import jellyfin from "$lib/jellyfin";
  import type {
    JellyfinResponse_SystemInfoPublic,
    RewindReport,
  } from "$lib/types";

  let error: string | undefined = $state(undefined);
  let loadingMessage = $state("Starting rewind generation");

  let serverInfo: JellyfinResponse_SystemInfoPublic | null = $state(null);

  const { current: downloadingCurrent, max: downloadingMax } =
    downloadingProgress;

  onMount(() => {
    console.log(`loading jellyfin:`, jellyfin);
    if (!jellyfin.baseurl || !jellyfin.user || !jellyfin.userId) {
      goto("/welcome");
      return;
    }

    console.log(`Generating rewind on the server`);
    void (async () => {
      try {
        const response = await fetch("/api/rewind/generate", {
          method: "POST",
          headers: {
            Authorization: jellyfin.header ?? "",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ year }),
        });
        if (!response.ok) {
          const payload: unknown = await response.json();
          const message =
            payload &&
            typeof payload === "object" &&
            "error" in payload &&
            typeof payload.error === "string"
              ? payload.error
              : `Server rewind generation failed (${response.status}).`;
          throw new Error(message);
        }
        if (!response.body) {
          throw new Error("The server did not provide generation updates.");
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let completedReport: RewindReport | undefined;

        const handleRecord = (line: string) => {
          if (!line.trim()) return;
          const record: unknown = JSON.parse(line);
          if (!record || typeof record !== "object" || !("type" in record)) {
            throw new Error("The server returned an invalid generation update.");
          }
          if (
            record.type === "status" &&
            "message" in record &&
            typeof record.message === "string"
          ) {
            loadingMessage = record.message;
          } else if (
            record.type === "error" &&
            "error" in record &&
            typeof record.error === "string"
          ) {
            throw new Error(record.error);
          } else if (record.type === "complete" && "report" in record) {
            const report = record.report;
            if (
              !report ||
              typeof report !== "object" ||
              !("jellyfinRewindReport" in report)
            ) {
              throw new Error("The server returned an invalid rewind report.");
            }
            completedReport = report as RewindReport;
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) handleRecord(line);
        }
        buffer += decoder.decode();
        handleRecord(buffer);
        if (!completedReport) {
          throw new Error("Rewind generation ended without a report.");
        }

        rewindReport.set(
          completedReport,
        );
        rewindReportSaveError.set(undefined);
        goto("/launch");
      } catch (generationError) {
        const message = generationError instanceof Error
          ? generationError.message
          : "Could not generate the rewind report.";
        console.error("Failed to generate rewind report", generationError);
        error = message;
      }
    })();

    // give the user some feedback after waiting for a bit
    setTimeout(() => {
      jellyfin.pingServer().then((info) => {
        if (info.success) {
          serverInfo = info.data;
          console.log(`serverInfo:`, serverInfo);
        }
      });
    }, 12 * 1000);
  });
</script>

<div
  class="p-6 text-center flex flex-col justify-center items-center w-full h-screen gap-16"
>
  <JellyfinRewindLogo />

  <div>
    <p class="text-lg font-semibold" role="status" aria-live="polite">
      {loadingMessage}
    </p>

    <Loading progress={downloadingProgress} />

    <Loading progress={processingProgress} />

    <Loading progress={processingListensProgress} />

    <Loading progress={generatingProgress} />

    {#if       $downloadingCurrent < $downloadingMax &&
        serverInfo?.Version?.includes?.("10.11.") &&
        Number(serverInfo?.Version?.split(".").at(-1)) < 6}
      <div class="info flex flex-col gap-2 text-sm text-balance">
        <span>You're using Jellyfin {serverInfo.Version}</span>
        <span>Depending on your library size, loading the data may take several
          <b class="font-bold text-orange-500!">minutes</b>, due to degraded
          music library performance in this version.</span>
        <b class="font-bold text-orange-500! text-lg">Please be patient!</b>
        <span>As long as no error is shown, progress <b
            class="font-bold text-orange-500!"
          >is</b> being made.</span>
      </div>
    {/if}
  </div>

  {#if error}
    <div class="warning mb-4">
      <div
        class="flex flex-col items-start gap-1 text-base font-medium leading-6 text-red-100 w-5/6 mx-auto"
      >
        <p class="">An error occurred!</p>
        <p class="font-mono mx-auto">{error.toString()}</p>
        <!-- svelte-ignore event_directive_deprecated -->
      </div>
    </div>
  {/if}
</div>
