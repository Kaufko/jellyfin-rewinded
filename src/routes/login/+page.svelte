<script lang="ts">
  import { goto } from "$app/navigation";
  import ForwardsArrowIcon from "$lib/components/icons/ForwardsArrowIcon.svelte";
  import JellyfinRewindLogo from "$lib/components/JellyfinRewindLogo.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { playbackReportingInspectionResult } from "$lib/globals";
  import jellyfin from "$lib/jellyfin";
  import { PlaybackReportingIssueAction } from "$lib/types";
  import { checkPlaybackReportingSetup } from "$lib/utility/jellyfin-helper";
  import { onMount } from "svelte";

  let userName: string = $state("");
  let userPassword: string = $state("");
  let connectionHelpOpen = $state(false);

  async function proceed() {
    playbackReportingInspectionResult.set(
      await checkPlaybackReportingSetup(),
    );
    if (
      $playbackReportingInspectionResult.issue !==
        PlaybackReportingIssueAction.CONFIGURED_CORRECTLY
    ) {
      goto("/playbackReportingIssues");
    } else {
      goto("/welcome");
    }
  }

  let error: string | undefined = $state(undefined);
  let serverValid: boolean = $state(false);
  let loginValid: boolean = $state(false);
  let loggingIn = $state(false);

  async function pingServer() {
    const ping = await jellyfin.connect();
    serverValid = ping.success;
    if (ping.success) {
      error = undefined;
      return true;
    }
    error = String(ping.reason);
    return false;
  }

  async function authenticate() {
    loggingIn = true;
    loginValid = false;
    try {
      if (!await pingServer()) return;
      await jellyfin.terminateSession();
      const connection = await jellyfin.connect();
      if (!connection.success) {
        error = String(connection.reason);
        return;
      }

      const auth = await jellyfin.userLogin(userName, userPassword);
      if (!auth.success) {
        error = String(auth.reason);
        return;
      }

      loginValid = true;
      error = undefined;
    } catch (caughtError) {
      error = caughtError instanceof Error
        ? caughtError.message
        : String(caughtError);
    } finally {
      loggingIn = false;
    }
  }

  async function tryLogIn() {
    await authenticate();
    if (loginValid) await proceed();
  }

  onMount(async () => {
    await jellyfin.load();
  });
</script>

<div class="max-w-xl mx-auto p-6 text-center flex flex-col items-center gap-2">
  <JellyfinRewindLogo />

  <h1 class="mt-8 text-3xl font-semibold">Login</h1>
  <div
    class="mt-6 flex flex-col gap-6 text-lg font-medium leading-6 text-gray-500 dark:text-gray-400 mb-4 max-w-lg w-full mx-auto text-balance text-center px-2"
  >
    <p class="text-sm">
      Sign in to the Jellyfin server at
      <span class="font-mono">{jellyfin.baseurl}</span>. Your account only needs
      access to your own music library.
    </p>
  </div>
  <form
    class="form px-3"
    onsubmit={(event) => {
      event.preventDefault();
      void tryLogIn();
    }}
  >
    <label for="username" class="relative flex flex-col">
      <small>Username</small>
      <input
        name="username"
        bind:value={userName}
      />
    </label>

    <label for="password" class="relative flex flex-col">
      <small>Password</small>
      <input
        class="font-mono"
        name="password"
        type="password"
        bind:value={userPassword}
      />
    </label>
  </form>

  {#if error}
    <div class="warning mb-4">
      <div
        class="flex flex-col items-start gap-1 text-base font-medium leading-6 text-red-100 w-5/6 mx-auto"
      >
        <p class="">There was an error while connecting to the server.</p>
        <p class="font-mono mx-auto">{error.toString()}</p>
        <button
          class="self-center mt-2 text-[#00A4DC] font-semibold px-3 py-1 rounded-md bg-orange-500 text-white"
          onclick={() => (connectionHelpOpen = true)}
        >
          Help me!
        </button>
      </div>
    </div>
  {/if}

  {#if !serverValid || !loginValid || !userName || !userPassword}
    <button
      class="px-7 py-3 rounded-2xl text-[1.4rem] bg-[#00A4DC] hover:bg-[#0085B2] text-white font-semibold flex flex-row gap-4 items-center mx-auto"
      onclick={() => void tryLogIn()}
    >
      <span>{loggingIn ? `Logging in...` : `Log In`}</span>
      <ForwardsArrowIcon />
    </button>
  {:else}
    <button
      class="px-7 py-3 rounded-2xl text-[1.4rem] bg-[#00A4DC] hover:bg-[#0085B2] text-white font-semibold flex flex-row gap-4 items-center mx-auto"
      onclick={() => void proceed()}
    >
      Continue To Rewind
    </button>
  {/if}

  <Modal bind:open={connectionHelpOpen}>
    <div
      class="relative w-full flex flex-row justify-center items-center px-2 pt-4 pb-2"
    >
      <h3 class="text-center text-lg font-quicksand font-medium text-[#00A4DC]">
        How to Connect?
      </h3>
    </div>
    <div class="w-full h-full overflow-x-auto p-4">
      <div class="flex flex-col items-start gap-2">
        <p>
          Because Jellyfin Rewind is web-based and (for now at least) not
          available as a plugin, it might be a bit tricky to get your browser to
          communicate with your Jellyfin server. The problem is that browsers
          won't allow "insecure" requests (HTTP) from a "secure" website
          (HTTP<span
            class="font-semibold"
          >S</span>), or requests from a non-private context (website not within
          your network) to a private context (Jellyfin server accessed over a
          local IP address within your network).
        </p>
        {#if window.location.protocol === `https:`}
          <p>
            Make sure that your Jellyfin server is accessible via <b>HTTPS</b>.
            If your server is only available via regular HTTP, try going to
            <a
              class="text-[#00A4DC]"
              href="http://jellyfin-rewind-http.chaphasilor.xyz"
            >http://jellyfin-rewind-http.chaphasilor.xyz</a>
          </p>
        {/if}
        <p>
          So make sure you're not using a local IP address (starts with <span
            class="font-mono"
          >192.168.</span>) or mDNS hostname (something like
          <span class="font-mono">jellyfin.local</span>). If you use something
          like Tailscale as your VPN, you could use your server's Tailscale IP
          address.
        </p>
        <p>
          Therefore, <span class="font-semibold"
          >if you're unsure what your Jellyfin server is using, but your
            Jellyfin server is accessible over the internet, simply use the
            first link</span> (http)!
        </p>
        <p>
          If your server <span class="font-semibold">is NOT</span>
          accessible over the internet, you could self-host the Jellyfin Rewind
          website on your local network, for example on the same server that is
          running Jellyfin. For that, check out the
          <a
            class="text-[#00A4DC]"
            href="https://github.com/Chaphasilor/jellyfin-rewind/releases"
            target="_blank"
          >GitHub releases page</a> and either download the zip-archive or use
          the provided Docker image. The zip-archive will need to be extracted
          into a folder that is served by a web server, like Apache or Nginx.
          The Docker image will need a to have port 80 exposed instead.
        </p>
      </div>
    </div>
  </Modal>
</div>

<style lang="scss">
  .form {
    display: flex;
    flex-direction: column;
    column-gap: 2rem;
    text-align: left;
    width: 100%;
    max-width: 400px;
    margin: auto;
    input {
      margin-bottom: 1rem;
    }
  }
</style>
