import { json, type RequestHandler } from "@sveltejs/kit";
import {
  getApiKeyAuthorization,
  getJellyfinEndpoint,
  JellyfinProxyError,
} from "$lib/server/jellyfin";

const publicEndpoints = new Set([
  "system/info/public",
  "users/authenticatebyname",
]);

const quickConnectEndpoints = new Set([
  "quickconnect/enabled",
  "quickconnect/initiate",
  "quickconnect/connect",
  "users/authenticatewithquickconnect",
]);

const blockedEndpoints = new Set([
  "user_usage_stats/submit_custom_query",
]);

// Rate limiting configuration
const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute
const RATE_LIMIT_MAX_REQUESTS = 100; // per IP per window
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }

  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }

  entry.count++;
  return true;
}

function cleanupRateLimitMap() {
  const now = Date.now();
  for (const [ip, entry] of rateLimitMap.entries()) {
    if (now > entry.resetAt) {
      rateLimitMap.delete(ip);
    }
  }
}

// Clean up expired entries every 5 minutes
setInterval(cleanupRateLimitMap, 5 * 60 * 1000);

export const GET: RequestHandler = async (event) => proxy(event);
export const POST: RequestHandler = async (event) => proxy(event);

async function proxy({
  params,
  request,
  url,
  locals,
}: Parameters<RequestHandler>[0]) {
  const path = params.path?.replace(/^\/+|\/+$/g, "") ?? "";
  const normalizedPath = path.toLowerCase();
  const method = request.method.toUpperCase();

  // Get client IP for rate limiting
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || locals.ip || "unknown";

  // Rate limiting
  if (!checkRateLimit(ip)) {
    return json({ error: "Too many requests. Please try again later." }, {
      status: 429,
      headers: { "Retry-After": "60" },
    });
  }

  if (
    !path || path.includes("..") || path.includes("\\") ||
    blockedEndpoints.has(normalizedPath)
  ) {
    return json({ error: "This Jellyfin endpoint is not available here." }, {
      status: 403,
    });
  }
  if (method !== "GET" && method !== "POST") {
    return json({ error: "This HTTP method is not supported." }, {
      status: 405,
    });
  }

  const isQuickConnect = quickConnectEndpoints.has(normalizedPath);
  const isPublic = publicEndpoints.has(normalizedPath);
  const audioToken = method === "GET" && normalizedPath.startsWith("audio/")
    ? url.searchParams.get("api_key")
    : null;
  const isAudioStream = Boolean(audioToken);
  const authorization = request.headers.get("authorization");
  // Validate audio token format to prevent injection attacks
  if (audioToken && !/^[\da-z._~-]+$/i.test(audioToken)) {
    return json({ error: "The audio authorization token is invalid." }, {
      status: 400,
    });
  }
  // Require authorization for all non-public, non-quickconnect endpoints
  // Audio streams with valid api_key parameter are allowed as a convenience
  if (!isQuickConnect && !isPublic && !isAudioStream && !authorization) {
    return json({ error: "Sign in to Jellyfin first." }, { status: 401 });
  }

  try {
    const target = getJellyfinEndpoint(path);
    target.search = url.search;
    if (audioToken && !authorization) {
      target.searchParams.delete("api_key");
    }

    const headers = new Headers();
    const contentType = request.headers.get("content-type");
    const range = request.headers.get("range");
    if (contentType) headers.set("content-type", contentType);
    if (range) headers.set("range", range);

    if (isQuickConnect) {
      headers.set("Authorization", getApiKeyAuthorization());
    } else if (audioToken && !authorization) {
      headers.set(
        "Authorization",
        `MediaBrowser Client="Jellyfin Rewind", Device="Jellyfin Rewind Audio", DeviceId="jellyfin-rewind-audio-proxy", Version="1.0", Token="${audioToken}"`,
      );
    } else if (!isPublic && authorization) {
      headers.set("Authorization", authorization);
    }

    const response = await fetch(target, {
      method,
      headers,
      body: method === "POST" ? await request.arrayBuffer() : undefined,
    });
    if (!response.ok) {
      console.warn(
        `[Jellyfin proxy] Upstream ${method} ${path} returned ${response.status}`,
      );
    }

    const responseHeaders = new Headers();
    for (
      const name of [
        "accept-ranges",
        "cache-control",
        "content-disposition",
        "content-length",
        "content-range",
        "content-type",
        "etag",
        "last-modified",
      ]
    ) {
      const value = response.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }

    return new Response(
      response.status === 204 || response.status === 304
        ? null
        : response.body,
      {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      },
    );
  } catch (error) {
    if (error instanceof JellyfinProxyError) {
      return json({ error: error.message }, { status: error.status });
    }
    console.error(`[Jellyfin proxy] ${method} ${path} failed`, error);
    return json({ error: "Could not reach the configured Jellyfin server." }, {
      status: 502,
    });
  }
}
