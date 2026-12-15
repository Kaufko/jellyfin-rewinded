<script lang="ts">
  import { goto } from "$app/navigation";
  import JellyfinRewindLogo from "$lib/components/JellyfinRewindLogo.svelte";
  import { playbackReportingInspectionResult } from "$lib/globals";
  import jellyfin from "$lib/jellyfin";
  import { PlaybackReportingIssueAction } from "$lib/types";
  import { checkPlaybackReportingSetup } from "$lib/utility/jellyfin-helper";
  import { onDestroy, onMount } from "svelte";

  interface QuickConnectResult {
    Authenticated: boolean;
    Secret: string;
    Code: string;
  }

  interface AuthenticationResult {
    AccessToken?: string;
  }

  let error = $state("");
  let quickConnectCode = $state("");
  let connecting = $state(false);
  let waitingForAuthorization = $state(false);
  let pollTimer: ReturnType<typeof setInterval> | undefined;

  async function responseError(response: Response, action: string) {
    const body = (await response.text()).trim();
    const detail = body ? `: ${body.slice(0, 240)}` : "";
    return new Error(`${action} (HTTP ${response.status})${detail}`);
  }

  onMount(async () => {
    await jellyfin.load();
  });

  onDestroy(() => {
    stopPolling();
  });

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = undefined;
    }
  }

  async function proceed() {
    playbackReportingInspectionResult.set(
      await checkPlaybackReportingSetup(),
    );

    if (
      $playbackReportingInspectionResult.issue !==
        PlaybackReportingIssueAction.CONFIGURED_CORRECTLY
    ) {
      await goto("/playbackReportingIssues");
    } else {
      await goto("/welcome");
    }
  }

  async function startQuickConnect() {
    stopPolling();
    connecting = true;
    waitingForAuthorization = false;
    quickConnectCode = "";
    error = "";

    const connection = await jellyfin.connect();
    if (!connection.success) {
      error = connection.reason;
      connecting = false;
      return;
    }

    try {
      const enabledResponse = await fetch(
        jellyfin.apiUrl("QuickConnect/Enabled"),
        { headers: { Authorization: jellyfin.header ?? "" } },
      );
      if (!enabledResponse.ok) {
        throw await responseError(
          enabledResponse,
          "Could not check whether Quick Connect is enabled",
        );
      }

      const enabled = await enabledResponse.json();
      if (enabled !== true) {
        throw new Error(
          "Quick Connect is disabled on this server. Enable it in Jellyfin, then try again.",
        );
      }

      const initiateResponse = await fetch(
        jellyfin.apiUrl("QuickConnect/Initiate"),
        {
          method: "POST",
          headers: {
            Authorization: jellyfin.header ?? "",
          },
        },
      );
      if (!initiateResponse.ok) {
        throw await responseError(
          initiateResponse,
          "Could not initiate Quick Connect",
        );
      }

      const request = (await initiateResponse.json()) as QuickConnectResult;
      quickConnectCode = request.Code;
      waitingForAuthorization = true;
      connecting = false;
      pollForAuthorization(request.Secret);
    } catch (caughtError) {
      error =
        caughtError instanceof Error
          ? caughtError.message
          : "Quick Connect could not be started.";
      connecting = false;
    }
  }

  function pollForAuthorization(secret: string) {
    pollTimer = setInterval(async () => {
      try {
        const stateResponse = await fetch(
          jellyfin.apiUrl(
            `QuickConnect/Connect?Secret=${encodeURIComponent(secret)}`,
          ),
          { headers: { Authorization: jellyfin.header ?? "" } },
        );
        if (!stateResponse.ok) return;

        const state = (await stateResponse.json()) as QuickConnectResult;
        if (!state.Authenticated) return;

        stopPolling();
        await authenticate(secret);
      } catch {
        // Keep polling; temporary network errors should not discard the code.
      }
    }, 2000);
  }

  async function authenticate(secret: string) {
    try {
      const response = await fetch(
        jellyfin.apiUrl("Users/AuthenticateWithQuickConnect"),
        {
          method: "POST",
          headers: {
            Authorization: jellyfin.header ?? "",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ Secret: secret }),
        },
      );
      if (!response.ok) {
        throw await responseError(
          response,
          "Quick Connect authorization was rejected",
        );
      }

      const authentication = (await response.json()) as AuthenticationResult;
      if (!authentication.AccessToken) {
        throw new Error("The server did not return an access token.");
      }

      const login = await jellyfin.tokenLogin(authentication.AccessToken);
      if (!login.success) {
        throw new Error(login.reason);
      }

      waitingForAuthorization = false;
      await proceed();
    } catch (caughtError) {
      waitingForAuthorization = false;
      error =
        caughtError instanceof Error
          ? caughtError.message
          : "Quick Connect login failed.";
    }
  }
</script>

<div class="mx-auto flex max-w-xl flex-col items-center gap-6 p-6 text-center">
  <JellyfinRewindLogo />

  <h1 class="mt-4 text-3xl font-semibold">Quick Login</h1>
  <p class="max-w-md text-gray-600 dark:text-gray-400">
    Approve the code on an already signed-in Jellyfin device connected to
    {jellyfin.baseurl}.
  </p>

  {#if !waitingForAuthorization}
    <div class="flex w-full max-w-md flex-col gap-3">
      <button
        class="mx-auto flex items-center rounded-2xl bg-[#00A4DC] px-7 py-3 text-[1.4rem] font-semibold text-white hover:bg-[#0085B2]"
        disabled={connecting}
        onclick={startQuickConnect}
      >
        {connecting ? "Connecting..." : "Start Quick Connect"}
      </button>
    </div>
  {:else}
    <div class="flex flex-col items-center gap-4">
      <p class="text-lg font-medium">Enter this code in Jellyfin:</p>
      <div
        class="rounded-2xl border-2 border-[#00A4DC] px-8 py-5 font-mono text-5xl font-bold tracking-[0.35em]"
      >
        {quickConnectCode}
      </div>
      <p class="text-sm text-gray-500 dark:text-gray-400">
        Waiting for approval...
      </p>
      <button
        class="rounded-xl border-2 border-gray-400 px-4 py-2 font-medium hover:bg-gray-100 dark:hover:bg-gray-800"
        onclick={() => {
          stopPolling();
          waitingForAuthorization = false;
        }}
      >
        Cancel
      </button>
    </div>
  {/if}

  {#if error}
    <div class="w-full rounded-xl bg-red-100 px-4 py-3 text-red-800 dark:bg-red-950 dark:text-red-200">
      {error}
    </div>
  {/if}

  <button
    class="mt-4 text-[#00A4DC] underline hover:text-[#0085B2]"
    onclick={() => goto("/login")}
  >
    Use username and password instead
  </button>
</div>
