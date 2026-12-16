import { year } from "$lib/globals.ts";
import type {
  JellyfinResponse_SystemInfoPublic,
  JellyfinResponse_UsersAuthenticateByName,
  JellyfinResponse_UsersMe,
  Result,
  User,
} from "$lib/types.ts";
import { logAndReturn } from "$lib/utility/logging.ts";
import { dev } from "$app/env";

function describeEndpoint(endpoint: string) {
  const url = new URL(endpoint, "https://jellyfin-rewind.invalid");
  for (const key of ["api_key", "token", "password", "secret"]) {
    if (url.searchParams.has(key)) {
      url.searchParams.set(key, "[redacted]");
    }
  }
  const host = url.host === "jellyfin-rewind.invalid" ? "" : `${url.host}`;
  return `${host}${url.pathname}${url.search}`;
}

function describeResponse(data: unknown) {
  if (!data || typeof data !== "object") return String(data);

  const response = data as Record<string, unknown>;
  if (Array.isArray(response.Items)) {
    return `Items: ${response.Items.length}`;
  }
  if (Array.isArray(response.results)) {
    return `results: ${response.results.length} rows, columns: ${
      Array.isArray(response.colums) ? response.colums.length : "unknown"
    }`;
  }
  return `keys: ${Object.keys(response).join(", ")}`;
}

class Jellyfin {
  token?: string;
  baseurl = "";
  user?: User;
  header?: string;
  private serverUrlPromise?: Promise<Result<undefined>>;

  get userId() {
    return this.user?.id;
  }

  constructor() {
    // restore session if possible
    this.load();
  }

  apiUrl(route: string) {
    return `/api/jellyfin/${route.replace(/^\/+/, "")}`;
  }

  async connect(): Promise<Result<undefined>> {
    const configured = await this.ensureServerUrl();
    if (!configured.success) return configured;

    const ping = await this.pingServer();
    if (!ping.success) return ping; // invalid Server

    if (!this.isServerSupported(ping.data)) {
      return logAndReturn("connectToUrl", {
        success: false,
        reason: "The server does meat the version requirements",
      });
    }

    if (!ping.data.StartupWizardCompleted) {
      return logAndReturn("connectToUrl", {
        success: false,
        reason:
          "The servers setup appears to be not completed yet. Please Complete the Startup Wizard",
      });
    }

    this.updateHeader();

    return logAndReturn("connectToUrl", { success: true });
  }

