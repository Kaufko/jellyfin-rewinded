import {
  JELLYFIN_API_KEY,
  JELLYFIN_SERVER_URL as configuredServerUrl,
} from "$app/env/private";
import { JELLYFIN_SERVER_URL } from "$lib/jellyfin/constants";

export class JellyfinProxyError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function getJellyfinServerUrl() {
  const serverUrl = configuredServerUrl?.trim() || JELLYFIN_SERVER_URL;
  if (!serverUrl) {
    throw new JellyfinProxyError("The server is missing its JELLYFIN_SERVER_URL configuration.", 500);
  }
  const parsedUrl = new URL(serverUrl);
  if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
    throw new JellyfinProxyError("Jellyfin URL must use HTTP or HTTPS.", 500);
  }
  return parsedUrl.toString().replace(/\/+$/, "");
}

export function getJellyfinApiKey() {
  const apiKey = JELLYFIN_API_KEY?.trim();
  if (!apiKey) {
    throw new JellyfinProxyError(
      "The server is missing its JELLYFIN_API_KEY configuration.",
      503,
    );
  }
  return apiKey;
}

export function getApiKeyAuthorization() {
  return `MediaBrowser Client="Jellyfin Rewind", Device="Jellyfin Rewind Server", DeviceId="jellyfin-rewind-server", Version="1.0", Token="${getJellyfinApiKey()}"`;
}

export function getJellyfinEndpoint(path: string) {
  return new URL(path.replace(/^\/+/, ""), `${getJellyfinServerUrl()}/`);
}

export async function getAuthenticatedUser(
  authorization: string | null,
): Promise<{ id: string; name: string }> {
  if (!authorization) {
    throw new JellyfinProxyError("Sign in to Jellyfin first.", 401);
  }

  const response = await fetch(getJellyfinEndpoint("Users/Me"), {
    headers: { Authorization: authorization },
  });
  if (!response.ok) {
    throw new JellyfinProxyError(
      `Could not validate the Jellyfin user session (${response.status}).`,
      401,
    );
  }

  const user: unknown = await response.json();
  if (
    !user || typeof user !== "object" || !("Id" in user) ||
    typeof user.Id !== "string" || !("Name" in user) ||
    typeof user.Name !== "string"
  ) {
    throw new JellyfinProxyError(
      "Jellyfin returned an invalid user session response.",
      502,
    );
  }

  return { id: user.Id, name: user.Name };
}

export async function fetchAsJellyfinServer(
  path: string,
  init: RequestInit = {},
) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", getApiKeyAuthorization());
  return await fetch(getJellyfinEndpoint(path), { ...init, headers });
}