  async getData(route: string): Promise<Result<object>> {
    const configured = await this.ensureServerUrl();
    if (!configured.success) return configured;

    const endpoint = this.apiUrl(route);
    const startedAt = performance.now();
    if (dev) console.info(`[Jellyfin API] GET ${describeEndpoint(endpoint)}`);

    try {
      const response = await fetch(endpoint, {
        headers: {
          Authorization: this.header ?? "",
        },
      });
      if (response.status != 200) {
        const reason =
          `Server didn't respond with code 200 but instead with ${response.status}: ${response.statusText}`;
        if (dev) {
          console.warn(
            `[Jellyfin API] GET ${describeEndpoint(endpoint)} failed (${response.status}) after ${
              Math.round(performance.now() - startedAt)
            }ms: ${reason}`,
          );
        }
        return { success: false, reason };
      }

      const data = await response.json() as object;
      if (dev) {
        console.info(
          `[Jellyfin API] GET ${describeEndpoint(endpoint)} -> 200 (${
            Math.round(performance.now() - startedAt)
          }ms, ${describeResponse(data)})`,
        );
      }
      return { success: true, data };
    } catch (error) {
      if (dev) {
        console.error(
          `[Jellyfin API] GET ${describeEndpoint(endpoint)} failed after ${
            Math.round(performance.now() - startedAt)
          }ms`,
          error,
        );
      }
      return {
        success: false,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async fetchData(route: string, data: object): Promise<Result<any>> {
    const configured = await this.ensureServerUrl();
    if (!configured.success) return configured;

    const endpoint = this.apiUrl(route);
    const startedAt = performance.now();
    if (dev) {
      console.info(
        `[Jellyfin API] POST ${describeEndpoint(endpoint)}${
          "CustomQueryString" in data &&
            typeof data.CustomQueryString === "string" &&
            data.CustomQueryString.trimStart().toUpperCase().startsWith("SELECT")
            ? `\n  SQL: ${data.CustomQueryString}`
            : ""
        }`,
      );
    }

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: this.header ?? "",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });
      if (response.status == 401) {
        const reason =
          "Authentication Failed. Token expired? You might need to login again.";
        if (dev) {
          console.warn(
            `[Jellyfin API] POST ${describeEndpoint(endpoint)} -> 401 (${
              Math.round(performance.now() - startedAt)
            }ms): ${reason}`,
          );
        }
        return { success: false, reason };
      }
      if (response.status != 200) {
        const reason =
          `Server didn't respond with code 200 but instead with ${response.status}: ${await response.text()}`;
        if (dev) {
          console.warn(
            `[Jellyfin API] POST ${describeEndpoint(endpoint)} failed (${
              response.status
            }) after ${Math.round(performance.now() - startedAt)}ms: ${reason}`,
          );
        }
        return { success: false, reason };
      }

      const responseData = await response.json();
      if (dev) {
        console.info(
          `[Jellyfin API] POST ${describeEndpoint(endpoint)} -> 200 (${
            Math.round(performance.now() - startedAt)
          }ms, ${describeResponse(responseData)})`,
        );
      }
      return { success: true, data: responseData };
    } catch (error) {
      if (dev) {
        console.error(
          `[Jellyfin API] POST ${describeEndpoint(endpoint)} failed after ${
            Math.round(performance.now() - startedAt)
          }ms`,
          error,
        );
      }
      return {
        success: false,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async pingServer(): Promise<Result<JellyfinResponse_SystemInfoPublic>> {
    const data = await this.getData("System/Info/Public");
    if (!data.success) return data;

    // be really sure its a Jellyfin server
    const localAddress = Object.hasOwn(data.data, "LocalAddress");
    const startup = Object.hasOwn(data.data, "StartupWizardCompleted");
    const isJellyfin = localAddress && startup;
    if (!isJellyfin) {
      return logAndReturn("pingServer", {
        success: false,
        reason:
          "Could not determine with confidence that the given url leads to a jellyfin endpoint",
      });
    }

    return logAndReturn("pingServer", {
      success: true,
      data: data.data as JellyfinResponse_SystemInfoPublic,
    });
  }

  private isServerSupported(json: JellyfinResponse_SystemInfoPublic) {
    const [majorV, minorV, _] = json.Version.split(".").map(Number);
    return logAndReturn(
      "isServerSupported",
      majorV > 10 || (majorV == 10 && minorV >= 7),
    );
  }

  get deviceProfile() {
    return {
      clientName: `Jellyfin Rewind`,
      clientVersion: `0.${year}.0`,
      deviceName: `Chrome`,
      deviceId: `90a83627-401a-4f19-bf93-be8ccf521b27`,
    };
  }

  private updateHeader(token: string = this.token || "") {
    this.header = "MediaBrowser ";
    this.header += `Client="${this.deviceProfile.clientName}", `;
    this.header += `Device="${this.deviceProfile.deviceName}", `;
    this.header += `DeviceId="${this.deviceProfile.deviceId}", `;
    this.header += `Version="${this.deviceProfile.clientVersion}", `;
    this.header += `Token="${token}", `;
    logAndReturn("updateHeader", this.header);
  }

  async userLogin(Username: string, Pw: string): Promise<Result<undefined>> {
    const auth = (await this.fetchData("Users/AuthenticateByName", {
      Username,
      Pw,
    })) as Result<JellyfinResponse_UsersAuthenticateByName>;

    if (!auth.success) {
      return logAndReturn("userLogin", auth);
    }

    this.token = auth.data.AccessToken;
    this.user = {
      id: auth.data.User.Id,
      name: auth.data.User.Name,
      isAdmin: auth.data.User.Policy.IsAdministrator,
      PrimaryImageTag: auth.data.User.PrimaryImageTag,
    };

    this.updateHeader();
    this.saveToLocalStorage();

    return logAndReturn("userLogin", { success: true });
  }

  async tokenLogin(token: string): Promise<Result<undefined>> {
    const tmpToken = this.token;
    this.token = token; // temporary change token
    this.updateHeader(); // and thus update the header

    const auth = (await this.getData(
      "Users/Me",
    )) as Result<JellyfinResponse_UsersMe>;

    if (!auth.success) {
      this.token = tmpToken; // revert token
      this.updateHeader(); // and header
      return logAndReturn("tokenLogin", auth);
    }

    this.user = {
      id: auth.data.Id,
      name: auth.data.Name,
      isAdmin: auth.data.Policy.IsAdministrator,
      PrimaryImageTag: auth.data.PrimaryImageTag,
    };

    this.updateHeader();
    this.saveToLocalStorage();

    return logAndReturn("tokenLogin", { success: true });
  }

  private saveToLocalStorage(): Result<undefined> {
    // if (!this.token) {
    //   return logAndReturn("save", {
    //     success: false,
    //     reason: "Storing a session without a token is unnecessary",
    //   });
    // }
    localStorage.setItem(
      "session",
      JSON.stringify({
        token: this.token,
      }),
    );
    return logAndReturn("save", { success: true });
  }

  async load() {
    if (typeof localStorage === "undefined") {
      return logAndReturn("load", {
        success: false,
        reason: "Local browser storage is unavailable.",
      });
    }
    const configured = await this.ensureServerUrl();
    if (!configured.success) {
      return logAndReturn("load", configured);
    }

    const storedData = localStorage.getItem("session");
    if (storedData == null) {
      return logAndReturn("load", {
        success: false,
        reason: "No session stored",
      });
    }
    const { token, targetUserToken } = JSON.parse(storedData);
    const connection = await this.connect();
    if (!connection.success) {
      return logAndReturn("load", connection);
    }
    await this.tokenLogin(targetUserToken ?? token);
  }

  private ensureServerUrl(): Promise<Result<undefined>> {
    this.serverUrlPromise ??= this.fetchServerUrl();
    return this.serverUrlPromise;
  }

  private async fetchServerUrl(): Promise<Result<undefined>> {
    try {
      const response = await fetch("/api/config", { cache: "no-store" });
      if (!response.ok) {
        return logAndReturn("loadJellyfinServerUrl", {
          success: false,
          reason: `Could not load server configuration (${response.status}).`,
        });
      }

      const config: unknown = await response.json();
      if (
        !config || typeof config !== "object" ||
        !("jellyfinServerUrl" in config) ||
        typeof config.jellyfinServerUrl !== "string"
      ) {
        return logAndReturn("loadJellyfinServerUrl", {
          success: false,
          reason: "The server returned an invalid Jellyfin URL configuration.",
        });
      }

      this.baseurl = config.jellyfinServerUrl.trim().replace(/\/+$/, "");
      if (!this.baseurl) {
        return logAndReturn("loadJellyfinServerUrl", {
          success: false,
          reason: "No Jellyfin server URL configured. Set JELLYFIN_SERVER_URL.",
        });
      }

      return logAndReturn("loadJellyfinServerUrl", { success: true });
    } catch (error) {
      return logAndReturn("loadJellyfinServerUrl", {
        success: false,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  terminateSession() {
    delete this.token;
    delete this.user;
    delete this.header;
    localStorage.removeItem("session");
    logAndReturn("terminate", "jellyfin object reset");
  }

  async queryPlaybackReporting(): Promise<Result<object[]>> {
    const response = await fetch("/api/playback-reporting/query", {
      method: "POST",
      headers: {
        Authorization: this.header ?? "",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ year }),
    });

    if (!response.ok) {
      const body: unknown = await response.json();
      const message = body && typeof body === "object" && "error" in body &&
          typeof body.error === "string"
        ? body.error
        : `Playback Reporting query failed (${response.status}).`;
      return logAndReturn("query Playback Reporting", {
        success: false,
        reason: message,
      });
    }

    const rows: unknown = await response.json();
    if (!Array.isArray(rows)) {
      return logAndReturn("query Playback Reporting", {
        success: false,
        reason: "Playback Reporting returned an invalid response.",
      });
    }

    if (dev) {
      console.info(
        `[Playback Reporting] Received ${rows.length} play rows for ${year}`,
      );
    }
    return logAndReturn("query Playback Reporting", {
      success: true,
      data: rows as object[],
    });
  }
}

export default new Jellyfin();
